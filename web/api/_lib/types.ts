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
  ready_state: 'ready' | 'blocked' | 'failed' | null   // Hardy's verdict on the handback
  evidence: Array<{ check: string; ok: boolean | null; detail: string }> | null
  agent_note: string | null    // text the agent wrote: always shown as UntrustedText
  acceptance: Array<{ path: string; contains: string }>
  done_when?: string | null    // the owner's own words for "this task is finished when ..." (migration 009)
  project_id?: string
  external?: boolean           // true = reported by an agent on the owner's own machine (a real git branch)
}
export type RunState = 'running' | 'handed_back' | 'blocked' | 'failed' | 'stopped'
export interface Run {
  task_id: string; note_id: string; owner: string; state: RunState
  started_at: string; last_step_at: string; window_end: string
  handover_cap_cents: number; task_cap_cents: number; task_spent_cents: number
  task_minutes: number; step_timeout_minutes: number; retries: number; max_retries: number
  step_count: number; ticket_done: boolean; blocked_reason: string | null
  project_id?: string
  worker?: 'gemini' | 'agent'   // absent = gemini (rows from before migration 003)
}
export interface Commit { task_id: string; base_sha: string; head_sha: string; files: Array<{ path: string; content: string }>; summary: string; created_at: string }
export interface OwnerCap { project_id?: string; owner: string; cap_cents: number; spent_cents: number }
export interface HandoverNote { project_id?: string; id: string; owner: string; away_label: string; task_ids: string[]; cap_cents: number; allowed_branches: string; report_back: string; created_at: string }
export type LedgerKind = 'agents' | 'manual' | 'handovers' | 'approval' | 'blocked' | 'billing'
export interface LedgerRow { seq: number; ts: string; who: string; what: string; allowed_by: string; model: string; kind: LedgerKind; prev_hash: string; hash: string; project_id?: string }

/** The team a row belongs to. Every row written by this code carries a project_id. */
export const projectOf = (x: { project_id?: string | null }) => x.project_id ?? ''
/** Onboarding progress kept per team (migration 009). `skipped` holds the optional steps the admin chose to skip. */
export interface OnboardingState { skipped: string[] }
export interface Project { id: string; name: string; created_at: string; repo_url?: string | null; onboarding?: OnboardingState | null; github_installation_id?: string | null; github_connect_nonce?: string | null } // repo_url: migration 006, onboarding: 009, GitHub App columns: 010; absent until run
export type AgentTool = 'hardy' | 'own'
export interface Member { id: string; project_id: string; name: string; role: 'admin' | 'member'; agent_tool?: AgentTool | null; pin_hash: string; pin_salt: string; failed_attempts: number; locked_until: string | null; created_at: string; email?: string | null; email_verified_at?: string | null }
/** Accounts (migration 011). Codes are stored as an HMAC only; the code itself exists in the email and nowhere else. */
export type OtpPurpose = 'verify_email' | 'reset_pin' | 'role_change' | 'admin_transfer'
export interface OtpRow { id: string; purpose: OtpPurpose; subject: string; team: string; email: string; code_hash: string; attempts: number; expires_at: string; consumed_at: string | null; created_at: string; meta: Record<string, unknown> | null }
export interface InviteRow { id: string; token_hash: string; team: string; name: string; email: string; role: 'admin' | 'member'; agent_tool: AgentTool | null; emailed: boolean; expires_at: string; used_at: string | null; revoked_at: string | null; created_by: string; created_at: string }
export type TransferStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired'
export interface TransferRow { id: string; team: string; from_member: string; to_member: string; status: TransferStatus; expires_at: string; created_at: string; decided_at: string | null }
export interface TeamCredits { team_id: string; credits: number; seats: number; seat_status: string | null; seats_event_at: string | null }
export interface StripeCustomer { team_id: string; customer_id: string; subscription_id: string | null }
/** What one verified Stripe event does to the team. Built only from checked fields, never from free text. */
export interface StripeEffect { event_id: string; type: string; team_id: string | null; created: string; credits: number; seats: number | null; seat_status: string | null; summary: string }
export interface StripeEventRow { event_id: string; type: string; team_id: string | null; summary: string; stripe_created: string; received_at: string; ledger_seq: number | null }
