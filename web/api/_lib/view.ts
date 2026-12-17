import type { LedgerRow, Task } from './types.js'
import { proofOf, untrusted } from './core/index.js'
export const ledgerView = (r: LedgerRow) => ({ seq: r.seq, ts: r.ts, who: r.who, what: r.what, allowedBy: r.allowed_by, model: r.model, kind: r.kind, proof: proofOf(r.hash), hash: r.hash, prevHash: r.prev_hash })
export const taskView = (t: Task) => ({
  id: t.task_id, owner: t.owner, agent: t.agent, title: t.title, branch: t.branch, estCents: t.est_cents, handedOffTo: t.handed_off_to,
  status: t.status, outcome: t.outcome, checks: t.checks_result, headSha: t.head_sha, prRef: t.pr_ref,
  branchChanged: t.status === 'handed_back' && t.branch_head !== t.head_sha,
  doneWhen: t.done_when ?? null, readyState: t.ready_state, evidence: t.evidence, external: !!t.external,
  // text the agent wrote is always wrapped, so the screen can label it and never treat it as an instruction
  agentNote: t.agent_note ? untrusted(t.agent_note, `agent:${t.agent}`) : null,
})
