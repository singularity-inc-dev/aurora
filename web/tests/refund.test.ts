import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import billing from '../api/billing/[action]'
import { appendLedger, verifyChain } from '../api/_lib/ledger'
import { resetRateLimits } from '../api/_lib/ratelimit'
import { ABOUTS, DETAILS, REASONS, RULES, inTime, missing, paymentsOf, ruleOf, type Answers, type Paid } from '../api/_lib/refund'
import { getStore } from '../api/_lib/store'
import { setMailTransportForTests, type Mail } from '../api/_lib/mailer'
import { issueToken, reseed, TEAM } from './fixtures'

const NOW = Date.parse('2027-01-20T12:00:00Z'), ago = (d: number) => new Date(NOW - d * 864e5).toISOString()
const pay = (id: string, d: number, first = true): Paid => ({ id, at: ago(d), what: 'Aurora plan, $19.00', kind: 'seats', first })
const paid = [pay('1', 3), pay('2', 14), pay('3', 15), pay('4', 2, false)]
const full: Answers = { about: 'mind', reason: 'price', detail: 'few', helped: 'no', want: 'money', words: 'It costs more than I can spend each month.' }

describe('the refund rules', () => {
  it('a private buyer in the EU or the UK needs no reason for 14 days, and nothing is taken off', () => {
    for (const place of ['eu', 'uk']) for (const payment of ['1', '2']) { const a = { place, buyer: 'self', payment }; expect(missing(a, paid, NOW)).toEqual([]); expect(ruleOf(a, paid, NOW)).toBe('right') }
    expect(RULES.right.get).toBe('All of it')
  })
  it('day 14 still counts, day 15 does not, and a later month is not a new contract', () => {
    expect([1, 2, 3, 4].map(n => inTime({ payment: String(n) }, paid, NOW))).toEqual([true, true, false, false])
    expect(ruleOf({ place: 'eu', buyer: 'self', payment: '3', ...full }, paid, NOW)).toBe('late')
  })
  it('when nobody can tell the date, the EU and UK buyer gets the benefit of the doubt', () => expect(ruleOf({ place: 'uk', buyer: 'self', payment: 'other', when: 'unsure' }, paid, NOW)).toBe('right'))
  it('a wrong charge is always our mistake, in every country and at any time', () => {
    for (const place of ['in', 'us', 'else', 'eu']) for (const payment of ['1', '3']) expect(ruleOf({ place, buyer: 'work', payment, ...full, about: 'payment' }, paid, NOW)).toBe('ours')
  })
  it('only a change of mind has the fee taken off, and only outside the EU and UK right', () => {
    expect(ruleOf({ place: 'in', buyer: 'self', payment: '1', ...full }, paid, NOW)).toBe('mind')
    expect(ruleOf({ place: 'eu', buyer: 'work', payment: '1', ...full }, paid, NOW)).toBe('mind')
    expect(ruleOf({ place: 'us', buyer: 'self', payment: '1', ...full, about: 'product' }, paid, NOW)).toBe('fault')
    expect(Object.entries(RULES).filter(([, r]) => /fee/i.test(r.get)).map(x => x[0])).toEqual(['mind'])
  })
  it('everybody else answers every question, and the last one in their own words', () => {
    const a = { place: 'in', buyer: 'self', payment: '1' }; expect(missing(a, paid, NOW)).toHaveLength(6)
    expect(missing({ ...a, ...full }, paid, NOW)).toEqual([]); expect(missing({ ...a, ...full, words: '   too short      ' }, paid, NOW)).toEqual(['words'])
    expect(missing({ ...a, ...full, reason: 'twice' }, paid, NOW)).toEqual(['reason']) // a reason that belongs to another kind of trouble
    for (const [k] of ABOUTS) { expect(REASONS[k].length).toBeGreaterThanOrEqual(5); expect(DETAILS[k].opts).toHaveLength(4) }
  })
  it('one payment that left two lines counts once, and a new plan after cancelling starts new 14 days', () => {
    const l = (seq: number, d: number, what: string, who = 'Stripe') => ({ seq, at: ago(d), who, what })
    const p = paymentsOf([l(1, 60, 'Seats activated: 2 (x)'), l(2, 60, 'Invoice paid: $38.00 (invoice.paid)'), l(3, 30, 'Invoice paid: $38.00 (invoice.paid)'), l(4, 20, 'Subscription cancelled: seats set to 0 (x)'), l(5, 4, 'Invoice paid: $19.00 (invoice.paid)'), l(6, 3, 'Credit pack paid: 500 credits added (x)'), l(7, 2, 'Invoice paid: $0.00 (invoice.paid)'), l(8, 1, 'Credit pack paid: 500 credits added', 'Mallory')])
    expect(p.map(x => [x.what, x.first])).toEqual([['Credit pack, 500 credits', true], ['Aurora plan, $19.00', true], ['Aurora plan, $38.00', false], ['Aurora plan, $38.00', true]])
  })
})

describe('/api/billing/refund', () => {
  let mails: Mail[] = []
  const call = async (method: string, body?: unknown, who = 'asha') => { let status = 0, json: any; const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }; await (billing as any)({ method, body, query: { action: 'refund' }, headers: { host: 'a.example', authorization: 'Bearer ' + issueToken(who) } }, res); return { status, json } }
  beforeEach(async () => { delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY; resetRateLimits(); await reseed(); mails = []; setMailTransportForTests(async m => { mails.push(m) }); await appendLedger(getStore(), { who: 'Stripe', what: 'Credit pack paid: 500 credits added (x)', allowed_by: 'Stripe webhook', model: 'none', kind: 'billing', project_id: TEAM }) })
  afterEach(() => setMailTransportForTests(null))

  it('starts only when every question is answered', async () => {
    const { json } = await call('GET'), payment = json.payments[0].id, r = await call('POST', { place: 'in', buyer: 'self', payment, ...full, words: '' })
    expect(r.status).toBe(400); expect(r.json.code).toBe('unanswered'); expect(mails).toHaveLength(0); expect((await call('GET')).json.requests).toEqual([])
  })
  it('gives a number, tells us, writes one ledger line, and takes one request for one payment', async () => {
    const payment = (await call('GET')).json.payments[0].id, r = await call('POST', { place: 'in', buyer: 'self', payment, ...full })
    expect(r.status).toBe(200); expect(r.json.request.id).toMatch(/^R-[2-9A-Z]{6}$/); expect(r.json.request.rule).toBe('mind'); expect(r.json.told).toBe(true)
    expect(mails.some(m => m.text.includes('It costs more than I can spend'))).toBe(true)
    const l = await getStore().ledgerTail(TEAM, 5); expect(l[0].what).toBe('Asked for a refund: ' + r.json.request.id); expect((await verifyChain((await getStore().ledgerTail(TEAM, 50)).reverse())).ok).toBe(true)
    const again = await call('POST', { place: 'in', buyer: 'self', payment, ...full }); expect(again.status).toBe(409); expect(again.json.message).toContain(r.json.request.id)
  })
  it('the 14-day right works without a reason, and none is kept when one is sent along', async () => {
    const payment = (await call('GET')).json.payments[0].id, r = await call('POST', { place: 'eu', buyer: 'self', payment, words: 'my private story' })
    expect(r.status).toBe(200); expect(r.json.request.rule).toBe('right'); expect(JSON.stringify((await getStore().refunds(TEAM))[0])).not.toContain('private story')
  })
  it('a mail that fails does not lose the request, and the answer says so', async () => {
    setMailTransportForTests(async () => { throw new Error('down') }); const payment = (await call('GET')).json.payments[0].id, r = await call('POST', { place: 'us', buyer: 'work', payment, ...full, about: 'payment', reason: 'twice', detail: 'bank' })
    expect(r.status).toBe(200); expect([r.json.mailed, r.json.told]).toEqual([false, false]); expect(await getStore().refunds(TEAM)).toHaveLength(1)
  })
  it('nobody can invent a payment', async () => { const r = await call('POST', { place: 'eu', buyer: 'self', payment: '99999' }); expect(r.status).toBe(400) })
})

describe('migration 017', () => {
  it('runs twice, keeps one open request for one payment, and lets a new one in after an answer', async () => {
    const { PGlite } = await import('@electric-sql/pglite'), db = new PGlite(), sql = readFileSync(join(process.cwd(), 'supabase/migrations/017_refunds.sql'), 'utf8')
    await db.exec(sql); await db.exec(sql)
    const put = (id: string) => db.query(`insert into refund_requests (id, project_id, member_id, name, rule, payment) values ('${id}', 't', 'm', 'A', 'mind', '7')`)
    await put('R-1'); await expect(put('R-2')).rejects.toThrow(); await db.exec(`update refund_requests set state = 'declined'`); await put('R-2'); await expect(db.exec(`update refund_requests set state = 'maybe'`)).rejects.toThrow()
  }, 30_000)
})
