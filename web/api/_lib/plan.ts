import { mergeOrder, planCheck, type Area, type PlanTask } from './core/index.js'

/** One job as the planner sees it. Pure: the server starts jobs with this and the Queue page draws it, so both always agree. */
export interface PlanJob extends PlanTask { yields?: string[]; /** already being built (or built): it keeps its place */ started?: boolean }
export interface Clash { first: string; second: string; on: string; why: 'area_owner' | 'earlier_claim' | 'reads' | 'swap' | 'started' }
export type JobPlan = { ok: true; order: string[]; before: Record<string, string[]>; clashes: Clash[] } | { ok: false; cycle: string[]; clashes: Clash[] }

/**
 * Which job goes first. Jobs that touch different files have nothing between them and run together. For the rest, the owner of the
 * files goes first, else the earlier handover; a job that only reads what another changes waits for it. A job whose person agreed
 * to let the other go first (yields) goes second. Work that already started is never overtaken.
 */
export function planJobs(jobs: PlanJob[], areas: Area[]): JobPlan {
  const { pairs } = planCheck(jobs, areas), clashes: Clash[] = [], by = new Map(jobs.map(j => [j.id, j]))
  for (const p of pairs) {
    const a = by.get(p.a)!, b = by.get(p.b)!
    if (p.verdict !== 'allow' && !!a.started !== !!b.started) { clashes.push({ first: a.started ? a.id : b.id, second: a.started ? b.id : a.id, on: p.on ?? '', why: 'started' }); continue }
    if (p.verdict === 'block' && p.keep) {
      const agreed = by.get(p.keep.keeper)?.yields?.includes(p.keep.waiting)
      clashes.push(agreed ? { first: p.keep.waiting, second: p.keep.keeper, on: p.on ?? '', why: 'swap' } : { first: p.keep.keeper, second: p.keep.waiting, on: p.on ?? '', why: p.keep.reason })
    }
    if (p.verdict === 'dependency' && p.dependency) clashes.push({ first: p.dependency.writer, second: p.dependency.reader, on: p.on ?? '', why: 'reads' })
  }
  const r = mergeOrder(jobs.map(j => j.id), clashes.map(c => ({ from: c.first, to: c.second, why: 'keeper' as const })), id => by.get(id)?.owner ?? '', id => by.get(id)?.title ?? id)
  if (!r.ok) return { ok: false, cycle: r.cycle, clashes }
  const before: Record<string, string[]> = {}
  for (const j of jobs) before[j.id] = clashes.filter(c => c.second === j.id).map(c => c.first)
  return { ok: true, order: r.order, before, clashes }
}
