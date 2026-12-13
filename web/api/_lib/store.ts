import { HttpError } from './http.js'
import type { HandoverNote, LedgerRow, OwnerCap, Task } from './types.js'
import { SEED_CAPS, SEED_TASKS } from './seed.js'

export class ConflictError extends Error {}
/** guard: column -> required current value (null means "is null"). Used for compare-and-set updates. */
export type Guard = Record<string, string | null>

export interface Store {
  tasks(): Promise<Task[]>
  task(id: string): Promise<Task | null>
  patchTask(id: string, patch: Partial<Task>, guard: Guard): Promise<Task | null>
  cap(owner: string): Promise<OwnerCap | null>
  addSpent(owner: string, cents: number): Promise<void>
  insertNote(n: HandoverNote): Promise<void>
  lastLedger(): Promise<LedgerRow | null>
  insertLedger(r: LedgerRow): Promise<void>
  allLedger(): Promise<LedgerRow[]>
}

/** No SUPABASE_URL: in-memory demo data (lost on a cold start). */
class MemoryStore implements Store {
  t: Task[] = SEED_TASKS(); c: OwnerCap[] = SEED_CAPS.map(x => ({ ...x })); n: HandoverNote[] = []; l: LedgerRow[] = []
  async tasks() { return this.t.map(x => ({ ...x })) }
  async task(id: string) { const x = this.t.find(y => y.task_id === id); return x ? { ...x } : null }
  async patchTask(id: string, patch: Partial<Task>, guard: Guard) {
    const x = this.t.find(y => y.task_id === id)
    if (!x) return null
    for (const [k, v] of Object.entries(guard)) if (((x as unknown as Record<string, unknown>)[k] ?? null) !== v) return null
    Object.assign(x, patch)
    return { ...x }
  }
  async cap(owner: string) { const x = this.c.find(y => y.owner === owner); return x ? { ...x } : null }
  async addSpent(owner: string, cents: number) { const x = this.c.find(y => y.owner === owner); if (x) x.spent_cents += cents }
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
  tasks() { return this.rest<Task[]>('task_events?select=*&order=proposed_at.asc.nullslast&limit=500') }
  async task(id: string) { return (await this.rest<Task[]>(`task_events?task_id=eq.${encodeURIComponent(id)}&select=*`))[0] ?? null }
  async patchTask(id: string, patch: Partial<Task>, guard: Guard) {
    const g = Object.entries(guard).map(([k, v]) => (v === null ? `${k}=is.null` : `${k}=eq.${encodeURIComponent(v)}`)).join('&')
    const rows = await this.rest<Task[]>(`task_events?task_id=eq.${encodeURIComponent(id)}${g ? '&' + g : ''}`, { method: 'PATCH', body: JSON.stringify(patch) })
    return rows[0] ?? null
  }
  async cap(owner: string) { return (await this.rest<OwnerCap[]>(`owner_caps?owner=eq.${encodeURIComponent(owner)}&select=*`))[0] ?? null }
  async addSpent(owner: string, cents: number) {
    const c = await this.cap(owner); if (!c) return
    await this.rest(`owner_caps?owner=eq.${encodeURIComponent(owner)}&spent_cents=eq.${c.spent_cents}`, { method: 'PATCH', body: JSON.stringify({ spent_cents: c.spent_cents + cents }) })
  }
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
