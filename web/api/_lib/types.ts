export type Status = 'proposed' | 'handed_over' | 'handed_back'
export interface Task {
  task_id: string; owner: string; agent: string; task_kind: string
  title: string; branch: string; claims: string[]; est_cents: number
  status: Status
  proposed_at: string | null; approved_at: string | null; started_at: string | null; finished_at: string | null
  checks_result: 'passed' | 'failed' | 'not-tested' | null
  outcome: 'accepted' | 'rejected' | 'blocked' | 'failed' | null
  reject_reason: string | null; handed_off_to: string | null
  head_sha: string | null      // branch head at handback; Approve must name exactly this
  branch_head: string | null   // branch head now; differs if the branch moved after handback
  pr_ref: string | null; merged_at: string | null
}
export interface OwnerCap { owner: string; cap_cents: number; spent_cents: number }
export interface HandoverNote { id: string; owner: string; away_label: string; task_ids: string[]; cap_cents: number; allowed_branches: string; report_back: string; created_at: string }
export type LedgerKind = 'agents' | 'manual' | 'handovers' | 'approval' | 'blocked'
export interface LedgerRow { seq: number; ts: string; who: string; what: string; allowed_by: string; model: string; kind: LedgerKind; prev_hash: string; hash: string }
