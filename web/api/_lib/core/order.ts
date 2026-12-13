// GENERATED COPY of packages/hardy-core/src. Do not edit here; edit the package and run `pnpm sync-core`.
import type { Edge } from './planCheck.js'

export const MAX_QUESTIONS_PER_OWNER = 3
export interface OwnerQuestion { owner: string; question: string; taskIds: string[] }
export type OrderResult =
  | { ok: true; order: string[]; batches: string[][] }
  | { ok: false; cycle: string[]; questions: OwnerQuestion[]; dropped: number }

/**
 * Merge order by Kahn's algorithm (smallest id first among ready tasks, so the result is stable).
 * Batches: greedy colouring in that order. A task's colour is the smallest batch number that is after every task it
 * waits for and holds no task it conflicts with. Tasks in one batch can run in parallel.
 * A cycle cannot be ordered: it returns the tasks in it and at most 3 questions per owner.
 */
export function mergeOrder(ids: string[], edges: Edge[], ownerOf: (id: string) => string, titleOf: (id: string) => string = id => id): OrderResult {
  const nodes = [...new Set(ids)].sort()
  const inSet = new Set(nodes)
  const es = edges.filter(e => inSet.has(e.from) && inSet.has(e.to) && e.from !== e.to)
  const indeg = new Map(nodes.map(n => [n, 0])); const out = new Map(nodes.map(n => [n, [] as string[]])); const preds = new Map(nodes.map(n => [n, [] as string[]]))
  const seen = new Set<string>()
  for (const e of es) { const k = e.from + '\u0000' + e.to; if (seen.has(k)) continue; seen.add(k); indeg.set(e.to, indeg.get(e.to)! + 1); out.get(e.from)!.push(e.to); preds.get(e.to)!.push(e.from) }

  const ready = nodes.filter(n => indeg.get(n) === 0), order: string[] = []
  while (ready.length) {
    ready.sort(); const n = ready.shift()!; order.push(n)
    for (const m of out.get(n)!) { indeg.set(m, indeg.get(m)! - 1); if (indeg.get(m) === 0) ready.push(m) }
  }
  if (order.length < nodes.length) {
    const left = new Set(nodes.filter(n => !order.includes(n)))
    const cycle = findCycle(left, out) ?? [...left].sort()
    return { ok: false, cycle, ...questionsFor(cycle, ownerOf, titleOf) }
  }

  const color = new Map<string, number>(); const batches: string[][] = []
  // every ordered pair is an edge, so "conflicts with" = shares an edge; edges already force later colours.
  for (const n of order) {
    let c = 0
    for (const p of preds.get(n)!) c = Math.max(c, color.get(p)! + 1)
    color.set(n, c); (batches[c] ??= []).push(n)
  }
  return { ok: true, order, batches }
}

function findCycle(left: Set<string>, out: Map<string, string[]>): string[] | null {
  const state = new Map<string, 1 | 2>(); const stack: string[] = []
  const dfs = (n: string): string[] | null => {
    state.set(n, 1); stack.push(n)
    for (const m of out.get(n) ?? []) {
      if (!left.has(m)) continue
      if (state.get(m) === 1) return stack.slice(stack.indexOf(m))
      if (!state.get(m)) { const c = dfs(m); if (c) return c }
    }
    stack.pop(); state.set(n, 2); return null
  }
  for (const n of [...left].sort()) if (!state.get(n)) { const c = dfs(n); if (c) return c }
  return null
}

function questionsFor(cycle: string[], ownerOf: (id: string) => string, titleOf: (id: string) => string) {
  const per = new Map<string, number>(); const questions: OwnerQuestion[] = []; let dropped = 0
  const titles = cycle.map(titleOf).join(' → ')
  for (const id of cycle) {
    const o = ownerOf(id); const n = per.get(o) ?? 0
    if (n >= MAX_QUESTIONS_PER_OWNER) { dropped++; continue }
    per.set(o, n + 1)
    questions.push({ owner: o, taskIds: cycle, question: `These tasks wait on each other (${titles}). Which of yours should go first, "${titleOf(id)}" or the others?` })
  }
  return { questions, dropped }
}
