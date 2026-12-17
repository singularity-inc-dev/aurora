import { classify, recommend, type Area, type PlanTask } from './core/index.js'
import { claimedAtOf } from './rules.js'
import type { Task } from './types.js'

/** Two ready versions that write the same files. Hardy's sandbox (running each version's tests) is not built, so there is no test evidence: the card says so and the owners decide. */
export function findConflicts(tasks: Task[]) {
  const ready = tasks.filter(t => t.status === 'handed_back' && t.outcome === null && t.ready_state === 'ready').sort((x, y) => x.task_id.localeCompare(y.task_id))
  const plan = (t: Task): PlanTask => ({ id: t.task_id, owner: t.owner, title: t.title, writes: t.claims, reads: [], claimedAt: claimedAtOf(t) })
  const out = []
  for (let i = 0; i < ready.length; i++) for (let j = i + 1; j < ready.length; j++) {
    const p = classify(plan(ready[i]), plan(ready[j]), [] as Area[])
    if (p.verdict !== 'block') continue
    const key = `${ready[i].task_id}|${ready[j].task_id}`
    const rec = recommend(null, null, null)
    const view = (t: Task, label: 'A' | 'B') => ({ label, id: t.task_id, title: t.title, owner: t.owner, headSha: t.head_sha })
    out.push({ key, on: p.on, keeper: p.keep, a: view(ready[i], 'A'), b: view(ready[j], 'B'), matrix: null, recommendation: rec })
  }
  return out
}
