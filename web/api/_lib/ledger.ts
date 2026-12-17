import type { LedgerKind, LedgerRow } from './types.js'
import type { Store } from './store.js'
import { ConflictError } from './store.js'
import { DEMO, projectOf } from './types.js'
import { GENESIS, hashRow, nextRowIn, proofOf, verifyLedger } from './core/index.js'

// Hash chain code lives in packages/hardy-core (pure). Every team has its own chain (a team's first row links to the genesis);
// seq stays one counter for the whole table. Rows written before this (one chain for everyone) still verify: see verifyLedger.
export { GENESIS, hashRow, proofOf, verifyLedger }
/** Whole-table check, same answer shape as before: { ok, brokenAt }. */
export const verifyChain = (rows: LedgerRow[]): { ok: boolean; brokenAt: number | null } => { const v = verifyLedger(rows); return { ok: v.ok, brokenAt: v.brokenAt } }
/** One team's view of the check: a break in another team's rows is not shown to this team. */
export const verifyChainFor = (rows: LedgerRow[], team: string): { ok: boolean; brokenAt: number | null } => {
  const v = verifyLedger(rows)
  if (v.ok || !v.brokenTeams.includes(team)) return { ok: true, brokenAt: null }
  return { ok: false, brokenAt: v.firstBrokenByTeam[team] ?? v.brokenAt }
}

export async function appendLedger(store: Store, e: { who: string; what: string; allowed_by: string; model: string; kind: LedgerKind; ts?: string; project_id?: string }): Promise<LedgerRow> {
  const team = e.project_id ?? DEMO
  for (let i = 0; i < 12; i++) {
    if (i) await new Promise(r => setTimeout(r, Math.random() * 4 * i)) // a short random pause, so writers that collided do not collide again
    // Order matters: the table-wide seq is read FIRST, the team's last hash SECOND. A row another writer slips in between takes the seq we
    // would use, so our insert collides on the primary key and we re-read; it can never fork the team's chain.
    const anyLast = await store.lastLedger(), teamLast = await store.lastLedger(team)
    const row: LedgerRow = { ...nextRowIn(anyLast?.seq ?? 0, teamLast?.hash ?? null, { ts: e.ts ?? new Date().toISOString(), who: e.who, what: e.what, allowed_by: e.allowed_by, model: e.model, kind: e.kind }), project_id: team }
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
