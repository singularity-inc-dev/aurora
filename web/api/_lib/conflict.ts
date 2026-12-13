import { classify, matrix, recommend, type Area, type PlanTask, type VersionEvidence } from './core/index.js'
import { AREAS } from './seed.js'
import { claimedAtOf } from './rules.js'
import { DEMO, type Task } from './types.js'

/**
 * EXAMPLE evidence. Hardy's sandbox (running each version's tests and the combined run) is not built, so the test sets
 * for a conflict are demo data, keyed by the pair. A conflict with no entry here gets "owner decision: evidence missing".
 */
const EXAMPLE: Record<string, { a: VersionEvidence; b: VersionEvidence; combined: string[] }> = {
  't-fee-a|t-fee-b': {
    a: { id: 'A', passed: ['fee_rounds', 'fee_cap', 'fee_refund', 'fee_tax'], spec: ['fee_rounds', 'fee_cap'] },
    b: { id: 'B', passed: ['fee_rounds', 'fee_tax'], spec: ['fee_tax'] },
    combined: ['fee_rounds', 'fee_tax'],
  },
}

export function findConflicts(tasks: Task[], project: string = DEMO) {
  const ready = tasks.filter(t => t.status === 'handed_back' && t.outcome === null && t.ready_state === 'ready').sort((x, y) => x.task_id.localeCompare(y.task_id))
  const plan = (t: Task): PlanTask => ({ id: t.task_id, owner: t.owner, title: t.title, writes: t.claims, reads: [], claimedAt: claimedAtOf(t) })
  const out = []
  for (let i = 0; i < ready.length; i++) for (let j = i + 1; j < ready.length; j++) {
    const p = classify(plan(ready[i]), plan(ready[j]), (project === DEMO ? AREAS : []) as Area[])
    if (p.verdict !== 'block') continue
    const key = `${ready[i].task_id}|${ready[j].task_id}`, ex = EXAMPLE[key]
    const rec = ex ? recommend(ex.a, ex.b, ex.combined) : recommend(null, null, null)
    const view = (t: Task, label: 'A' | 'B') => ({ label, id: t.task_id, title: t.title, owner: t.owner, headSha: t.head_sha })
    out.push({ key, on: p.on, keeper: p.keep, a: view(ready[i], 'A'), b: view(ready[j], 'B'), example: !!ex, matrix: ex ? matrix(ex.a, ex.b, ex.combined) : null, recommendation: rec })
  }
  return out
}
