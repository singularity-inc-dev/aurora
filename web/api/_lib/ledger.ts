import type { LedgerKind, LedgerRow } from './types.js'
import type { Store } from './store.js'
import { ConflictError } from './store.js'
import { GENESIS, hashRow, nextRowIn, proofOf, verifyLedger, type ErasedLink } from './core/index.js'

// Hash chain code lives in packages/hardy-core (pure). Every team has its own chain (a team's first row links to the genesis);
// seq stays one counter for the whole table. Rows written before this (one chain for everyone) still verify: see verifyLedger.
export { GENESIS, hashRow, proofOf, verifyLedger }
/** Whole-table check, same answer shape as before: { ok, brokenAt }. */
export const verifyChain = (rows: LedgerRow[], erased: ErasedLink[] = []): { ok: boolean; brokenAt: number | null } => { const v = verifyLedger(rows, '', erased); return { ok: v.ok, brokenAt: v.brokenAt } }
/** One team's view of the check: a break in another team's rows is not shown to this team. */
export const verifyChainFor = (rows: LedgerRow[], team: string, erased: ErasedLink[] = []): { ok: boolean; brokenAt: number | null } => {
  const v = verifyLedger(rows, '', erased)
  if (v.ok || !v.brokenTeams.includes(team)) return { ok: true, brokenAt: null }
  return { ok: false, brokenAt: v.firstBrokenByTeam[team] ?? v.brokenAt }
}

export async function appendLedger(store: Store, e: { who: string; what: string; allowed_by: string; model: string; kind: LedgerKind; ts?: string; project_id: string }): Promise<LedgerRow> {
  const team = e.project_id
  if (!team) throw new Error('A ledger row needs a team')
  for (let i = 0; i < 12; i++) {
    if (i) await new Promise(r => setTimeout(r, Math.random() * 4 * i)) // a short random pause, so writers that collided do not collide again
    // Order matters: the table-wide seq is read FIRST, the team's last hash SECOND. A row another writer slips in between takes the seq we
    // would use, so our insert collides on the primary key and we re-read; it can never fork the team's chain.
    const anyLast = await store.lastLedger(), erasedMax = await store.erasedMaxSeq(), teamLast = await store.lastLedger(team)
    const row: LedgerRow = { ...nextRowIn(Math.max(anyLast?.seq ?? 0, erasedMax), teamLast?.hash ?? null, { ts: e.ts ?? new Date().toISOString(), who: e.who, what: e.what, allowed_by: e.allowed_by, model: e.model, kind: e.kind }), project_id: team }
    try { await store.insertLedger(row); return row } catch (err) { if (!(err instanceof ConflictError)) throw err }
  }
  throw new Error('ledger busy')
}
