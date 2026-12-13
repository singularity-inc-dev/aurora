import type { LedgerKind, LedgerRow } from './types.js'
import type { Store } from './store.js'
import { ConflictError } from './store.js'
import { DEMO } from './types.js'
import { GENESIS, hashRow, nextRow, proofOf, verifyChain } from './core/index.js'

// Hash chain code lives in packages/hardy-core (pure). Re-exported so callers do not change.
export { GENESIS, hashRow, proofOf, verifyChain }

export async function appendLedger(store: Store, e: { who: string; what: string; allowed_by: string; model: string; kind: LedgerKind; ts?: string; project_id?: string }): Promise<LedgerRow> {
  for (let i = 0; i < 6; i++) {
    const row: LedgerRow = { ...nextRow(await store.lastLedger(), { ts: e.ts ?? new Date().toISOString(), who: e.who, what: e.what, allowed_by: e.allowed_by, model: e.model, kind: e.kind }), project_id: e.project_id ?? DEMO }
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
const seeded = new WeakSet<Store>()
export async function ensureSeed(store: Store) {
  if (seeded.has(store)) return
  // Seed when the demo project has no rows yet (a real team may have written the first row).
  if ((await store.allLedger()).some(r => (r.project_id ?? DEMO) === DEMO)) { seeded.add(store); return }
  seeded.add(store)
  for (const [m, who, what, by, model, kind] of SEED) await appendLedger(store, { ts: ago(m), who, what, allowed_by: by, model, kind })
}
