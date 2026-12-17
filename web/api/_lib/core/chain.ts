// GENERATED COPY of packages/hardy-core/src. Do not edit here; edit the package and run `pnpm sync-core`.
import { sha256 } from './sha256.js'

export type LedgerKind = 'agents' | 'manual' | 'handovers' | 'approval' | 'blocked' | 'billing'
export interface LedgerRow { seq: number; ts: string; who: string; what: string; allowed_by: string; model: string; kind: LedgerKind; prev_hash: string; hash: string }
export const GENESIS = '0'.repeat(64)
type Core = Pick<LedgerRow, 'seq' | 'ts' | 'who' | 'what' | 'allowed_by' | 'model' | 'kind'>

/** Each row's hash covers its own fields and the previous row's hash. Edit any row and every later link breaks. */
export function hashRow(r: Core, prev: string): string {
  return sha256([r.seq, r.ts, r.who, r.what, r.allowed_by, r.model, r.kind, prev].join('\u001f'))
}
export const proofOf = (hash: string) => `${hash.slice(0, 4)}…${hash.slice(-2)}`

/** rows ascending by seq, starting at the first row. */
export function verifyChain(rows: LedgerRow[]): { ok: boolean; brokenAt: number | null } {
  let prev = GENESIS
  for (const r of rows) {
    if (r.prev_hash !== prev || r.hash !== hashRow(r, r.prev_hash)) return { ok: false, brokenAt: r.seq }
    prev = r.hash
  }
  return { ok: true, brokenAt: null }
}
/** Next row for the chain: callers store it, and retry on a seq conflict. */
export function nextRow(last: LedgerRow | null, e: Omit<Core, 'seq'>): LedgerRow {
  return nextRowIn(last?.seq ?? 0, last?.hash ?? null, e)
}
/**
 * Next row when every team has its own chain but seq stays one counter for the whole table.
 * `lastSeq` is the newest seq of ANY team (read first), `prevHash` is the newest hash of THIS team's chain (read second), null for a team's first row.
 * Two writers that pick the same seq collide on the primary key, and the loser re-reads.
 */
export function nextRowIn(lastSeq: number, prevHash: string | null, e: Omit<Core, 'seq'>): LedgerRow {
  const core: Core = { seq: lastSeq + 1, ...e }
  const prev = prevHash ?? GENESIS
  return { ...core, prev_hash: prev, hash: hashRow(core, prev) }
}

/** What is left of a ledger row an admin erased (migration 008): its place in the chain and nothing else. No names, no text. */
export interface ErasedLink { seq: number; prev_hash: string; hash: string; project_id: string }

/**
 * Verifies a ledger kept as one chain per team. Rows ascending by seq.
 * Rows written before per-team chains were one chain for everyone: while each row still links to the row just before it
 * (any team), it is checked that way. From the first row that links to its own team's previous row instead, every row is
 * checked against its team's chain. Every row's own hash is always checked. A broken row does not hide later ones: the
 * damage is reported per team, so one team's problem never marks another team's rows.
 * `erased` are links left behind by rows that were deleted on purpose (a whole team's rows). They sit in the sequence where the
 * rows were, so the links of the rows around them still check out; their own contents are gone, so only their links are checked.
 */
export function verifyLedger<R extends LedgerRow & { project_id?: string | null }>(rows: R[], defaultTeam = '', erased: ErasedLink[] = []): { ok: boolean; brokenAt: number | null; brokenTeams: string[]; firstBrokenByTeam: Record<string, number> } {
  let prevAny = GENESIS, legacy = true, brokenAt: number | null = null
  const lastBy = new Map<string, string>(), first: Record<string, number> = {}
  const gone = new Set(erased.map(e => e.seq))
  const all: Array<{ r: LedgerRow & { project_id?: string | null }; erased: boolean }> = [
    ...rows.filter(r => !gone.has(r.seq)).map(r => ({ r, erased: false })),
    ...erased.map(e => ({ r: { ...e, ts: '', who: '', what: '', allowed_by: '', model: '', kind: 'manual' as const }, erased: true })),
  ].sort((a, b) => a.r.seq - b.r.seq)
  for (const { r, erased: wasErased } of all) {
    const team = r.project_id ?? defaultTeam
    let good = wasErased || r.hash === hashRow(r, r.prev_hash)
    if (good && legacy && r.prev_hash !== prevAny) legacy = false
    if (good && !legacy && r.prev_hash !== (lastBy.get(team) ?? GENESIS)) good = false
    if (!good && !wasErased) { first[team] ??= r.seq; if (brokenAt === null) brokenAt = r.seq }
    prevAny = r.hash; lastBy.set(team, r.hash)
  }
  return { ok: brokenAt === null, brokenAt, brokenTeams: Object.keys(first), firstBrokenByTeam: first }
}
