import { HttpError } from './http.js'
import { DEMO, projectOf, type Commit, type HandoverNote, type LedgerRow, type Member, type OwnerCap, type Project, type Run, type Task } from './types.js'
import { reserveStep } from './core/index.js'
import { SEED_CAPS, SEED_TASKS } from './seed.js'

export class ConflictError extends Error {}
/** guard: column -> required current value (null means "is null"). Used for compare-and-set updates. */
export type Guard = Record<string, string | number | null>
export type RunGuard = { state: Run['state'] } & Partial<Record<keyof Run, string | number | boolean | null>>

export interface Store {
  /** One project's tasks. A project never sees another's. */
  tasks(project: string): Promise<Task[]>
  task(id: string): Promise<Task | null>
  insertTask(t: Task): Promise<void>
  patchTask(id: string, patch: Partial<Task>, guard: Guard): Promise<Task | null>
  cap(project: string, owner: string): Promise<OwnerCap | null>
  insertCap(c: OwnerCap): Promise<void>
  /** Atomic: reserves `cents` only if spent + cents stays within the cap. One compare-and-swap, never check-then-write. */
  reserveSpend(project: string, owner: string, cents: number): Promise<boolean>
  releaseSpend(project: string, owner: string, cents: number): Promise<void>
  /** Accounts. createProject returns null if the name is taken (case-insensitive). */
  createProject(name: string): Promise<Project | null>
  projectByName(name: string): Promise<Project | null>
  members(project: string): Promise<Member[]>
  member(project: string, name: string): Promise<Member | null>
  insertMember(m: Member): Promise<boolean>
  patchMember(id: string, patch: Partial<Member>, guard: Guard): Promise<Member | null>
  runs(): Promise<Run[]>
  insertRun(r: Run): Promise<void>
  /** Compare-and-swap: UPDATE runs SET ... WHERE task_id = ? AND state = guard.state. Returns null if the state moved. */
  patchRun(taskId: string, patch: Partial<Run>, guard: RunGuard): Promise<Run | null>
  putCommit(c: Commit): Promise<void>
  getCommit(taskId: string): Promise<Commit | null>
  insertNote(n: HandoverNote): Promise<void>
  lastLedger(): Promise<LedgerRow | null>
  insertLedger(r: LedgerRow): Promise<void>
  allLedger(): Promise<LedgerRow[]>
}

/** No SUPABASE_URL: in-memory demo data (lost on a cold start). */
class MemoryStore implements Store {
  r: Run[] = []; cm: Commit[] = []
  t: Task[] = SEED_TASKS(); c: OwnerCap[] = SEED_CAPS.map(x => ({ ...x })); n: HandoverNote[] = []; l: LedgerRow[] = []
  pj: Project[] = []; mb: Member[] = []
  async tasks(project: string) { return this.t.filter(x => projectOf(x) === project).map(x => ({ ...x })) }
  async insertTask(t: Task) { this.t.push({ ...t }) }
  async task(id: string) { const x = this.t.find(y => y.task_id === id); return x ? { ...x } : null }
  async patchTask(id: string, patch: Partial<Task>, guard: Guard) {
    const x = this.t.find(y => y.task_id === id)
    if (!x) return null
    for (const [k, v] of Object.entries(guard)) if (((x as unknown as Record<string, unknown>)[k] ?? null) !== v) return null
    Object.assign(x, patch)
    return { ...x }
  }
  private cf(project: string, owner: string) { return this.c.find(y => projectOf(y) === project && y.owner === owner) }
  async cap(project: string, owner: string) { const x = this.cf(project, owner); return x ? { ...x } : null }
  async insertCap(c: OwnerCap) { this.c.push({ ...c }) }
  async createProject(name: string) { const k = name.toLowerCase(); if (k === DEMO || this.pj.some(p => p.name.toLowerCase() === k)) return null; const p = { id: crypto.randomUUID(), name, created_at: new Date().toISOString() }; this.pj.push(p); return { ...p } }
  async projectByName(name: string) { const p = this.pj.find(x => x.name.toLowerCase() === name.toLowerCase()); return p ? { ...p } : null }
  async members(project: string) { return this.mb.filter(m => m.project_id === project).map(m => ({ ...m })) }
  async member(project: string, name: string) { const m = this.mb.find(x => x.project_id === project && x.name.toLowerCase() === name.toLowerCase()); return m ? { ...m } : null }
  async insertMember(m: Member) { if (this.mb.some(x => x.project_id === m.project_id && x.name.toLowerCase() === m.name.toLowerCase())) return false; this.mb.push({ ...m }); return true }
  async patchMember(id: string, patch: Partial<Member>, guard: Guard) { const x = this.mb.find(y => y.id === id); if (!x) return null; for (const [k, v] of Object.entries(guard)) if (((x as unknown as Record<string, unknown>)[k] ?? null) !== v) return null; Object.assign(x, patch); return { ...x } }
  async reserveSpend(project: string, owner: string, cents: number) { const x = this.cf(project, owner); if (!x) return false; const n = reserveStep(x, cents); if (n === null) return false; x.spent_cents = n; return true }
  async releaseSpend(project: string, owner: string, cents: number) { const x = this.cf(project, owner); if (x) x.spent_cents = Math.max(0, x.spent_cents - cents) }
  async runs() { return this.r.map(x => ({ ...x })) }
  async insertRun(r: Run) { this.r.push({ ...r }) }
  async patchRun(id: string, patch: Partial<Run>, guard: RunGuard) { const x = this.r.find(y => y.task_id === id); if (!x) return null; for (const [k, v] of Object.entries(guard)) if (((x as unknown as Record<string, unknown>)[k] ?? null) !== v) return null; Object.assign(x, patch); return { ...x } }
  async putCommit(c: Commit) { this.cm = this.cm.filter(x => x.task_id !== c.task_id).concat({ ...c }) }
  async getCommit(id: string) { const x = this.cm.find(y => y.task_id === id); return x ? { ...x } : null }
  async insertNote(n: HandoverNote) { this.n.push(n) }
  async lastLedger() { const x = this.l[this.l.length - 1]; return x ? { ...x } : null }
  async insertLedger(r: LedgerRow) { if (this.l.some(x => x.seq === r.seq)) throw new ConflictError(); this.l.push({ ...r }) }
  async allLedger() { return this.l.map(x => ({ ...x })) }
}

/** Supabase over its REST API with the service key. The key stays on the server and is never logged. */
class SupabaseStore implements Store {
  constructor(private url: string, private key: string) {}
  private async rest<T>(path: string, init: RequestInit = {}): Promise<T> {
    const r = await fetch(`${this.url}/rest/v1/${path}`, {
      ...init, signal: AbortSignal.timeout(8000),
      headers: { apikey: this.key, Authorization: `Bearer ${this.key}`, 'content-type': 'application/json', Prefer: 'return=representation', ...(init.headers as Record<string, string>) },
    })
    if (r.status === 409) throw new ConflictError()
    if (!r.ok) throw new HttpError(502, 'storage', `Storage error (${r.status}).`)
    return (r.status === 204 ? [] : await r.json()) as T
  }
  tasks(project: string) { return this.rest<Task[]>(`task_events?project_id=eq.${encodeURIComponent(project)}&select=*&order=proposed_at.asc.nullslast&limit=500`) }
  async insertTask(t: Task) { await this.rest('task_events', { method: 'POST', body: JSON.stringify(t) }) }
  async task(id: string) { return (await this.rest<Task[]>(`task_events?task_id=eq.${encodeURIComponent(id)}&select=*`))[0] ?? null }
  async patchTask(id: string, patch: Partial<Task>, guard: Guard) {
    const g = Object.entries(guard).map(([k, v]) => (v === null ? `${k}=is.null` : `${k}=eq.${encodeURIComponent(String(v))}`)).join('&')
    const rows = await this.rest<Task[]>(`task_events?task_id=eq.${encodeURIComponent(id)}${g ? '&' + g : ''}`, { method: 'PATCH', body: JSON.stringify(patch) })
    return rows[0] ?? null
  }
  private cq(project: string, owner: string) { return `project_id=eq.${encodeURIComponent(project)}&owner=eq.${encodeURIComponent(owner)}` }
  async cap(project: string, owner: string) { return (await this.rest<OwnerCap[]>(`owner_caps?${this.cq(project, owner)}&select=*`))[0] ?? null }
  async insertCap(c: OwnerCap) { await this.rest('owner_caps', { method: 'POST', body: JSON.stringify(c) }) }
  /** UPDATE owner_caps SET spent = new WHERE project = ? AND owner = ? AND spent = old. Retries when another writer got there first. */
  async reserveSpend(project: string, owner: string, cents: number) {
    for (let i = 0; i < 8; i++) {
      const c = await this.cap(project, owner); if (!c) return false
      const next = reserveStep(c, cents); if (next === null) return false
      const rows = await this.rest<OwnerCap[]>(`owner_caps?${this.cq(project, owner)}&spent_cents=eq.${c.spent_cents}`, { method: 'PATCH', body: JSON.stringify({ spent_cents: next }) })
      if (rows.length) return true
    }
    return false
  }
  async releaseSpend(project: string, owner: string, cents: number) {
    for (let i = 0; i < 8; i++) {
      const c = await this.cap(project, owner); if (!c) return
      const rows = await this.rest<OwnerCap[]>(`owner_caps?${this.cq(project, owner)}&spent_cents=eq.${c.spent_cents}`, { method: 'PATCH', body: JSON.stringify({ spent_cents: Math.max(0, c.spent_cents - cents) }) })
      if (rows.length) return
    }
  }
  async createProject(name: string) {
    if (name.toLowerCase() === DEMO) return null
    try { return (await this.rest<Project[]>('projects', { method: 'POST', body: JSON.stringify({ name }) }))[0] ?? null } catch (e) { if (e instanceof ConflictError) return null; throw e }
  }
  async projectByName(name: string) { return (await this.rest<Project[]>(`projects?name_key=eq.${encodeURIComponent(name.toLowerCase())}&select=*`))[0] ?? null }
  members(project: string) { return this.rest<Member[]>(`members?project_id=eq.${encodeURIComponent(project)}&select=*&order=created_at.asc&limit=200`) }
  async member(project: string, name: string) { return (await this.rest<Member[]>(`members?project_id=eq.${encodeURIComponent(project)}&name_key=eq.${encodeURIComponent(name.toLowerCase())}&select=*`))[0] ?? null }
  async insertMember(m: Member) { try { await this.rest('members', { method: 'POST', body: JSON.stringify(m) }); return true } catch (e) { if (e instanceof ConflictError) return false; throw e } }
  async patchMember(id: string, patch: Partial<Member>, guard: Guard) {
    const g = Object.entries(guard).map(([k, v]) => (v === null ? `${k}=is.null` : `${k}=eq.${encodeURIComponent(String(v))}`)).join('&')
    return (await this.rest<Member[]>(`members?id=eq.${encodeURIComponent(id)}${g ? '&' + g : ''}`, { method: 'PATCH', body: JSON.stringify(patch) }))[0] ?? null
  }
  runs() { return this.rest<Run[]>('runs?select=*&limit=500') }
  async insertRun(r: Run) { await this.rest('runs', { method: 'POST', body: JSON.stringify(r) }) }
  async patchRun(id: string, patch: Partial<Run>, guard: RunGuard) {
    const g = Object.entries(guard).map(([k, v]) => (v === null ? `${k}=is.null` : `${k}=eq.${encodeURIComponent(String(v))}`)).join('&')
    const rows = await this.rest<Run[]>(`runs?task_id=eq.${encodeURIComponent(id)}&${g}`, { method: 'PATCH', body: JSON.stringify(patch) })
    return rows[0] ?? null
  }
  async putCommit(c: Commit) { await this.rest('branch_commits?on_conflict=task_id', { method: 'POST', body: JSON.stringify(c), headers: { Prefer: 'return=representation,resolution=merge-duplicates' } }) }
  async getCommit(id: string) { return (await this.rest<Commit[]>(`branch_commits?task_id=eq.${encodeURIComponent(id)}&select=*`))[0] ?? null }
  async insertNote(n: HandoverNote) { await this.rest('handover_notes', { method: 'POST', body: JSON.stringify(n) }) }
  async lastLedger() { return (await this.rest<LedgerRow[]>('ledger?select=*&order=seq.desc&limit=1'))[0] ?? null }
  async insertLedger(r: LedgerRow) { await this.rest('ledger', { method: 'POST', body: JSON.stringify(r) }) }
  allLedger() { return this.rest<LedgerRow[]>('ledger?select=*&order=seq.asc&limit=1000') }
}

let current: Store | null = null
export function getStore(): Store {
  if (!current) {
    const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, ''); const key = process.env.SUPABASE_SERVICE_KEY?.trim()
    current = url && key ? new SupabaseStore(url, key) : new MemoryStore()
  }
  return current
}
export const storeKind = () => (getStore() instanceof SupabaseStore ? 'supabase' : 'memory')
export function resetStoreForTests() { current = null }
