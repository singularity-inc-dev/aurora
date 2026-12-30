import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import billing from '../api/billing/[action]'
import handover from '../api/handover'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { verifyChain } from '../api/_lib/ledger'
import { issueToken, reseed, TEAM } from './fixtures'
import { openCredits } from '../api/_lib/billing/credits'
import { signForTest, verifySignature } from '../api/_lib/billing/stripe'

/** Every team has its own balance now, so the billing team is simply the signed-in person's team. */
const TEAM_ID = TEAM
const WH = 'whsec_test_not_a_real_secret'
async function call(action: string, method: string, body?: unknown, headers: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (billing as any)({ method, body, query: { action }, headers: { host: 'aurora.example.com', ...headers } }, res)
  return { status, json }
}
const signedIn = { authorization: 'Bearer ' + issueToken('asha') }
const hook = (ev: object, secret = WH, t?: number) => { const raw = JSON.stringify(ev); return call('webhook', 'POST', raw, { 'stripe-signature': signForTest(raw, secret, t) }) }
const creditsEvent = (id = 'evt_1', paid = 'paid', credits: number | string = 500) => ({ id, type: 'checkout.session.completed', created: 1_800_000_000, data: { object: { mode: 'payment', payment_status: paid, client_reference_id: TEAM_ID, customer: 'cus_1', metadata: { team_id: TEAM_ID, kind: 'credits', credits } } } })
const balance = async () => (await getStore().credits(TEAM_ID))!.credits

/** A fake api.stripe.com that records calls. Prices already exist after the first create (lookup_key). */
function mockStripe() {
  const calls: Array<{ method: string; url: string; body: string }> = []
  const prices = new Map<string, string>()
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: any = {}) => {
    const u = new URL(url), method = init.method ?? 'GET', body = String(init.body ?? ''); calls.push({ method, url: u.pathname + u.search, body })
    const ok = (o: unknown) => new Response(JSON.stringify(o), { status: 200 })
    if (u.pathname === '/v1/customers') return ok({ id: 'cus_1' })
    if (u.pathname === '/v1/prices' && method === 'GET') { const k = u.searchParams.get('lookup_keys[0]')!; return ok({ data: prices.has(k) ? [{ id: prices.get(k) }] : [] }) }
    if (u.pathname === '/v1/prices') { const k = new URLSearchParams(body).get('lookup_key')!; prices.set(k, 'price_' + k); return ok({ id: 'price_' + k }) }
    if (u.pathname === '/v1/checkout/sessions') return ok({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' })
    if (u.pathname.startsWith('/v1/subscriptions/')) return ok({ items: { data: [{ id: 'si_1' }] } })
    if (u.pathname === '/v1/billing_portal/sessions') return ok({ url: 'https://billing.stripe.com/p/session/test_1' })
    return new Response('{}', { status: 404 })
  }))
  return calls
}

beforeEach(async () => { delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY; await reseed(); (getStore() as any).pj.push({ id: TEAM, name: 'Test team', created_at: '2026-01-01' }); await openCredits(getStore(), TEAM_ID); process.env.STRIPE_SECRET_KEY = 'sk_test_fake_for_tests'; process.env.STRIPE_WEBHOOK_SECRET = WH })
afterEach(() => { vi.unstubAllGlobals(); delete process.env.STRIPE_SECRET_KEY; delete process.env.STRIPE_WEBHOOK_SECRET })

describe('checkout', () => {
  it('needs a signed-in owner', async () => { expect((await call('checkout', 'POST', { kind: 'credits' })).status).toBe(401) })
  it('credit pack: one-time payment session for 500 credits, product created once', async () => {
    const calls = mockStripe()
    const r = await call('checkout', 'POST', { kind: 'credits' }, signedIn)
    expect(r.status).toBe(200); expect(r.json.url).toMatch(/^https:\/\/checkout\.stripe\.com\//)
    const s = new URLSearchParams(calls.find(c => c.url === '/v1/checkout/sessions')!.body)
    expect(s.get('mode')).toBe('payment'); expect(s.get('metadata[credits]')).toBe('500'); expect(s.get('line_items[0][quantity]')).toBe('1')
    await call('checkout', 'POST', { kind: 'credits' }, signedIn)
    expect(calls.filter(c => c.method === 'POST' && c.url === '/v1/prices').length).toBe(1) // second call finds the price
  })
  it('seats: subscription session for N seats, N validated', async () => {
    const calls = mockStripe()
    const r = await call('checkout', 'POST', { kind: 'seats', seats: 3 }, signedIn)
    expect(r.status).toBe(200)
    const s = new URLSearchParams(calls.find(c => c.url === '/v1/checkout/sessions')!.body)
    expect(s.get('mode')).toBe('subscription'); expect(s.get('line_items[0][quantity]')).toBe('3'); expect(s.get('subscription_data[metadata][team_id]')).toBe(TEAM_ID)
    expect((await call('checkout', 'POST', { kind: 'seats', seats: 0 }, signedIn)).json.code).toBe('bad_seats')
    expect((await call('checkout', 'POST', { kind: 'seats', seats: 2.5 }, signedIn)).json.code).toBe('bad_seats')
  })
  it('a team that already pays changes its seats and never gets a second subscription', async () => {
    const calls = mockStripe(), store = getStore()
    await hook({ id: 'evt_s', type: 'checkout.session.completed', created: 1_800_000_000, data: { object: { mode: 'subscription', customer: 'cus_1', subscription: 'sub_1', client_reference_id: TEAM_ID, metadata: { team_id: TEAM_ID, kind: 'seats', seats: 3 } } } })
    expect((await store.credits(TEAM_ID))!.seats).toBe(3)
    const r = await call('checkout', 'POST', { kind: 'seats', seats: 5 }, signedIn); expect(r.status).toBe(200); expect(r.json.changed).toBe(5); expect(r.json.url).toBeUndefined()
    expect(calls.some(c => c.url === '/v1/checkout/sessions')).toBe(false)
    const s = new URLSearchParams(calls.find(c => c.method === 'POST' && c.url === '/v1/subscriptions/sub_1')!.body); expect(s.get('items[0][id]')).toBe('si_1'); expect(s.get('items[0][quantity]')).toBe('5')
  })
  it('a slow payment that works later adds the credits', async () => {
    const before = await balance(), late = creditsEvent('evt_late', 'paid'); await hook(creditsEvent('evt_wait', 'unpaid')); expect(await balance()).toBe(before)
    await hook({ ...late, type: 'checkout.session.async_payment_succeeded' }); expect(await balance()).toBe(before + 500)
  })
  it('refuses a live key and never echoes the key', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_live_SHOULD_NEVER_APPEAR'
    const r = await call('checkout', 'POST', { kind: 'credits' }, signedIn)
    expect(r.json.code).toBe('live_key_refused'); expect(JSON.stringify(r.json)).not.toContain('SHOULD_NEVER_APPEAR')
  })
  it('portal needs a customer first, then returns the portal url', async () => {
    mockStripe()
    expect((await call('portal', 'POST', {}, signedIn)).json.code).toBe('no_customer')
    await call('checkout', 'POST', { kind: 'credits' }, signedIn)
    expect((await call('portal', 'POST', {}, signedIn)).json.url).toMatch(/billing\.stripe\.com/)
  })
})

describe('webhook', () => {
  it('refuses a bad signature, a wrong secret, a stale timestamp and a re-serialised body; applies nothing', async () => {
    const before = await balance()
    const raw = JSON.stringify(creditsEvent())
    expect((await call('webhook', 'POST', raw, {})).json.code).toBe('bad_signature')
    expect((await call('webhook', 'POST', raw, { 'stripe-signature': 't=1,v1=abc' })).json.code).toBe('bad_signature')
    expect((await hook(creditsEvent(), 'whsec_other')).status).toBe(400)
    expect((await hook(creditsEvent(), WH, Math.floor(Date.now() / 1000) - 3600)).status).toBe(400)
    expect((await call('webhook', 'POST', raw + ' ', { 'stripe-signature': signForTest(raw, WH) })).status).toBe(400) // body changed after signing
    expect((await call('webhook', 'POST', JSON.parse(raw), { 'stripe-signature': signForTest(raw, WH) })).status).toBe(400) // already-parsed object is not raw
    expect(await balance()).toBe(before); expect(await getStore().lastStripeEvent()).toBeNull()
  })
  it('credits are added once even when Stripe repeats the event; one ledger row', async () => {
    const before = await balance()
    const a = await hook(creditsEvent('evt_dup')); expect(a.status).toBe(200); expect(a.json.applied).toBe(true)
    const b = await hook(creditsEvent('evt_dup')); expect(b.status).toBe(200); expect(b.json.applied).toBe(false)
    await hook(creditsEvent('evt_dup'))
    expect(await balance()).toBe(before + 500)
    const rows = (await getStore().allLedger()).filter(r => r.kind === 'billing')
    expect(rows.length).toBe(1); expect(rows[0].what).toContain('500 credits'); expect(verifyChain(await getStore().allLedger()).ok).toBe(true)
    const st = await call('status', 'GET', undefined, signedIn); expect(st.json.lastEvent.type).toBe('checkout.session.completed'); expect(st.json.credits).toBe(before + 500)
  })
  it('a repeat after a crash before the ledger write still writes the ledger row, once', async () => {
    const store = getStore()
    await store.applyStripeEvent({ event_id: 'evt_crash', type: 'checkout.session.completed', team_id: TEAM_ID, created: new Date().toISOString(), credits: 500, seats: null, seat_status: null, summary: 'Credit pack paid: 500 credits added' })
    const before = await balance()
    await hook(creditsEvent('evt_crash')); await hook(creditsEvent('evt_crash'))
    expect(await balance()).toBe(before); expect((await store.allLedger()).filter(r => r.kind === 'billing').length).toBe(1)
  })
  it('adds nothing for an unpaid session, a wrong pack size, or an unknown team', async () => {
    const before = await balance()
    await hook(creditsEvent('evt_unpaid', 'unpaid')); await hook(creditsEvent('evt_big', 'paid', 99999))
    const stranger = creditsEvent('evt_stranger'); (stranger.data.object as any).metadata.team_id = 'other'; (stranger.data.object as any).client_reference_id = 'other'; (stranger.data.object as any).customer = 'cus_unknown'
    await hook(stranger)
    expect(await balance()).toBe(before)
  })
  it('seats: checkout activates, subscription.updated changes, an older event cannot overwrite, deleted zeroes', async () => {
    const store = getStore()
    await hook({ id: 'evt_s1', type: 'checkout.session.completed', created: 1_800_000_000, data: { object: { mode: 'subscription', client_reference_id: TEAM_ID, customer: 'cus_1', subscription: 'sub_1', metadata: { team_id: TEAM_ID, kind: 'seats', seats: 3 } } } })
    expect(await store.credits(TEAM_ID)).toMatchObject({ seats: 3, seat_status: 'active' })
    expect((await store.customer(TEAM_ID))!.customer_id).toBe('cus_1')
    const sub = (id: string, created: number, qty: number, status = 'active') => ({ id, type: 'customer.subscription.updated', created, data: { object: { customer: 'cus_1', status, items: { data: [{ quantity: qty }] } } } })
    await hook(sub('evt_s2', 1_800_000_100, 5)); expect((await store.credits(TEAM_ID))!.seats).toBe(5)
    await hook(sub('evt_s0', 1_800_000_050, 9)); expect((await store.credits(TEAM_ID))!.seats).toBe(5) // older event: recorded, not applied
    await hook({ id: 'evt_inv', type: 'invoice.paid', created: 1_800_000_200, data: { object: { customer: 'cus_1', amount_paid: 12500 } } })
    await hook({ id: 'evt_del', type: 'customer.subscription.deleted', created: 1_800_000_300, data: { object: { customer: 'cus_1' } } })
    expect(await store.credits(TEAM_ID)).toMatchObject({ seats: 0, seat_status: 'canceled' })
    expect((await store.allLedger()).filter(r => r.kind === 'billing').length).toBe(5)
  })
  it('acknowledges an event type it does not use without storing it', async () => {
    const r = await hook({ id: 'evt_x', type: 'charge.refunded', created: 1, data: { object: {} } }); expect(r.json.handled).toBe(false)
    expect(await getStore().lastStripeEvent()).toBeNull()
  })
  it('verifySignature accepts a good header', () => { expect(verifySignature('{}', signForTest('{}', WH), WH)).toBe(true) })
})

describe('each team has its own credits', () => {
  it('status needs a signed-in person and shows only their team', async () => {
    expect((await call('status', 'GET')).status).toBe(401)
    await openCredits(getStore(), 'someone-else'); await getStore().reserveCredits('someone-else', 500)
    expect((await call('status', 'GET', undefined, signedIn)).json.credits).toBe(500)
  })
  it('opening twice never adds credits twice', async () => { const b = await balance(); await openCredits(getStore(), TEAM_ID); expect(await balance()).toBe(b) })
})

describe('credits gate the handover', () => {
  const go = (ids = ['t-webhook-tests']) => call2('handover', { owner: 'asha', taskIds: ids, capCents: 400 })
  async function call2(_n: string, body: any) {
    let status = 0; let json: any
    const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
    await (handover as any)({ method: 'POST', body, query: {}, headers: { authorization: 'Bearer ' + issueToken('asha') } }, res)
    return { status, json }
  }
  it('takes credits from the balance when it hands over', async () => {
    const before = await balance(); const r = await go(); expect(r.status).toBe(201)
    expect(await balance()).toBe(before - Math.ceil(r.json.reservedCents / 2))
  })
  it('an empty balance blocks the handover, hands over nothing, keeps the owner cap, writes a blocked ledger row', async () => {
    const store = getStore(); await store.reserveCredits(TEAM_ID, await balance())
    const r = await go(); expect(r.status).toBe(422); expect(r.json.code).toBe('no_credits')
    expect((await store.task('t-webhook-tests'))!.status).toBe('proposed'); expect((await store.cap(TEAM, 'asha'))!.spent_cents).toBe(0)
    expect((await store.allLedger()).some(l => l.kind === 'blocked' && l.what.includes('credits'))).toBe(true)
  })
  it('buying a pack through the webhook unblocks it', async () => {
    const store = getStore(); await store.reserveCredits(TEAM_ID, await balance())
    expect((await go()).json.code).toBe('no_credits')
    await hook(creditsEvent('evt_unblock'))
    expect((await go()).status).toBe(201)
  })
})
