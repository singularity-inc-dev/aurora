import { HttpError } from './http.js'
import type { Principal } from './auth.js'
import { appConfigured, asInstallation, installationToken } from './githubapp.js'
import { repoSlug } from './github.js'
import { appendLedger } from './ledger.js'
import { parseRepoInput } from './repo.js'
import { saveSettings } from './settings.js'
import type { Store } from './store.js'
import type { AgentRow, Project, SpaceRow, Task } from './types.js'

/**
 * Everything a team shares besides jobs: its projects, notes, the workspace chat, who is here, and what agents are changing right now.
 * A team's first project is the team row itself (as it always was); further ones are rows. Its id is 'first' outside the database.
 */
export const FIRST = 'first'
export interface Proj { id: string; name: string; repo: string | null; installation: string | null; base: string | null; colour: number; /** what it is, in a sentence */ about: string | null }
const one = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const uid = () => crypto.randomUUID()
const say = (store: Store, me: Principal, what: string) => appendLedger(store, { who: me.name, what, allowed_by: me.name, model: 'none', kind: 'manual', project_id: me.projectId })
/** Lines that look like a password or key never leave through the live view or the notes agents write. The helper drops them too. */
export const noSecrets = (t: string) => t.split('\n').filter(l => !/(key|secret|token|password|passwd|pin)["']?\s*[:=]\s*\S|\b(sk|pk|rk|ghp|gho|xox[abp]|AIza|eyJ)[-_A-Za-z0-9]{12,}|-----BEGIN/i.test(l)).join('\n')
/** A branch name git accepts and that is safe on a command line and in a web address. */
export const BRANCH = /^(?![-/.])(?!.*(\.\.|\/\/|@\{|\.lock(\/|$)))[A-Za-z0-9._\-/]{1,120}(?<![/.])$/
export const branchIn = (v: unknown): string | null => { if (v === null || v === undefined || v === '') return null; const b = one(v, 130).replace(/^origin\//, ''); if (!BRANCH.test(b)) throw new HttpError(400, 'bad_branch', 'That is not a branch name.'); return b }

const firstOf = (p: Project): Proj => ({ id: FIRST, name: p.settings?.first?.name ?? repoSlug(p.repo_url)?.split('/')[1] ?? 'My first project', repo: repoSlug(p.repo_url), installation: p.github_installation_id ?? null, base: p.settings?.first?.base ?? null, colour: p.settings?.first?.colour ?? 1, about: p.settings?.first?.about ?? null })
const projOfRow = (r: SpaceRow): Proj => ({ id: r.id, name: r.data.name, repo: repoSlug(r.data.repo_url), installation: r.data.installation ?? null, base: r.data.base ?? null, colour: r.data.colour ?? 2, about: r.data.about ?? null })
export const projectsFrom = (team: Project | null, rows: SpaceRow[]): Proj[] => (team ? [firstOf(team), ...rows.filter(r => r.kind === 'project').sort((a, b) => String(a.data.at).localeCompare(String(b.data.at))).map(projOfRow)] : [])
/** The project a request names. No name = the first one. Another team's project does not exist here. */
export async function projIn(store: Store, team: string, id: unknown): Promise<Proj> {
  if (id === undefined || id === null || id === '' || id === FIRST) { const p = await store.project(team); if (!p) throw new HttpError(404, 'not_found', 'That team no longer exists.'); return firstOf(p) }
  const r = typeof id === 'string' ? await store.row(id.slice(0, 80)) : null
  if (!r || r.kind !== 'project' || r.project_id !== team) throw new HttpError(404, 'no_project', 'That project does not exist.')
  return projOfRow(r)
}
export const repoIdOf = (p: Proj) => (p.id === FIRST ? null : p.id)
export const viewId = (x: { repo_id?: string | null }) => x.repo_id ?? FIRST
export const projOf = (store: Store, team: string, x: { repo_id?: string | null }) => projIn(store, team, x.repo_id)
/** Jobs only wait for, build on and are tested with jobs in the same project that start from the same branch. */
export const laneOf = (t: Pick<Task, 'repo_id' | 'card'>) => `${t.repo_id ?? FIRST}|${t.card?.base ?? ''}`

const admin = (me: Principal, what: string) => { if (me.role !== 'admin') throw new HttpError(403, 'not_admin', `Only an admin can ${what}.`) }
/** Links a repo to a project. A GitHub connection was checked against the old repo only, so it has to be made again. */
export async function linkRepo(store: Store, me: Principal, id: unknown, url: string) {
  const p = await projIn(store, me.projectId, id)
  if (p.id === FIRST) { await store.setRepoUrl(me.projectId, url); if (p.installation) await store.setGithubInstallation(me.projectId, null) }
  else await store.changeRow(p.id, d => ({ ...d, repo_url: url, installation: null }))
}
export async function setInstallation(store: Store, team: string, p: Proj, installation: string | null) {
  if (p.id === FIRST) await store.setGithubInstallation(team, installation)
  else await store.changeRow(p.id, d => ({ ...d, installation, nonce: null }))
}

export async function projectSave(store: Store, me: Principal, b: Record<string, unknown>): Promise<string> {
  admin(me, 'add or change projects')
  const name = one(b.name, 40), colour = Number(b.colour), base = b.base === undefined ? undefined : branchIn(b.base), about = typeof b.about === 'string' ? one(b.about.replace(/\s+/g, ' '), 200) : undefined
  if (b.id === undefined) {
    if (name.length < 2) throw new HttpError(400, 'bad_name', 'Give the project a name of 2 to 40 characters.')
    const rows = await store.rows(me.projectId, ['project']); if (rows.length >= 30) throw new HttpError(409, 'too_many', 'A team can have 30 projects.')
    if (projectsFrom(await store.project(me.projectId), rows).some(p => p.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, 'name_taken', 'There is already a project with that name.')
    let url: string | null = null
    if (one(b.url, 300)) { const r = parseRepoInput(b.url); if (!r.ok) throw new HttpError(400, 'bad_repo_url', r.message); url = r.url }
    const id = 'p-' + uid()
    await store.putRow({ id, project_id: me.projectId, kind: 'project', data: { name, repo_url: url, installation: null, base: base ?? null, about: about || null, colour: colour >= 1 && colour <= 6 ? colour : ((rows.length + 1) % 6) + 1, at: new Date().toISOString() } })
    await say(store, me, `Added the project "${name}"${url ? ` (${url.slice(19)})` : ''}`); return id
  }
  const p = await projIn(store, me.projectId, b.id)
  if (b.name !== undefined && name.length < 2) throw new HttpError(400, 'bad_name', 'Give the project a name of 2 to 40 characters.')
  const patch = { ...(name ? { name } : {}), ...(base !== undefined ? { base } : {}), ...(colour >= 1 && colour <= 6 ? { colour } : {}), ...(about !== undefined ? { about } : {}) }
  if (p.id === FIRST) await saveSettings(store, me, s => ({ ...s, first: { ...s.first, ...patch } })); else await store.changeRow(p.id, d => ({ ...d, ...patch }))
  if (one(b.url, 300)) { const r = parseRepoInput(b.url); if (!r.ok) throw new HttpError(400, 'bad_repo_url', r.message); if (r.slug !== p.repo) await linkRepo(store, me, p.id, r.url) }
  await say(store, me, `Changed the project "${name || p.name}"`); return p.id
}
export async function projectDrop(store: Store, me: Principal, id: unknown) {
  admin(me, 'remove a project')
  const p = await projIn(store, me.projectId, id); if (p.id === FIRST) throw new HttpError(409, 'first', 'The first project cannot be removed. Rename it instead.')
  const open = (await store.tasks(me.projectId)).filter(t => t.repo_id === p.id && t.outcome === null); if (open.length) throw new HttpError(409, 'has_jobs', `"${p.name}" still has ${open.length} open ${open.length === 1 ? 'job' : 'jobs'}. Finish or delete them first.`)
  for (const a of (await store.agents(me.projectId)).filter(x => x.repo_id === p.id)) await store.deleteAgent(a.id)
  await store.dropRow(p.id); await store.dropMap(`${me.projectId}:${p.id}`); await say(store, me, `Removed the project "${p.name}" from Aurora. Nothing was changed on GitHub`)
}
/** Fills in a description that nobody wrote yet. One a person wrote, or emptied on purpose, is left alone. */
export async function projectAbout(store: Store, team: string, repo: string | null, about: string) {
  if (repo) await store.changeRow(repo, d => (d.about === undefined || d.about === null ? { ...d, about } : null))
  else { const p = await store.project(team), s = p?.settings ?? {}; if (p && s.first?.about === undefined) await store.swapSettings(team, { ...s, first: { ...s.first, about }, rev: (s.rev ?? 0) + 1 }, s.rev ?? null) }
}
/** Branch names, from GitHub when it is connected, else from the folder the helper runs in. */
export async function branchesOf(store: Store, me: Principal, id: unknown): Promise<{ names: string[]; main: string | null; from: 'github' | 'helper' | null }> {
  const p = await projIn(store, me.projectId, id)
  if (p.repo && p.installation && appConfigured()) try {
    const token = await installationToken(p.installation, p.repo.split('/')[1]), gh = <T>(path: string) => asInstallation<T>(token, `/repos/${p.repo}${path}`)
    const [info, list] = await Promise.all([gh<{ default_branch?: string }>(''), gh<Array<{ name: string }>>('/branches?per_page=100')])
    if (list.status === 200) return { names: list.body.map(x => x.name).filter(n => !n.startsWith('aurora/')), main: info.body?.default_branch ?? null, from: 'github' }
  } catch { /* fall back to what the helper sees */ }
  const infos = (await store.agents(me.projectId)).filter(a => viewId(a) === p.id && a.info?.branches?.length).sort((a, b) => String(b.info!.at).localeCompare(String(a.info!.at)))
  return infos[0] ? { names: infos[0].info!.branches!, main: infos[0].info!.base ?? null, from: 'helper' } : { names: [], main: null, from: null }
}

// ---- shared notes: what every agent of the project reads before it starts ----
const NOTE = { title: 80, body: 6000, all: 12_000 }
export const LEARNED = 'Learned by the agents'
export async function noteSave(store: Store, me: Principal, b: Record<string, unknown>): Promise<string> {
  const p = await projIn(store, me.projectId, b.project), title = one(b.title, NOTE.title), body = typeof b.body === 'string' ? b.body.trim().slice(0, NOTE.body) : ''
  if (title.length < 2) throw new HttpError(400, 'bad_note', 'Give the note a title.')
  const data = { project: p.id, title, body, by: me.name, at: new Date().toISOString() }
  if (b.id === undefined) {
    if ((await store.rows(me.projectId, ['note'])).length >= 60) throw new HttpError(409, 'too_many', 'There are 60 notes already. Delete one first.')
    const id = 'n-' + uid(); await store.putRow({ id, project_id: me.projectId, kind: 'note', data }); return id
  }
  const old = await noteIn(store, me.projectId, b.id)
  if (Number(b.rev) !== old.rev) throw new HttpError(409, 'note_moved', `${old.data.by} changed this note while you were writing. Copy your words, close the note and open it again.`)
  const done = await store.changeRow(old.id, d => ({ ...d, ...data, project: d.project })); if (!done) throw new HttpError(404, 'not_found', 'That note is gone.')
  return old.id
}
async function noteIn(store: Store, team: string, id: unknown) { const r = typeof id === 'string' ? await store.row(id) : null; if (!r || r.kind !== 'note' || r.project_id !== team) throw new HttpError(404, 'not_found', 'That note is gone.'); return r }
export async function noteDrop(store: Store, me: Principal, id: unknown) { await store.dropRow((await noteIn(store, me.projectId, id)).id) }
export const notesFor = (rows: SpaceRow[], project: string) => { let left = NOTE.all; return rows.filter(r => r.kind === 'note' && r.data.project === project).reverse().map(r => ({ title: String(r.data.title), body: String(r.data.body) })).filter(n => { left -= n.body.length; return left > 0 }) }
/** What an agent found out that the next one needs. At most the newest 40 lines are kept. */
export async function learn(store: Store, team: string, project: string, who: string, text: string) {
  const lines = noSecrets(text).split('\n').map(l => l.replace(/^[-*\s]+/, '').trim().slice(0, 200)).filter(l => l.length > 4).slice(0, 5); if (!lines.length) return
  const id = `n-learned-${team}-${project}`, add = (body: string) => [...new Set([...body.split('\n').filter(Boolean), ...lines.map(l => '- ' + l)])].slice(-40).join('\n'), at = new Date().toISOString()
  if (!(await store.changeRow(id, d => ({ ...d, body: add(String(d.body ?? '')), by: who, at })))) await store.putRow({ id, project_id: team, kind: 'note', data: { project, title: LEARNED, body: add(''), by: who, at } })
}

// ---- workspace chat ----
export async function chatSay(store: Store, me: Principal, project: string, text: string, who = me.owner) {
  await store.putRow({ id: 'c-' + uid(), project_id: me.projectId, kind: 'chat', data: { project, who, text, at: new Date().toISOString() } })
}

// ---- who is here, and what agents are changing right now ----
const HERE_MS = 12_000, LIVE_MS = 90_000
const unit = (v: unknown) => { const n = Number(v); return v === null || v === undefined || !Number.isFinite(n) ? null : Math.min(1, Math.max(0, Math.round(n * 1000) / 1000)) }
export async function here(store: Store, me: Principal, b: Record<string, unknown>) {
  const p = one(b.project, 80) || FIRST
  if (b.bye === true) await store.dropRow('h-' + me.memberId)
  else await store.putRow({ id: 'h-' + me.memberId, project_id: me.projectId, kind: 'here', data: { who: me.owner, project: p, page: one(b.page, 20), x: unit(b.x), y: unit(b.y), at: new Date().toISOString() } })
  return liveOf(await store.rows(me.projectId, ['here', 'live']), me.owner)
}
export function liveOf(rows: SpaceRow[], me: string, now = Date.now()) {
  const fresh = (r: SpaceRow, ms: number) => now - Date.parse(r.updated_at) < ms
  return {
    here: rows.filter(r => r.kind === 'here' && r.data.who !== me && fresh(r, HERE_MS)).map(r => ({ who: String(r.data.who), project: String(r.data.project), page: String(r.data.page), x: r.data.x as number | null, y: r.data.y as number | null })),
    live: rows.filter(r => r.kind === 'live' && fresh(r, LIVE_MS)).map(r => ({ job: String(r.data.job), step: String(r.data.step), agent: String(r.data.agent), doing: String(r.data.doing ?? 'building') as 'building' | 'testing' | 'waiting', files: r.data.files as Array<{ path: string; added: number; removed: number }>, code: (r.data.code ?? null) as { path: string; from: number; lines: string[] } | null, at: r.updated_at })),
  }
}
const liveId = (task: string) => 'l-' + task
/** The helper says which files are changing. The lines themselves only come along when the agent's owner switched that on. */
export async function liveSave(store: Store, team: string, a: AgentRow, t: Task, step: string, raw: unknown) {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null; if (!o) return
  const n = (v: unknown) => Math.max(0, Math.min(99_999, Math.round(Number(v)) || 0)), clean = (s: unknown, max: number) => String(s ?? '').replace(/[\0-\x08\x0b-\x1f]/g, '').slice(0, max)
  const files = (Array.isArray(o.files) ? o.files : []).slice(0, 40).map(f => f as Record<string, unknown>).filter(f => typeof f?.path === 'string').map(f => ({ path: clean(f.path, 200), added: n(f.added), removed: n(f.removed) }))
  const c = a.live && o.code && typeof o.code === 'object' ? (o.code as Record<string, unknown>) : null
  const code = c && typeof c.path === 'string' && Array.isArray(c.lines) ? { path: clean(c.path, 200), from: n(c.from), lines: noSecrets(c.lines.slice(0, 40).map(l => clean(l, 160)).join('\n')).split('\n') } : null
  await store.putRow({ id: liveId(t.task_id), project_id: team, kind: 'live', data: { job: t.task_id, step, agent: a.id, doing: o.doing === 'testing' || o.doing === 'waiting' ? o.doing : 'building', files, code } })
}
export const liveEnd = async (store: Store, task: string) => { try { await store.dropRow(liveId(task)) } catch { /* before migration 014 there is nothing to remove */ } }

// ---- repeating jobs ----
export interface Repeat { owner: string; project: string; title: string; days: number[]; time: string; tz: string; next: string; on: boolean; last: string | null; skipped: string | null; job: Record<string, any> }
/** The next moment the clock in `tz` shows `time` on one of `days` (0 = Sunday). Asks the time zone itself, so summer time is right. */
export function nextTime(days: number[], time: string, tz: string, after = Date.now()): string {
  const [h, m] = time.split(':').map(Number), f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
  const parts = (t: number) => Object.fromEntries(f.formatToParts(t).map(p => [p.type, Number(p.value)])) as Record<'year' | 'month' | 'day' | 'hour' | 'minute', number>
  const asUtc = (t: number) => { const p = parts(t); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) }, now = parts(after)
  for (let i = 0; i < 9; i++) {
    const want = Date.UTC(now.year, now.month - 1, now.day + i, h, m); if (!days.includes(new Date(want).getUTCDay())) continue
    let t = want - (asUtc(want) - want); t -= asUtc(t) - want // the second pass settles the hour when the clocks change
    if (t > after) return new Date(t).toISOString()
  }
  throw new HttpError(400, 'bad_days', 'Pick at least one day.')
}
export const repeatIn = (b: Record<string, unknown>) => {
  const days = [...new Set((Array.isArray(b.days) ? b.days : []).map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort(), time = one(b.time, 5), tz = one(b.tz, 60) || 'UTC'
  if (!days.length) throw new HttpError(400, 'bad_days', 'Pick at least one day.')
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new HttpError(400, 'bad_time', 'Write the time like 22:00.')
  try { new Intl.DateTimeFormat('en', { timeZone: tz }) } catch { throw new HttpError(400, 'bad_zone', 'That time zone is not known.') }
  return { days, time, tz, next: nextTime(days, time, tz) }
}
