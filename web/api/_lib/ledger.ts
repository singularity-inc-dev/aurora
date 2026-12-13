import { createHash } from 'node:crypto'
import type { LedgerKind, LedgerRow } from './types.js'
import type { Store } from './store.js'
import { ConflictError } from './store.js'

export const GENESIS = '0'.repeat(64)
type Core = Pick<LedgerRow, 'seq' | 'ts' | 'who' | 'what' | 'allowed_by' | 'model' | 'kind'>

/** Each row's hash covers its own fields and the previous row's hash. Edit any row and every later link breaks. */
export function hashRow(r: Core, prev: string): string {
  return createHash('sha256').update([r.seq, r.ts, r.who, r.what, r.allowed_by, r.model, r.kind, prev].join('\u001f')).digest('hex')
}
export const proofOf = (hash: string) => `${hash.slice(0, 4)}…${hash.slice(-2)}`

/** rows ascending by seq, from the first row. */
export function verifyChain(rows: LedgerRow[]): { ok: boolean; brokenAt: number | null } {
  let prev = GENESIS
  for (const r of rows) {
    if (r.prev_hash !== prev || r.hash !== hashRow(r, r.prev_hash)) return { ok: false, brokenAt: r.seq }
    prev = r.hash
  }
  return { ok: true, brokenAt: null }
}

export async function appendLedger(store: Store, e: { who: string; what: string; allowed_by: string; model: string; kind: LedgerKind; ts?: string }): Promise<LedgerRow> {
  for (let i = 0; i < 6; i++) {
    const last = await store.lastLedger()
    const core: Core = { seq: (last?.seq ?? 0) + 1, ts: e.ts ?? new Date().toISOString(), who: e.who, what: e.what, allowed_by: e.allowed_by, model: e.model, kind: e.kind }
    const prev = last?.hash ?? GENESIS
    const row: LedgerRow = { ...core, prev_hash: prev, hash: hashRow(core, prev) }
    try { await store.insertLedger(row); return row } catch (err) { if (!(err instanceof ConflictError)) throw err }
  }
  throw new Error('ledger busy')
}

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
const SEED: Array<[number, string, string, string, string, LedgerKind]> = [
  [262, 'Asha', "Handed webhook tests to Tom's agent", 'Asha', 'none', 'handovers'],
  [199, 'Hardy', 'Blocked a merge to main', 'Team rule', 'none', 'blocked'],
  [191, 'Tom', 'Fixed currency rounding by hand', 'Tom', 'none', 'manual'],
  [152, "Asha's agent", 'Committed the ledger migration', 'Asha', 'cursor', 'agents'],
  [150, 'Hardy', 'Refused an agent spend over the credit cap', 'Team rule', 'none', 'blocked'],
  [128, 'Hardy', 'Sequenced two overlapping tasks', 'Team rule', 'none', 'agents'],
  [126, 'Hardy', 'Started the refund API agent', 'Tom', 'claude', 'agents'],
]
/** Demo rows go through the same append path, so their chain is real. */
export async function ensureSeed(store: Store) {
  if (await store.lastLedger()) return
  for (const [m, who, what, by, model, kind] of SEED) await appendLedger(store, { ts: ago(m), who, what, allowed_by: by, model, kind })
}
