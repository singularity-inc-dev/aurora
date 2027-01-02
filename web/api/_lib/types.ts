import type { Seen } from './tour.js'
import type { Answers, RefundState, Rule } from './refund.js'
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
  card?: Card | null           // what Hardy understood, the steps and the checks (migration 013)
  repo_id?: string | null      // which of the team's projects (migration 014); empty = the first one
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
export interface Project { id: string; name: string; created_at: string; repo_url?: string | null; onboarding?: OnboardingState | null; github_installation_id?: string | null; github_connect_nonce?: string | null; solo?: boolean | null; settings?: ProjectSettings | null } // repo_url: migration 006, onboarding: 009, GitHub App columns: 010; absent until run
export type AgentTool = 'hardy' | 'own'
export interface Member { id: string; project_id: string; name: string; role: 'admin' | 'member'; agent_tool?: AgentTool | null; pin_hash: string; pin_salt: string; failed_attempts: number; locked_until: string | null; created_at: string; email?: string | null; email_verified_at?: string | null; /** paused by Aurora's admin (migration 018) */ blocked_at?: string | null; /** what this person was already shown (migration 019) */ seen?: Seen | null }
/** One try to sign in (migration 018), kept for 90 days. */
export interface SignIn { id: string; member_id: string; project_id: string; name: string; email: string | null; ok: boolean; how: 'password' | 'signup' | 'invite' | 'reset'; device: string | null; at: string }
/** A setting of the whole server (migration 018). Keys in `value` are sealed. */
export interface AppSetting { name: string; value: Record<string, unknown>; updated_by: string; updated_at: string }
/** Accounts (migration 011). Codes are stored as an HMAC only; the code itself exists in the email and nowhere else. */
export type OtpPurpose = 'verify_email' | 'reset_pin' | 'role_change' | 'admin_transfer'
export interface OtpRow { id: string; purpose: OtpPurpose; subject: string; team: string; email: string; code_hash: string; attempts: number; expires_at: string; consumed_at: string | null; created_at: string; meta: Record<string, unknown> | null }
export interface InviteRow { id: string; token_hash: string; team: string; name: string; email: string; role: 'admin' | 'member'; agent_tool: AgentTool | null; emailed: boolean; expires_at: string; used_at: string | null; revoked_at: string | null; created_by: string; created_at: string }
export type TransferStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired'
export interface TransferRow { id: string; team: string; from_member: string; to_member: string; status: TransferStatus; expires_at: string; created_at: string; decided_at: string | null }
export interface TeamCredits { team_id: string; credits: number; seats: number; seat_status: string | null; seats_event_at: string | null }
export interface StripeCustomer { team_id: string; customer_id: string; subscription_id: string | null }
/** What one verified Stripe event does to the team. Built only from checked fields, never from free text. */
/** One request for a refund (migration 017). `answers.lines` is what the customer saw before sending, in plain words. */
export interface RefundRow { id: string; project_id: string; member_id: string; name: string; email: string | null; rule: Rule; payment: string; answers: Answers & { lines?: Array<[string, string]> }; state: RefundState; answer: string | null; created_at: string; updated_at: string }
export interface StripeEffect { event_id: string; type: string; team_id: string | null; created: string; credits: number; seats: number | null; seat_status: string | null; summary: string }
export interface StripeEventRow { event_id: string; type: string; team_id: string | null; summary: string; stripe_created: string; received_at: string; ledger_seq: number | null }

// ---- Jobs (migration 013). A job is one task with a review card. ----
export interface CardStep {
  id: string; title: string; minutes: number; agent: string | null
  state: 'waiting' | 'working' | 'again' | 'done'; tries: number
  files: Array<{ path: string; added: number; removed: number }>; sha: string | null; summary: string | null; reason: string | null; done_at: string | null
  model?: string | null; effort?: string | null; why?: string | null   // what this step runs on, and why Auto picked it
  outside?: string[]           // files the refused try changed outside the job; the helper puts them back first
}
/** tests = the project's own tests, run by the helper. proof = a test the agent names for this check. you = only a person can judge it. */
export interface CardCheck { id: string; text: string; how: string; kind: 'tests' | 'proof' | 'you'; state: 'waiting' | 'pass' | 'fail' | 'you'; proof: string | null }
export interface Card {
  rev: number
  by: 'model' | 'words'        // words = no model was connected, so the card only repeats what the person wrote
  ask: string; outcome: string; asked: string[]; guesses: Array<{ id: string; text: string; why: string }>; left: string[]; word: string; risk: string
  question: { text: string; options: string[]; pick: number } | null
  checks: CardCheck[]; steps: CardStep[]; reads: string[]
  cap_credits: number; hardy_credits: number; back: 'night' | 'weekend' | 'days'
  hours?: number               // the time limit once the job starts; absent on older jobs, which use `back`
  queued_at: string | null
  base?: string | null         // the branch the work starts from and is merged into; empty = the project's main branch
  model?: string; effort?: string                         // what the person picked: 'auto' or a name from models.ts
  files_seen?: number          // how many file names Hardy could read while making the card
  /** What could come after this job: from Hardy's plan or from the agent that saw the code. Shown once the job is finished; nothing starts by itself. */
  next?: Array<{ id: string; text: string; why: string; from: 'hardy' | 'agent'; state: 'open' | 'yes' | 'no' }>
  away?: string                // the step and try the person was already told about, when the agent's computer went quiet
  pass?: { to: string; from: string; at: string } | null  // offered to a teammate, who has not answered yet
  repeat?: string | null       // made by itself from this repeating job
  after: string[]              // jobs whose finished branches this one was built on
  yields: string[]             // jobs this one agreed to let go first
  swap: { by: string; from: string } | null
  /** The last time this finished job was merged with the other finished ones and tested. key = every job and commit in that try. */
  together?: { key: string; state: 'running' | 'done'; at: string; with: string[]; result?: 'passed' | 'failed' | 'conflict'; detail?: string } | null
}
export interface AgentRow { id: string; project_id: string; member_id: string; tool: 'claude' | 'codex'; shared: boolean; last_seen_at: string | null; created_at: string; repo_id?: string | null; live?: boolean; info?: { branches?: string[]; base?: string; at?: string } | null }
/** One row of the shared workspace (migration 014). `data` depends on `kind`; space.ts holds the shapes. */
export type RowKind = 'project' | 'note' | 'chat' | 'live' | 'here' | 'repeat'
export interface SpaceRow { id: string; project_id: string; kind: RowKind; data: Record<string, any>; rev: number; updated_at: string }
/** One conversation of one person with Hardy, and what was said in it (migration 015). */
export interface Talk { id: string; project_id: string; member_id: string; repo_id: string | null; title: string; pinned: boolean; jobs: string[]; created_at: string; updated_at: string }
export interface TalkLine { id: string; talk_id: string; who: 'me' | 'hardy'; body: string; task_id: string | null; created_at: string }
/** The files of one project and who changed them, as the helper read them from git (migration 016). */
export interface CodeMap { id: string; project_id: string; repo_id: string | null; sum: Record<string, unknown>; data: Record<string, unknown>; updated_at: string }
export interface JobMessage { id: string; project_id: string; task_id: string; who: string; body: string; created_at: string }
export type SentState = 'sent' | 'off' | string
export interface ReportRow { id: string; project_id: string; task_id: string; title: string; step: string; lines: string[]; sent: Record<string, SentState>; created_at: string }
export interface ChannelSetting { on: boolean; pdf: boolean }
export interface ProjectSettings {
  rev?: number                 // goes up with every save, so two people saving at once do not wipe each other out
  every?: 'step' | 'end'
  gmail?: ChannelSetting; discord?: ChannelSetting & { secret?: string | null }; slack?: ChannelSetting & { secret?: string | null; channel?: string | null }
  rules?: Array<{ id: string; text: string; from: string; at: string }>
  areas?: Array<{ path: string; owner: string; repo?: string | null }>
  first?: { name?: string; base?: string | null; colour?: number; about?: string }   // the first project's own name, main branch and description
  limits?: { cap: number; tries: number; lines: number }
  hardy?: { provider: 'gemini' | 'openrouter'; secret: string; last4: string; model: string | null; by: string; at: string } | null   // the team's own key for Hardy's thinking, sealed like the places above
}
