// The rules live in packages/hardy-core (pure). This file only adapts the app's Task to the core's TaskLike.
import { checkApprove as coreApprove, checkClaims as coreClaims, checkBranches as coreBranches, checkBudget, reserveStep, CENTS_PER_CREDIT, type Refusal, type TaskLike } from './core/index.js'
import { AREAS } from './seed.js'
import { DEMO, type Task } from './types.js'

export { checkBudget, reserveStep, CENTS_PER_CREDIT }
export type { Refusal }

export const claimedAtOf = (t: Task) => Date.parse(t.approved_at ?? t.proposed_at ?? '') || 0
export const toLike = (t: Task): TaskLike => ({ task_id: t.task_id, owner: t.owner, title: t.title, branch: t.branch, claims: t.claims, status: t.status, outcome: t.outcome, claimed_at: claimedAtOf(t), checks_result: t.checks_result, head_sha: t.head_sha, branch_head: t.branch_head, ready_state: t.ready_state })

/** Area owners (CODEOWNERS) exist only in the demo; a real team's keeper rule is the earlier claim. */
export const checkClaims = (selected: Task[], all: Task[], owner: string, project: string = DEMO) => coreClaims(selected.map(toLike), all.map(toLike), owner, project === DEMO ? AREAS : [], Date.now())
export const checkBranches = (selected: Task[], pattern: string) => coreBranches(selected.map(toLike), pattern)
export const checkApprove = (t: Task | null, approver: string, headSha: string) => coreApprove(t && toLike(t), approver, headSha)
