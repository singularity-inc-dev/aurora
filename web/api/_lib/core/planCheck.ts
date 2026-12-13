// GENERATED COPY of packages/hardy-core/src. Do not edit here; edit the package and run `pnpm sync-core`.
import { claimsOverlap, covers, normalizeClaim } from './claims.js'

/** Plan check (dossier 12.4). Each task declares what it will write (W) and what it relies on (R). */
export interface PlanTask {
  id: string; owner: string; title: string
  writes: string[]; reads: string[]
  /** When the claim was opened (ms). Earlier wins when no area owner decides. */
  claimedAt: number
}
export interface Area { path: string; owner: string }
export type Verdict = 'block' | 'dependency' | 'allow'

export interface Keeper { keeper: string; waiting: string; reason: 'area_owner' | 'earlier_claim' }
export interface PairResult {
  a: string; b: string; verdict: Verdict
  /** the overlapping pair of claim paths that caused it */
  on: string | null
  /** block only */ keep?: Keeper
  /** dependency only: `reader` relies on something `writer` changes, so the writer goes first */
  dependency?: { writer: string; reader: string }
}
export interface Edge { from: string; to: string; why: 'keeper' | 'dependency' }

const norm = (xs: string[]) => xs.map(normalizeClaim).filter((x): x is string => !!x)

function firstOverlap(xs: string[], ys: string[]): [string, string] | null {
  for (const x of norm(xs)) for (const y of norm(ys)) if (claimsOverlap(x, y)) return [x, y]
  return null
}

/**
 * Keeper rule: the owner of the area that covers the overlap keeps it. If neither task's owner owns that area
 * (or both do), the earlier open claim keeps it; a tie goes to the lower task id so the answer never flips.
 */
export function keeperOf(a: PlanTask, b: PlanTask, on: string, areas: Area[]): Keeper {
  const owners = new Set(areas.filter(ar => { const p = normalizeClaim(ar.path); return !!p && (covers(p, on) || covers(on, p)) }).map(ar => ar.owner))
  const aOwns = owners.has(a.owner), bOwns = owners.has(b.owner)
  if (aOwns !== bOwns) return aOwns ? { keeper: a.id, waiting: b.id, reason: 'area_owner' } : { keeper: b.id, waiting: a.id, reason: 'area_owner' }
  const aFirst = a.claimedAt < b.claimedAt || (a.claimedAt === b.claimedAt && a.id < b.id)
  return aFirst ? { keeper: a.id, waiting: b.id, reason: 'earlier_claim' } : { keeper: b.id, waiting: a.id, reason: 'earlier_claim' }
}

export function classify(a: PlanTask, b: PlanTask, areas: Area[]): PairResult {
  const ww = firstOverlap(a.writes, b.writes)
  if (ww) return { a: a.id, b: b.id, verdict: 'block', on: ww[0], keep: keeperOf(a, b, ww[0], areas) }
  const awbr = firstOverlap(a.writes, b.reads), bwar = firstOverlap(b.writes, a.reads)
  if (awbr) return { a: a.id, b: b.id, verdict: 'dependency', on: awbr[0], dependency: { writer: a.id, reader: b.id } }
  if (bwar) return { a: a.id, b: b.id, verdict: 'dependency', on: bwar[0], dependency: { writer: b.id, reader: a.id } }
  return { a: a.id, b: b.id, verdict: 'allow', on: null }
}

/** All pairs between different owners and within one owner too (an owner can collide with themselves). */
export function planCheck(tasks: PlanTask[], areas: Area[]): { pairs: PairResult[]; edges: Edge[] } {
  const pairs: PairResult[] = [], edges: Edge[] = []
  for (let i = 0; i < tasks.length; i++) for (let j = i + 1; j < tasks.length; j++) {
    const p = classify(tasks[i], tasks[j], areas)
    pairs.push(p)
    if (p.verdict === 'block' && p.keep) edges.push({ from: p.keep.keeper, to: p.keep.waiting, why: 'keeper' })
    if (p.verdict === 'dependency' && p.dependency) edges.push({ from: p.dependency.writer, to: p.dependency.reader, why: 'dependency' })
  }
  return { pairs, edges }
}
