import { HttpError, str, type Req } from '../http.js'
import { requireMember } from '../auth.js'
import { getStore, type Store } from '../store.js'
import { openCredits } from './credits.js'
import { jsonBody } from './raw.js'
import { MAX_SEATS, PACK_CENTS, PACK_CREDITS, SEAT_CENTS, stripe } from './stripe.js'

/** Where Stripe sends people back to. APP_URL if set, else the site the request came from. */
function baseUrl(req: Req): string {
  const env = process.env.APP_URL?.trim().replace(/\/+$/, '')
  if (env) return env
  const h = (k: string) => { const v = req.headers[k]; return Array.isArray(v) ? v[0] : v }
  const host = h('x-forwarded-host') ?? h('host')
  if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) throw new HttpError(400, 'no_origin', 'Cannot tell which site to return to.')
  const proto = h('x-forwarded-proto') ?? (/^(localhost|127\.)/.test(host) ? 'http' : 'https')
  return `${proto === 'http' ? 'http' : 'https'}://${host}`
}

/** The team's Stripe customer, created on first use and remembered. */
export async function ensureCustomer(store: Store, team: string): Promise<string> {
  const have = await store.customer(team)
  if (have) return have.customer_id
  const c = await stripe<{ id: string }>('POST', '/customers', { name: 'Aurora team', metadata: { team_id: team } })
  await store.putCustomer({ team_id: team, customer_id: c.id, subscription_id: null })
  return c.id
}

/** A Price found by lookup_key, or created (with its Product) the first time. No dashboard setup needed. */
export async function ensurePrice(lookupKey: string, create: Record<string, unknown>): Promise<string> {
  const found = await stripe<{ data: Array<{ id: string }> }>('GET', '/prices', { lookup_keys: [lookupKey], active: true, limit: 1 })
  if (found.data?.[0]?.id) return found.data[0].id
  const p = await stripe<{ id: string }>('POST', '/prices', { currency: 'usd', lookup_key: lookupKey, ...create })
  return p.id
}

export async function checkout(req: Req) {
  const me = await requireMember(req), team = me.projectId, owner = me.owner
  const b = await jsonBody(req)
  const store = getStore()
  const base = baseUrl(req)
  const kind = b.kind === 'seats' || b.kind === 'credits' ? b.kind : null
  if (!kind) throw new HttpError(400, 'bad_kind', 'Choose "seats" or "credits".')
  const common = { client_reference_id: team, success_url: `${base}/?billing=success#/credits`, cancel_url: `${base}/?billing=cancelled#/credits` }
  const customer = await ensureCustomer(store, team)
  if (kind === 'credits') {
    const price = await ensurePrice('aurora_credit_pack_500_v1', { unit_amount: PACK_CENTS, product_data: { name: `Aurora credit pack (${PACK_CREDITS} credits)` } })
    const s = await stripe<{ url: string; id: string }>('POST', '/checkout/sessions', { ...common, mode: 'payment', customer, line_items: [{ price, quantity: 1 }], metadata: { team_id: team, kind: 'credits', credits: PACK_CREDITS, owner } })
    return { body: { url: s.url, sessionId: s.id } }
  }
  const n = Number(b.seats ?? 1)
  if (!Number.isInteger(n) || n < 1 || n > MAX_SEATS) throw new HttpError(400, 'bad_seats', `Seats must be a whole number from 1 to ${MAX_SEATS}.`)
  // A team that already pays changes the number on the subscription it has. A second checkout would charge it twice.
  const have = await store.customer(team), now = await store.credits(team)
  if (have?.subscription_id && ['active', 'trialing', 'past_due'].includes(now?.seat_status ?? '')) {
    if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only the admin can change the number of seats.')
    const sub = await stripe<{ items?: { data?: Array<{ id: string }> } }>('GET', `/subscriptions/${have.subscription_id}`), item = sub.items?.data?.[0]?.id
    if (!item) throw new HttpError(502, 'stripe_error', 'Stripe did not say what this team pays for. Nothing was changed.')
    await stripe('POST', `/subscriptions/${have.subscription_id}`, { items: [{ id: item, quantity: n }], proration_behavior: 'create_prorations', metadata: { team_id: team, kind: 'seats', seats: n, owner } })
    return { body: { changed: n } }
  }
  const price = await ensurePrice('aurora_seat_monthly_v2', { unit_amount: SEAT_CENTS, recurring: { interval: 'month' }, product_data: { name: 'Aurora seat (per month)' } })
  const meta = { team_id: team, kind: 'seats', seats: n, owner }
  const s = await stripe<{ url: string; id: string }>('POST', '/checkout/sessions', { ...common, mode: 'subscription', customer, line_items: [{ price, quantity: n }], metadata: meta, subscription_data: { metadata: meta } })
  return { body: { url: s.url, sessionId: s.id } }
}

export async function portal(req: Req) {
  const team = (await requireMember(req)).projectId
  const store = getStore()
  const c = await store.customer(team)
  if (!c) throw new HttpError(409, 'no_customer', 'Nothing to manage yet: buy credits or seats first.')
  const return_url = `${baseUrl(req)}/#/credits`
  const make = () => stripe<{ url: string }>('POST', '/billing_portal/sessions', { customer: c.customer_id, return_url })
  try { return { body: { url: (await make()).url } } } catch (e) {
    // A fresh test account has no saved portal settings: create a plain one once, then retry.
    if (!(e instanceof HttpError) || e.code !== 'stripe_error') throw e
    await stripe('POST', '/billing_portal/configurations', { business_profile: { headline: 'Aurora billing' }, features: { invoice_history: { enabled: true }, subscription_cancel: { enabled: true, mode: 'at_period_end' }, payment_method_update: { enabled: true }, customer_update: { enabled: true, allowed_updates: ['email', 'name'] } } })
    return { body: { url: (await make()).url } }
  }
}

/** The signed-in team's own balance. Each team has its own: nobody sees or spends another team's credits. */
export async function status(req: Req) {
  const team = (await requireMember(req)).projectId
  const store = getStore()
  await openCredits(store, team)
  const [c, last] = await Promise.all([store.credits(team), store.lastStripeEvent()])
  return { body: { configured: !!process.env.STRIPE_SECRET_KEY?.trim(), mode: 'test', credits: c?.credits ?? 0, seats: c?.seats ?? 0, seatStatus: c?.seat_status ?? null, pack: { credits: PACK_CREDITS, cents: PACK_CENTS }, seatCents: SEAT_CENTS, lastEvent: last && last.team_id === team && { type: last.type, at: last.received_at, summary: last.summary } } }
}
void str
