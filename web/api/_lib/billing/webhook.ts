import { HttpError, type Req } from '../http.js'
import { getStore, type Store } from '../store.js'
import { appendLedger } from '../ledger.js'
import type { StripeEffect } from '../types.js'
import { openCredits } from './credits.js'
import { rawBody } from './raw.js'
import { PACK_CREDITS, verifySignature } from './stripe.js'

type Obj = Record<string, any>
const iso = (sec: unknown) => new Date((typeof sec === 'number' ? sec : Date.now() / 1000) * 1000).toISOString()
const cleanId = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_]{1,80}$/.test(v) ? v : null)
const int = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= 1000 ? n : null }

const cleanTeam = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9-]{1,80}$/.test(v)
/** The team an event belongs to: our own metadata first, else the customer we stored. Only known teams count. */
async function teamOf(store: Store, o: Obj): Promise<string | null> {
  const m = o.metadata?.team_id ?? o.client_reference_id
  if (cleanTeam(m) && (await store.project(m))) return m
  const cid = cleanId(typeof o.customer === 'string' ? o.customer : o.customer?.id)
  return cid ? (await store.customerByStripeId(cid))?.team_id ?? null : null
}

/** Turns a verified event into its effect. Summaries are built only from checked numbers, never from free text. */
export async function effectOf(store: Store, ev: Obj): Promise<StripeEffect | null> {
  const o: Obj = ev?.data?.object ?? {}
  const base = { event_id: String(ev.id), type: String(ev.type), created: iso(ev.created), credits: 0, seats: null as number | null, seat_status: null as string | null }
  switch (ev.type) {
    case 'checkout.session.async_payment_succeeded': // a slow way to pay that worked after all
    case 'checkout.session.completed': {
      const team = await teamOf(store, o)
      if (o.mode === 'payment' && o.metadata?.kind === 'credits') {
        if (o.payment_status !== 'paid') return { ...base, team_id: team, summary: 'Checkout finished but payment is not confirmed yet; no credits added' }
        // The pack size is ours, never read from a request; metadata must agree with it.
        const credits = int(o.metadata?.credits) === PACK_CREDITS ? PACK_CREDITS : 0
        return { ...base, team_id: team, credits: team ? credits : 0, summary: team && credits ? `Credit pack paid: ${credits} credits added` : 'Credit pack checkout could not be matched to a team; no credits added' }
      }
      if (o.mode === 'subscription' && o.metadata?.kind === 'seats') {
        const seats = int(o.metadata?.seats)
        const sub = cleanId(o.subscription), cid = cleanId(o.customer)
        if (team && sub && cid) await store.putCustomer({ team_id: team, customer_id: cid, subscription_id: sub })
        return { ...base, team_id: team, seats: team && seats ? seats : null, seat_status: team && seats ? 'active' : null, summary: team && seats ? `Seats activated: ${seats}` : 'Seat checkout could not be matched to a team; seats unchanged' }
      }
      return { ...base, team_id: team, summary: 'Checkout completed (nothing to apply)' }
    }
    case 'invoice.paid': {
      const team = await teamOf(store, o)
      const cents = typeof o.amount_paid === 'number' ? o.amount_paid : 0
      return { ...base, team_id: team, summary: `Invoice paid: $${(cents / 100).toFixed(2)}` }
    }
    case 'customer.subscription.updated': {
      const team = await teamOf(store, o)
      const seats = int(o.items?.data?.[0]?.quantity ?? o.quantity)
      const st = typeof o.status === 'string' && /^[a-z_]{1,30}$/.test(o.status) ? o.status : null
      return { ...base, team_id: team, seats: team && seats !== null ? seats : null, seat_status: st, summary: `Subscription updated: ${seats ?? '?'} seats, ${st ?? 'unknown'}` }
    }
    case 'customer.subscription.deleted': {
      const team = await teamOf(store, o)
      return { ...base, team_id: team, seats: team ? 0 : null, seat_status: 'canceled', summary: 'Subscription cancelled: seats set to 0' }
    }
    default: return null
  }
}

export async function webhook(req: Req) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim()
  if (!secret) throw new HttpError(503, 'billing_not_configured', 'Webhook is not set up: STRIPE_WEBHOOK_SECRET is missing on the server.')
  const raw = await rawBody(req, false) // exact bytes only: a body that was already parsed cannot be checked
  const h = req.headers['stripe-signature']
  if (!verifySignature(raw, Array.isArray(h) ? h[0] : h, secret)) throw new HttpError(400, 'bad_signature', 'Signature check failed. Nothing was applied.')
  let ev: Obj
  try { ev = JSON.parse(raw) } catch { throw new HttpError(400, 'bad_json', 'Body is not valid JSON.') }
  if (!cleanId(ev?.id) || typeof ev?.type !== 'string') throw new HttpError(400, 'bad_event', 'Not a Stripe event.')
  const store = getStore()
  const fx = await effectOf(store, ev)
  if (!fx) return { body: { received: true, handled: false } } // an event type we do not use: acknowledged, not stored
  if (fx.team_id) await openCredits(store, fx.team_id) // so a first payment never replaces the pilot credits
  const r = await store.applyStripeEvent(fx) // one transaction: event id recorded and effect applied, or already seen
  if (!r.ledgered && fx.team_id) {
    // Also reached for a repeat whose first try died before the ledger write, so the row is never lost.
    const row = await appendLedger(store, { who: 'Stripe', what: `${fx.summary} (${fx.type})`, allowed_by: 'Stripe webhook', model: 'none', kind: 'billing', project_id: fx.team_id })
    await store.markEventLedgered(fx.event_id, row.seq)
  }
  return { body: { received: true, handled: true, applied: r.applied } }
}
