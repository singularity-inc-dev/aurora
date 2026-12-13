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
  const core: Core = { seq: (last?.seq ?? 0) + 1, ...e }
  const prev = last?.hash ?? GENESIS
  return { ...core, prev_hash: prev, hash: hashRow(core, prev) }
}
