// One base URL for every call. Unset = same site's /api (the Vercel functions in web/api).
export const API_BASE = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/+$/, '') || '/api'

import { getSession, setSession } from './auth'
import { setStorageDown } from './storage'

export type Conflict = { task: string; with: string; owner: string }
export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; down: boolean; code: string; message: string; conflicts?: Conflict[] }

/**
 * down=true means the backend could not be reached or did not answer JSON (network, a 404 or error page):
 * screens then say so plainly and offer a retry. down=false is a real answer from the server, with a code and a message (a refused rule, "email is not set up", even a 5xx that carries one),
 * and must be shown to the person.
 */
export async function api<T>(path: string, init?: { method?: string; body?: unknown }, timeoutMs = 15000): Promise<ApiResult<T>> {
  try {
    const r = await fetch(API_BASE + path, {
      method: init?.method ?? 'GET',
      headers: { ...(init?.body ? { 'content-type': 'application/json' } : {}), ...(getSession() ? { authorization: 'Bearer ' + getSession()!.token } : {}) },
      body: init?.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    })
    let j: any
    try { j = await r.json() } catch { return { ok: false, down: true, code: 'down', message: 'The backend did not answer.' } }
    if (r.ok && j?.ok) return { ok: true, data: j as T }
    if (r.status === 503 && j?.code === 'storage_unavailable') setStorageDown(true)
    if (r.status === 401 && j?.code === 'sign_in') setSession(null) // expired or forged: the person signs in again
    // Only a missing or non-JSON answer counts as "down". A JSON answer with a code is the server speaking, whatever the status: show its own message.
    if (!j || typeof j.code !== 'string') return { ok: false, down: true, code: 'down', message: 'The backend is not available.' }
    return { ok: false, down: false, code: j.code, message: j.message, conflicts: j.conflicts }
  } catch {
    return { ok: false, down: true, code: 'down', message: 'The backend is not reachable.' }
  }
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

export type LedgerRowDto = { seq: number; ts: string; who: string; what: string; allowedBy: string; model: string; kind: 'agents' | 'manual' | 'handovers' | 'approval' | 'blocked' | 'billing'; proof: string; hash: string; prevHash: string }
export type LedgerDto = { rows: LedgerRowDto[]; total: number; blocked: number; chain: { ok: boolean; brokenAt: number | null }; storage: 'supabase' | 'memory' }
export type Evidence = { check: string; ok: boolean | null; detail: string }
export type Untrusted = { kind: 'untrusted'; label: string; source: string; text: string }
export type TaskDto = { id: string; owner: string; title: string; branch: string; estCents: number; handedOffTo: string | null; status: string; checks: string | null; headSha: string | null; prRef: string | null; branchChanged: boolean; doneWhen?: string | null; readyState?: 'ready' | 'blocked' | 'failed' | null; evidence?: Evidence[] | null; agentNote?: Untrusted | null }
