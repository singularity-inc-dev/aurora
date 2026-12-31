import { HttpError, type Req } from '../http.js'
import { requireMember, type Principal } from '../auth.js'
import { appendLedger } from '../ledger.js'
import { sendMail } from '../mailer.js'
import { limit } from '../ratelimit.js'
import { linesOf, missing, paymentsOf, ruleOf, RULES, WORDS_MAX, type Answers } from '../refund.js'
import { ConflictError, getStore, type Store } from '../store.js'
import type { RefundRow } from '../types.js'
import { jsonBody } from './raw.js'

/** Where requests go. The same address the site shows. */
const INBOX = () => process.env.SUPPORT_EMAIL?.trim() || 'singularity.dev.inc@gmail.com'
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ' // nothing that looks like something else
const ticket = () => 'R-' + [...crypto.getRandomValues(new Uint8Array(6))].map(n => LETTERS[n % LETTERS.length]).join('')
const view = (r: RefundRow) => ({ id: r.id, at: r.created_at, rule: r.rule, state: r.state, answer: r.answer, lines: r.answers.lines ?? [] })
export type RefundView = ReturnType<typeof view>
const paidOf = async (store: Store, team: string) => paymentsOf((await store.ledgerTail(team, 2000)).map(r => ({ seq: r.seq, at: r.ts, who: r.who, what: r.what })))
/** The admin sees every request of the team. Everybody else sees their own. */
const seen = (me: Principal, l: RefundRow[]) => l.filter(r => me.role === 'admin' || r.member_id === me.memberId).map(view)

export async function refundList(req: Req) {
  const me = await requireMember(req), store = getStore(), [paid, rows] = await Promise.all([paidOf(store, me.projectId), store.refunds(me.projectId)])
  return { body: { payments: paid, requests: seen(me, rows) } }
}

const KEYS = ['place', 'buyer', 'payment', 'when', 'about', 'reason', 'detail', 'helped', 'want', 'words'] as const
export async function refundAsk(req: Req) {
  const me = await requireMember(req); limit(req, 'refund', 10, 3_600_000, me.memberId)
  const b = (await jsonBody(req)) as Record<string, unknown>, a: Answers = {}
  for (const k of KEYS) if (typeof b[k] === 'string') a[k] = (b[k] as string).slice(0, k === 'words' ? WORDS_MAX : 40)
  const store = getStore(), paid = await paidOf(store, me.projectId), left = missing(a, paid)
  if (left.length) throw new HttpError(400, 'unanswered', left.includes('words') && left.length === 1 ? 'Tell us what went wrong in a sentence or two.' : 'Answer every question first. Then the request can be sent.', { left })
  const rule = ruleOf(a, paid)!, member = await store.memberById(me.memberId), email = member?.email ?? null, at = new Date().toISOString()
  // On the short way no reason is asked, so none is kept, whatever was sent along.
  if (rule === 'right') for (const k of ['about', 'reason', 'detail', 'helped', 'want', 'words'] as const) delete a[k]
  const lines = linesOf(a, paid), row: RefundRow = { id: ticket(), project_id: me.projectId, member_id: me.memberId, name: me.name, email, rule, payment: a.payment!, answers: { ...a, lines }, state: 'sent', answer: null, created_at: at, updated_at: at }
  const open = (l: RefundRow[]) => l.find(r => r.payment === row.payment && r.payment !== 'other' && ['sent', 'looking', 'agreed'].includes(r.state)), twice = (r?: RefundRow) => new HttpError(409, 'already_asked', r ? `There is already a request for this payment: ${r.id}.` : 'There is already a request for this payment.')
  const old = open(await store.refunds(me.projectId)); if (old) throw twice(old)
  try { await store.insertRefund(row) } catch (e) { if (e instanceof ConflictError) throw twice(open(await store.refunds(me.projectId))); throw e }
  // The request is safe from here on. A mail or a ledger line that fails never undoes it.
  try { await appendLedger(store, { who: me.name, what: `Asked for a refund: ${row.id}`, allowed_by: me.name, model: 'none', kind: 'billing', project_id: me.projectId }) } catch { /* ledger unavailable */ }
  const text = lines.map(([k, v]) => `${k}: ${v}`).join('\n'), stamp = `${at.slice(0, 10)} at ${at.slice(11, 16)} UTC`
  const [mine, ours] = await Promise.allSettled([
    email ? sendMail({ to: email, subject: `We have your ${rule === 'right' ? 'withdrawal' : 'refund request'} ${row.id}`, text: `Hi ${me.name},\n\nWe received your ${rule === 'right' ? 'withdrawal from the contract' : 'refund request'} on ${stamp}. Its number is ${row.id}.\n\nA person reads it and answers within 3 working days. Money goes back the way you paid.\n\nWhat you sent:\n${text}\n\nAurora, by Singularity\n${INBOX()}` }) : Promise.reject(new Error('no address')),
    sendMail({ to: INBOX(), subject: `Refund ${row.id}: ${rule}`, text: `${me.name} <${email ?? 'no address'}> asked on ${stamp}.\nTeam: ${me.projectId}\nRule: ${rule}. ${RULES[rule].why}\n\n${text}\n\n${rule === 'right' || a.want === 'leave' ? 'Cancel the plan in Stripe too, if this payment was for seats. ' : ''}Pay it back in Stripe, then set "state" of ${row.id} in the refund_requests table.` })])
  return { body: { request: view(row), mailed: mine.status === 'fulfilled', told: ours.status === 'fulfilled', requests: seen(me, await store.refunds(me.projectId)) } }
}
