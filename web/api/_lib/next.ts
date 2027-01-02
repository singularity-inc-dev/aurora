import { HttpError } from './http.js'
import type { Principal } from './auth.js'
import type { Store } from './store.js'
import { KEEP_UPDATES, type Seen } from './tour.js'
import type { Card, Task } from './types.js'

/**
 * Hardy speaks up by himself, with care. He offers one follow-up at a time, only when a job has just finished, never in the middle of work.
 * A yes writes a draft plan. Nothing starts and nothing is spent on agents until the person presses Go. Two times no, and he is quiet for a week.
 */
type Next = NonNullable<Card['next']>[number]
const WEEK = 7 * 86_400_000, uid = () => crypto.randomUUID().slice(0, 8)
export const nextIn = (l: Array<{ text: string; why: string }>, from: Next['from']): Next[] => l.filter(n => n.text.length >= 8).slice(0, 2).map(n => ({ id: uid(), ...n, from, state: 'open' }))

export function offersFor(jobs: Array<Task & { card: Card }>, me: string, seen: Seen | null | undefined, now = Date.now()): Array<{ job: string; offer: Pick<Next, 'id' | 'text' | 'why' | 'from'> }> {
  if (seen?.suggest === false) return []
  const own = jobs.filter(t => t.owner === me && t.card.next?.length && t.finished_at && now - Date.parse(t.finished_at) < WEEK).sort((a, b) => Date.parse(b.finished_at!) - Date.parse(a.finished_at!))
  const answers = own.flatMap(t => t.card.next!.filter(n => n.state !== 'open')); if (answers.length >= 2 && answers.slice(0, 2).every(n => n.state === 'no')) return []
  const t = own.find(x => x.ready_state === 'ready' && x.outcome !== 'rejected' && x.card.next!.some(n => n.state === 'open')), o = t?.card.next!.find(n => n.state === 'open')
  return t && o ? [{ job: t.task_id, offer: { id: o.id, text: o.text, why: o.why, from: o.from } }] : []
}
export async function answerNext(store: Store, me: Principal, b: Record<string, unknown>) {
  const t = await store.task(String(b.id ?? '')); if (!t?.card || t.project_id !== me.projectId || t.owner !== me.owner) throw new HttpError(404, 'not_found', 'That job does not exist.')
  let hit = false
  await store.patchCard(t.task_id, c => { hit = !!c.next?.some(n => n.id === b.next && n.state === 'open'); return hit ? { ...c, next: c.next!.map(n => (n.id === b.next ? { ...n, state: b.yes === true ? 'yes' : 'no' } : n)) } : null })
  if (!hit) throw new HttpError(409, 'answered', 'That was answered already.')
}
/** Remembers what a person was shown, in every team they are in, so nobody gets the same tour twice. */
export async function markSeen(store: Store, me: Principal, b: Record<string, unknown>) {
  const m = await store.memberById(me.memberId); if (!m) return
  const all = m.email && m.email_verified_at ? (await store.membersByEmail(m.email)).filter(x => x.email_verified_at) : [m]
  for (const x of all.some(y => y.id === m.id) ? all : [m, ...all]) {
    const old = x.seen ?? {}, seen: Seen = { ...old }
    if (b.welcome === true) seen.welcome = old.welcome ?? new Date().toISOString()
    if (typeof b.update === 'string') seen.updates = [...new Set([...(old.updates ?? []), b.update.slice(0, 20)])].slice(-KEEP_UPDATES * 2)
    if (typeof b.suggest === 'boolean') seen.suggest = b.suggest
    try { await store.patchMember(x.id, { seen }, {}) } catch { /* before migration 019 the browser remembers it */ }
  }
}
