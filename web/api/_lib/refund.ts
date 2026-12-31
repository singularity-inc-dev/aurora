/**
 * The refund rules, in one place. Pure: the screen shows with it and the server decides with it, so both always say the same.
 * A person at Singularity reads every request and pays the money back in Stripe. Nothing here moves money.
 */
export type Place = 'in' | 'eu' | 'uk' | 'us' | 'else'
export type About = 'payment' | 'product' | 'mind'
/** right = the 14 days the law gives a private buyer in the EU and the UK. ours = our mistake. fault = Aurora did not work as we said. */
export type Rule = 'right' | 'ours' | 'fault' | 'mind' | 'late'
export type RefundState = 'sent' | 'looking' | 'agreed' | 'paid' | 'declined'
export type Opt = readonly [id: string, text: string]

export const DAYS = 14
export const WORDS_MIN = 20, WORDS_MAX = 2000
export const PLACES: ReadonlyArray<readonly [Place, string]> = [['in', 'India'], ['eu', 'EU, Iceland, Norway or Liechtenstein'], ['uk', 'United Kingdom'], ['us', 'United States'], ['else', 'Somewhere else']]
export const BUYERS: readonly Opt[] = [['self', 'For myself'], ['work', 'For my company or my work']]
export const WHENS: readonly Opt[] = [['new', 'In the last 14 days'], ['old', 'Longer ago'], ['unsure', 'I am not sure']]
export const ABOUTS: ReadonlyArray<readonly [About, string, string]> = [
  ['payment', 'The payment is wrong', 'Charged twice, a wrong amount, or a charge you did not expect'],
  ['product', 'Aurora did not work for me', 'Agents, jobs, checks, credits or speed'],
  ['mind', 'I changed my mind', 'You do not need it, or it does not fit']]
export const REASONS: Record<About, readonly Opt[]> = {
  payment: [['twice', 'I was charged twice'], ['amount', 'The amount or the number of seats is wrong'], ['after', 'I was charged after I cancelled'], ['notme', 'I did not make this payment'], ['missing', 'I paid, but the credits or seats never came']],
  product: [['connect', 'I could not connect my agent'], ['stuck', 'Jobs got stuck or failed'], ['missed', "Hardy's checks missed something"], ['quality', 'The finished work was not good enough'], ['credits', 'Credits ran out faster than the card said'], ['down', 'Aurora was slow or not reachable'], ['clash', 'Agents still got in each other\'s way']],
  mind: [['need', 'I do not need it any more'], ['price', 'It costs too much for me'], ['other', 'I moved to another tool'], ['mistake', 'I bought the wrong thing by mistake'], ['feature', 'A feature I need is not there'], ['team', 'My team does not use it']] }
/** One more question that only makes sense for what went wrong. */
export const DETAILS: Record<About, { ask: string; opts: readonly Opt[] }> = {
  payment: { ask: 'Where did you see it?', opts: [['bank', 'On my bank or card statement'], ['receipt', 'On the receipt from Stripe'], ['billing', 'On the Billing page in Aurora'], ['told', 'Someone in my team told me']] },
  product: { ask: 'How often did it happen?', opts: [['once', 'Once'], ['some', 'A few times'], ['most', 'Most of the time'], ['always', 'Every time']] },
  mind: { ask: 'How much did you use Aurora?', opts: [['none', 'Not at all'], ['few', 'A few jobs'], ['weekly', 'Every week'], ['daily', 'Every day']] } }
export const HELPED: readonly Opt[] = [['fixed', 'Yes, but it was not solved'], ['silent', 'Yes, and nobody answered'], ['no', 'No'], ['how', 'I did not know where to ask']]
export const WANTS: readonly Opt[] = [['money', 'My money back, and I keep my account'], ['leave', 'My money back, and cancel my plan'], ['credits', 'Credits instead of money'], ['fix', 'Fix it first, then I decide']]

export interface Paid { id: string; at: string; what: string; kind: 'seats' | 'credits'; /** the first payment of a plan, or a pack: this is when the 14 days start */ first: boolean }
/** What was paid, out of the ledger lines Stripe wrote. One payment can leave two lines (seats and invoice); it counts once. */
export function paymentsOf(rows: Array<{ seq: number; at: string; who: string; what: string }>): Paid[] {
  const own = rows.filter(r => r.who === 'Stripe').sort((a, b) => a.seq - b.seq), out: Paid[] = []; let running = false
  for (const r of own) {
    const pack = /^Credit pack paid: (\d+) credits/.exec(r.what), bill = /^Invoice paid: \$(\d+\.\d\d)/.exec(r.what), seats = /^Seats activated: (\d+)/.exec(r.what), near = (p: Paid) => p.kind === 'seats' && Math.abs(Date.parse(p.at) - Date.parse(r.at)) < 10 * 60_000
    if (pack) out.push({ id: String(r.seq), at: r.at, what: `Credit pack, ${pack[1]} credits`, kind: 'credits', first: true })
    else if (bill && +bill[1] > 0) { const same = out.find(near); if (same) same.what = `Aurora plan, $${bill[1]}`; else { out.push({ id: String(r.seq), at: r.at, what: `Aurora plan, $${bill[1]}`, kind: 'seats', first: !running }); running = true } }
    else if (seats && !out.some(near)) { out.push({ id: String(r.seq), at: r.at, what: `Aurora plan, ${seats[1]} ${seats[1] === '1' ? 'seat' : 'seats'}`, kind: 'seats', first: !running }); running = true }
    else if (r.what.startsWith('Subscription cancelled')) running = false
  }
  return out.reverse()
}

export interface Answers { place?: string; buyer?: string; payment?: string; when?: string; about?: string; reason?: string; detail?: string; helped?: string; want?: string; words?: string }
const has = (l: ReadonlyArray<readonly [string, ...string[]]>, v: unknown) => l.some(x => x[0] === v)
/** Still inside the 14 days? Day 1 is the day after the payment. Null = we cannot tell from here. */
export function inTime(a: Answers, paid: Paid[], now = Date.now()): boolean | null {
  if (a.payment === 'other') return a.when === 'new' ? true : a.when === 'old' ? false : null
  const p = paid.find(x => x.id === a.payment); if (!p) return null
  const day = (t: number) => Math.floor(t / 864e5); return p.first && day(now) - day(Date.parse(p.at)) <= DAYS
}
/** A private buyer in the EU or the UK inside the 14 days: no reason, no fee, no further question. When we cannot tell, the buyer gets the benefit of the doubt. */
export const hasRight = (a: Answers, paid: Paid[], now?: number) => (a.place === 'eu' || a.place === 'uk') && a.buyer === 'self' && inTime(a, paid, now) !== false
export function ruleOf(a: Answers, paid: Paid[], now?: number): Rule | null {
  if (!a.payment) return null
  if (hasRight(a, paid, now)) return 'right'
  if (a.about === 'payment') return 'ours'
  if (a.about === 'product') return 'fault'
  return inTime(a, paid, now) === false ? 'late' : a.about === 'mind' ? 'mind' : null
}
export const RULES: Record<Rule, { get: string; why: string }> = {
  right: { get: 'All of it', why: 'You are inside the 14 days the law gives you. You do not have to say why, and nothing is taken off.' },
  ours: { get: 'All of it', why: 'A double or wrong charge is our mistake. When we see it, you get everything back and nothing is taken off.' },
  fault: { get: 'All of it, if it was our fault', why: 'When Aurora did not do what we said it does, you get everything back. If it did, the rule for a change of mind counts.' },
  mind: { get: "All of it, minus Stripe's fee", why: 'Stripe keeps its fee for your payment and does not give it back to us. We take off exactly that and nothing more, and tell you the amount before we send the money.' },
  late: { get: 'Usually nothing', why: 'After 14 days we do not pay back a change of mind. You can cancel at any time and keep Aurora until the end of the month you paid for. You can still send this, and a person reads it.' } }

export type Need = keyof Answers
/** The questions this person still has to answer, in order. Empty = it can be sent. */
export function missing(a: Answers, paid: Paid[], now?: number): Need[] {
  const out: Need[] = []
  if (!has(PLACES, a.place)) out.push('place')
  if (!has(BUYERS, a.buyer)) out.push('buyer')
  if (a.payment !== 'other' && !paid.some(p => p.id === a.payment)) out.push('payment')
  if (a.payment === 'other' && !has(WHENS, a.when)) out.push('when')
  if (out.length || hasRight(a, paid, now)) return out
  const g = a.about as About; if (!has(ABOUTS, g)) return ['about', 'reason', 'detail', 'helped', 'want', 'words']
  if (!has(REASONS[g], a.reason)) out.push('reason')
  if (!has(DETAILS[g].opts, a.detail)) out.push('detail')
  if (!has(HELPED, a.helped)) out.push('helped')
  if (!has(WANTS, a.want)) out.push('want')
  if ((a.words ?? '').trim().length < WORDS_MIN) out.push('words')
  return out
}
const say = (l: ReadonlyArray<readonly [string, ...string[]]>, v?: string) => l.find(x => x[0] === v)?.[1] ?? ''
/** The whole request in plain lines: for the last look before sending, for the copy by email and for us. */
export function linesOf(a: Answers, paid: Paid[]): Array<[string, string]> {
  const p = paid.find(x => x.id === a.payment), g = a.about as About | undefined, out: Array<[string, string]> = [['Where you live', say(PLACES, a.place)], ['Who it was for', say(BUYERS, a.buyer)], ['Payment', p ? `${p.what}, paid ${p.at.slice(0, 10)}` : `Not in the list. Paid: ${say(WHENS, a.when).toLowerCase()}`]]
  if (g && has(ABOUTS, g)) out.push(['What it is about', say(ABOUTS, g)], ['What happened', say(REASONS[g], a.reason)], [DETAILS[g].ask, say(DETAILS[g].opts, a.detail)], ['Asked for help before', say(HELPED, a.helped)], ['What you want', say(WANTS, a.want)])
  if (a.words?.trim()) out.push(['In your words', a.words.trim()])
  return out.filter(x => x[1])
}
export const STATES: Record<RefundState, string> = { sent: 'We have it', looking: 'We are looking at it', agreed: 'Agreed, money is on its way', paid: 'Paid back', declined: 'Not agreed' }
