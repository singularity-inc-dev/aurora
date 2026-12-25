import { HttpError } from './http.js'
import type { Principal } from './auth.js'
import { FIRST, projIn, repoIdOf } from './space.js'
import type { Store } from './store.js'
import type { Talk, TalkLine } from './types.js'

/** Keys people paste by accident are not kept. The sentence around them stays. */
const masked = (t: string) => t.replace(/\b(sk|pk|rk|ghp|gho|ghs|github_pat|xox[abpr]|AIza|eyJ|AKIA|re|whsec)[-_][-_A-Za-z0-9]{12,}|\b(AIza|eyJ|AKIA)[-_A-Za-z0-9.]{12,}/g, '[key removed]')
/** A person's own conversations with Hardy. Only the person who wrote one can list, read, rename or delete it. */
const MAX = { talks: 500, lines: 400, title: 80 }
const cut = (s: string, n: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, '') + '…' }
export const talkView = (t: Talk) => ({ id: t.id, project: t.repo_id ?? FIRST, title: t.title, pinned: t.pinned, jobs: t.jobs, at: t.updated_at })
export const lineView = (l: TalkLine) => ({ id: l.id, who: l.who, text: l.body, job: l.task_id, at: l.created_at })

export async function talkIn(store: Store, me: Principal, id: unknown): Promise<Talk> {
  const t = typeof id === 'string' ? await store.talk(id.slice(0, 80)) : null
  if (!t || t.member_id !== me.memberId || t.project_id !== me.projectId) throw new HttpError(404, 'no_chat', 'That chat does not exist.')
  return t
}
/** The chat a request names, or a new one with these words as its name. */
export async function talkFor(store: Store, me: Principal, id: unknown, project: unknown, words: string): Promise<Talk> {
  if (id !== undefined && id !== null && id !== '') return talkIn(store, me, id)
  const p = await projIn(store, me.projectId, project), now = new Date().toISOString()
  if ((await store.talks(me.memberId)).length >= MAX.talks) throw new HttpError(409, 'too_many', `You have ${MAX.talks} chats. Delete some old ones first.`)
  const t: Talk = { id: 'k-' + crypto.randomUUID(), project_id: me.projectId, member_id: me.memberId, repo_id: repoIdOf(p), title: cut(words, 60) || 'New chat', pinned: false, jobs: [], created_at: now, updated_at: now }
  await store.insertTalk(t); return t
}
let last = 0
/** Lines of one moment keep their order: every time is at least a millisecond after the one before. */
const stamp = () => { last = Math.max(Date.now(), last + 1); return new Date(last).toISOString() }
export async function addLines(store: Store, t: Talk, lines: Array<{ who: 'me' | 'hardy'; body: string; task?: string }>): Promise<TalkLine[]> {
  if ((await store.talkLines(t.id)).length + lines.length > MAX.lines) throw new HttpError(409, 'chat_full', 'This chat is full. Start a new one, the old one stays in your list.')
  const rows = lines.map((l): TalkLine => ({ id: 'q-' + crypto.randomUUID(), talk_id: t.id, who: l.who, body: masked(l.body).slice(0, 4000), task_id: l.task ?? null, created_at: stamp() }))
  await store.insertTalkLines(rows)
  const jobs = [...new Set([...t.jobs, ...rows.flatMap(r => (r.task_id ? [r.task_id] : []))])]
  await store.patchTalk(t.id, { updated_at: rows[rows.length - 1].created_at, jobs }); t.jobs = jobs
  return rows
}
/** What Hardy is told about the talk so far. It comes from what was saved, never from the browser. */
export const pastOf = (lines: TalkLine[]) => lines.slice(-10).map(l => ({ role: l.who === 'me' ? 'user' as const : 'model' as const, text: l.task_id ? `(This was handed over as a job.) ${l.body}`.slice(0, 2000) : l.body.slice(0, 2000) }))

export async function talkSave(store: Store, me: Principal, b: Record<string, unknown>) {
  const t = await talkIn(store, me, b.id), patch: Partial<Talk> = {}
  if (b.title !== undefined) { const title = typeof b.title === 'string' ? cut(b.title, MAX.title) : ''; if (!title) throw new HttpError(400, 'bad_title', 'Give the chat a name.'); patch.title = title }
  if (typeof b.pinned === 'boolean') patch.pinned = b.pinned
  if (Object.keys(patch).length) await store.patchTalk(t.id, patch)
}
export const talkDrop = async (store: Store, me: Principal, id: unknown) => { await store.dropTalk((await talkIn(store, me, id)).id) }
/** Finds a word in the names and in everything said, in this person's own chats only. */
export async function talkFind(store: Store, me: Principal, q: string) {
  const mine = (await store.talks(me.memberId)).filter(t => t.project_id === me.projectId), w = q.trim().slice(0, 80); if (w.length < 2) return []
  const lines = await store.findTalkLines(mine.map(t => t.id), w), hit = new Map<string, string>()
  for (const l of lines) if (!hit.has(l.talk_id)) { const i = Math.max(0, l.body.toLowerCase().indexOf(w.toLowerCase()) - 24); hit.set(l.talk_id, (i ? '…' : '') + cut(l.body.slice(i), 90)) }
  return mine.filter(t => hit.has(t.id) || t.title.toLowerCase().includes(w.toLowerCase())).map(t => ({ id: t.id, line: hit.get(t.id) ?? null }))
}
