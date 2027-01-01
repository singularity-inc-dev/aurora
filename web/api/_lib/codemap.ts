import { HttpError } from './http.js'
import type { Principal } from './auth.js'
import { appConfigured, asInstallation, installationToken } from './githubapp.js'
import { MODELS } from './models.js'
import { partsOf } from './parts.js'
import { FIRST, projIn, projectAbout, projectsFrom, viewId, type Proj } from './space.js'
import type { Store } from './store.js'
import type { AgentRow, CodeMap, Member } from './types.js'

/**
 * The project map. Files and history come from git itself: the helper reads them in the project's folder, or GitHub is asked when it is connected.
 * Which agent and model did it comes from Aurora's own jobs and from the names agents leave in a commit. Nothing is guessed: what git does not say is shown as not known.
 */
const MAX = { files: 6000, commits: 1500, each: 6 }
const keyOf = (team: string, repo: string | null) => `${team}:${repo ?? FIRST}`
const clean = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/[\0-\x1f\x7f]/g, ' ').replace(/\b(sk|pk|ghp|gho|xox[abp])[-_][-_A-Za-z0-9]{12,}|\b(AIza|eyJ|AKIA)[-_A-Za-z0-9.]{12,}/g, '[key removed]').trim().slice(0, n) : '')
const int = (v: unknown, max = 1e9) => Math.max(0, Math.min(max, Math.round(Number(v)) || 0))
const day = (v: unknown) => { const t = Date.parse(String(v ?? '')); return Number.isFinite(t) ? new Date(Math.min(t, Date.now())).toISOString() : null }
/** commit: [short id, who, when, title, agent, model]; file: [path, bytes, [commit, added, removed, commit, added, removed, ...]] newest first */
type Commit = [string, string, string, string, string | null, string | null]
type File = [string, number, number[]]
export interface MapData { base: string; head: string; total: number; files: File[]; commits: Commit[] }

/** Agents sign their commits in different ways. Only a name that is really there counts. */
export function toolIn(words: string): string | null {
  const own = /^aurora-agent:\s*(.{2,40})$/im.exec(words)?.[1]?.trim(); if (own) return own
  const by = words.split('\n').filter(l => /^(co-authored-by|generated-by|assisted-by)\s*:/i.test(l)).join('\n')
  for (const [re, name] of [[/claude/i, 'Claude Code'], [/codex|openai/i, 'Codex'], [/cursor/i, 'Cursor'], [/grok/i, 'Grok Build'], [/copilot/i, 'GitHub Copilot'], [/gemini/i, 'Gemini CLI'], [/devin/i, 'Devin'], [/aider/i, 'Aider']] as const) if (re.test(by)) return name
  return null
}

/** The helper brings what it read from git. Kept once for each project; a newer one replaces it. */
export async function saveMap(store: Store, me: Principal, raw: Record<string, unknown>) {
  const a = me.agentId ? await store.agent(me.agentId) : null; if (!a || a.project_id !== me.projectId) throw new HttpError(403, 'not_an_agent', 'Only a connected helper can bring the map.')
  const commits = (Array.isArray(raw.commits) ? raw.commits : []).slice(0, MAX.commits).map((c): Commit | null => { if (!Array.isArray(c)) return null; const sha = String(c[0] ?? '').toLowerCase(), at = day(c[2]); return /^[0-9a-f]{12}$/.test(sha) && at ? [sha, clean(c[1], 60) || 'Someone', at, clean(c[3], 140), clean(c[4], 40) || null, clean(c[5], 40) || null] : null })
  const files = (Array.isArray(raw.files) ? raw.files : []).slice(0, MAX.files).flatMap((f): File[] => {
    if (!Array.isArray(f) || typeof f[0] !== 'string' || !f[0] || f[0].length > 300 || /[\0-\x1f]/.test(f[0]) || f[0].split('/').some(x => !x || x === '..' || x === '.')) return []
    const h = Array.isArray(f[2]) ? f[2].slice(0, MAX.each * 3) : [], out: number[] = []; for (let i = 0; i + 2 < h.length; i += 3) if (commits[int(h[i])]) out.push(int(h[i]), int(h[i + 1], 99_999), int(h[i + 2], 99_999))
    return [[f[0], int(f[1]), out]]
  })
  if (!files.length) throw new HttpError(400, 'empty_map', 'There are no files in that map.')
  const data: MapData = { base: clean(raw.base, 120), head: clean(raw.head, 40), total: Math.max(files.length, int(raw.total)), files, commits: commits.map(c => c ?? ['', '', new Date(0).toISOString(), '', null, null]) }
  const last = files.flatMap(f => (f[2].length ? [data.commits[f[2][0]]] : [])).sort((x, y) => (x[2] < y[2] ? 1 : -1))[0], repo = a.repo_id ?? null
  await store.putMap({ id: keyOf(me.projectId, repo), project_id: me.projectId, repo_id: repo, sum: { files: data.total, parts: partsOf(files.map(f => f[0])).map(p => [p.name, p.files.length]), last: last ? [last[1], last[2]] : null }, data: data as unknown as Record<string, unknown>, updated_at: new Date().toISOString() })
  // A project without a description borrows the one it has in its own package.json or README.
  const about = clean(raw.about, 200); if (about.length > 8) await projectAbout(store, me.projectId, repo, about)
}

/** The names in the map, for Hardy when he plans a job and GitHub itself is not connected. Folders nobody edits by hand are left out. */
export async function fileNames(store: Store, team: string, repo: string | null): Promise<string[]> {
  try { return (((await store.map(keyOf(team, repo)))?.data as unknown as MapData | undefined)?.files ?? []).map(f => f[0]).filter(p => !/(^|\/)(node_modules|dist|build|vendor)\//.test(p)).slice(0, 700) } catch { return [] }
}

const nameOf = (id: string | null | undefined) => (id ? MODELS.find(m => m.id === id)?.name ?? id : null)
/** Git keeps a name, not an account. "Tom Smith" is the member Tom when only one member fits. */
const personIn = (members: Member[]) => (name: string): string | null => { const n = name.toLowerCase(), hit = members.filter(m => { const x = m.name.toLowerCase(); return n === x || n.split(/[\s._-]+/)[0] === x }); return hit.length === 1 ? hit[0].name.toLowerCase() : null }
export interface MapEvent { id: string; sha: string; who: string; person: string | null; agent: string | null; model: string | null; at: string; what: string; job: string | null; merged: boolean }
const TOOL = { claude: 'Claude Code', codex: 'Codex' } as const

/** What Aurora itself knows: every finished step names its files, its agent, its model and its commit. */
function stepsOf(tasks: Awaited<ReturnType<Store['tasks']>>, agents: AgentRow[], members: Member[], p: Proj) {
  const out: Array<MapEvent & { files: Array<{ path: string; added: number; removed: number }> }> = []
  for (const t of tasks) if (t.card && viewId(t) === p.id && t.outcome !== 'rejected') for (const s of t.card.steps) if (s.state === 'done' && s.sha && s.done_at) {
    const a = agents.find(x => x.id === s.agent), m = a && members.find(x => x.id === a.member_id), who = m?.name ?? t.owner[0].toUpperCase() + t.owner.slice(1)
    out.push({ id: 's' + s.id, sha: s.sha.slice(0, 12), who, person: m?.name.toLowerCase() ?? t.owner, agent: a ? TOOL[a.tool] : 'An agent', model: s.model ? `${nameOf(s.model)}${s.effort ? `, ${s.effort} effort` : ''}` : null, at: s.done_at, what: s.title, job: t.task_id, merged: t.outcome === 'accepted', files: s.files })
  }
  return out
}

/** The whole map of one project: files, and for each the last few changes, newest first. */
export async function mapOf(store: Store, me: Principal, id: unknown) {
  const p = await projIn(store, me.projectId, id), repo = p.id === FIRST ? null : p.id
  const [row, tasks, agents, members] = await Promise.all([store.map(keyOf(me.projectId, repo)), store.tasks(me.projectId), store.agents(me.projectId), store.members(me.projectId)]), steps = stepsOf(tasks, agents, members, p), person = personIn(members)
  const events: MapEvent[] = [], files = new Map<string, { size: number; h: number[] }>(); let from: 'git' | 'github' | 'jobs' = 'jobs', base = p.base, at: string | null = null, total = 0, head: string | null = null
  if (row) {
    const d = row.data as unknown as MapData, known = new Map(steps.map(s => [s.sha, s])); from = 'git'; base = d.base; at = row.updated_at; total = d.total; head = d.head
    for (const c of d.commits) { const s = known.get(c[0]); events.push(s ? { ...strip(s), what: s.what, merged: true } : { id: 'c' + c[0], sha: c[0], who: c[1], person: person(c[1]), agent: c[4], model: c[5], at: c[2], what: c[3], job: null, merged: true }) }
    for (const f of d.files) files.set(f[0], { size: f[1], h: [...f[2]] })
  } else if (p.repo && p.installation && appConfigured()) try {
    const token = await installationToken(p.installation, p.repo.split('/')[1]), gh = <T>(path: string) => asInstallation<T>(token, `/repos/${p.repo}${path}`), main = p.base ?? (await gh<{ default_branch?: string }>('')).body?.default_branch ?? 'HEAD'
    const r = await gh<{ tree?: Array<{ path?: string; type?: string; size?: number }> }>(`/git/trees/${encodeURIComponent(main)}?recursive=1`), all = (r.body?.tree ?? []).filter(x => x.type === 'blob' && x.path)
    if (all.length) { from = 'github'; base = main; at = new Date().toISOString(); total = all.length; for (const x of all.slice(0, MAX.files)) files.set(x.path!, { size: x.size ?? 0, h: [] }) }
  } catch { /* then only what Aurora's jobs touched */ }
  // Work that is not in the main branch yet, or that git no longer shows under its own commit (a squash), still belongs to its file.
  const have = new Set(events.map(e => e.sha))
  for (const s of steps) {
    if (have.has(s.sha)) continue
    const i = events.push(strip(s)) - 1
    for (const f of s.files) { const x = files.get(f.path) ?? (files.size < MAX.files ? { size: 0, h: [] } : null); if (!x) continue; files.set(f.path, x); let k = 0; while (k < x.h.length && events[x.h[k]].at > s.at) k += 3; x.h.splice(k, 0, i, f.added, f.removed) }
  }
  return { project: p.id, from, base, head, at, total: Math.max(total, files.size), files: [...files].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([path, f]): File => [path, f.size, f.h.slice(0, MAX.each * 3)]), events }
}
const strip = ({ files: _, ...e }: MapEvent & { files: unknown }): MapEvent => e

/** The last changes of one file, asked of GitHub. Only needed while no helper has brought the history. */
export async function touchedOf(store: Store, me: Principal, id: unknown, path: unknown): Promise<{ events: Array<MapEvent & { added: null; removed: null }> }> {
  const p = await projIn(store, me.projectId, id), file = typeof path === 'string' ? path.slice(0, 300) : ''; if (!file) throw new HttpError(400, 'bad_request', 'Name a file.')
  if (!p.repo || !p.installation || !appConfigured()) return { events: [] }
  const token = await installationToken(p.installation, p.repo.split('/')[1]), person = personIn(await store.members(me.projectId))
  const r = await asInstallation<Array<{ sha: string; commit?: { message?: string; author?: { name?: string; date?: string } } }>>(token, `/repos/${p.repo}/commits?per_page=8&path=${encodeURIComponent(file)}${p.base ? `&sha=${encodeURIComponent(p.base)}` : ''}`)
  if (r.status !== 200 || !Array.isArray(r.body)) return { events: [] }
  return { events: r.body.map(c => { const msg = c.commit?.message ?? '', who = clean(c.commit?.author?.name, 60) || 'Someone'; return { id: 'g' + c.sha, sha: c.sha.slice(0, 12), who, person: person(who), agent: toolIn(msg), model: clean(/^aurora-model:\s*(.+)$/im.exec(msg)?.[1], 40) || null, at: day(c.commit?.author?.date) ?? new Date(0).toISOString(), what: clean(msg.split('\n')[0], 140), job: null, merged: true, added: null, removed: null } }) }
}

/** Every project this person can open, in every team, with what its small picture needs. */
export async function everyProject(store: Store, me: Principal) {
  const mine = (await store.memberById(me.memberId))!, spaces = [mine, ...(mine.email && mine.email_verified_at ? (await store.membersByEmail(mine.email)).filter(m => m.email_verified_at && m.project_id !== me.projectId) : [])]
  return { spaces: await Promise.all(spaces.map(async m => {
    const [team, rows, maps] = await Promise.all([store.project(m.project_id), store.rows(m.project_id, ['project']), store.mapSums(m.project_id)])
    return { id: m.project_id, name: team?.solo ? 'Just you' : team?.name ?? 'A team', here: m.project_id === me.projectId, projects: projectsFrom(team, rows).map(p => { const x = maps.find(q => (q.repo_id ?? FIRST) === p.id); return { id: p.id, name: p.name, about: p.about, colour: p.colour, repo: p.repo, sum: x ? (x.sum as { files: number; parts: Array<[string, number]>; last: [string, string] | null }) : null, at: x?.updated_at ?? null } }) }
  })) }
}
export type CodeMapView = Awaited<ReturnType<typeof mapOf>>
export type EveryProject = Awaited<ReturnType<typeof everyProject>>
export type { CodeMap }
