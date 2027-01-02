import { HttpError } from './http.js'
import { projectOf, type AppSetting, type SignIn, type RefundRow, type RowKind, type SpaceRow, CodeMap, Talk, TalkLine, type AgentRow, type Card, type JobMessage, type ProjectSettings, type ReportRow, type InviteRow, type OtpRow, type TransferRow, type Commit, type HandoverNote, type LedgerRow, type Member, type OnboardingState, type OwnerCap, type Project, type Run, type StripeCustomer, type StripeEffect, type StripeEventRow, type Task, type TeamCredits } from './types.js'
import { reserveStep, type ErasedLink } from './core/index.js'

export class ConflictError extends Error {}

/** Why storage failed, as a fixed code. Never the storage address, a key or a response body. */
export type StorageReason = 'unreachable' | 'timeout' | 'auth_rejected' | 'schema_missing' | 'bad_request' | 'upstream_error' | 'unknown'
export const reasonForStatus = (status: number): StorageReason =>
  status === 401 || status === 403 ? 'auth_rejected' : status === 404 ? 'schema_missing' : status >= 500 ? 'upstream_error' : status >= 400 ? 'bad_request' : 'unknown'
export const storageReason = (e: unknown): StorageReason => {
  const r = e instanceof HttpError ? e.extra?.reason : undefined
  return typeof r === 'string' && ['unreachable', 'timeout', 'auth_rejected', 'schema_missing', 'bad_request', 'upstream_error'].includes(r) ? (r as StorageReason) : 'unknown'
}
/** guard: column -> required current value (null means "is null"). Used for compare-and-set updates. */
export type Guard = Record<string, string | number | null>
export type RunGuard = { state: Run['state'] } & Partial<Record<keyof Run, string | number | boolean | null>>

/** What the admin page reads in one go. `LIST` rows of each at most. */
export const LIST = 1000
export interface Everything {
  members: Array<Pick<Member, 'id' | 'project_id' | 'name' | 'role' | 'email' | 'email_verified_at' | 'created_at' | 'blocked_at' | 'locked_until' | 'seen'>>
  projects: Array<Pick<Project, 'id' | 'name' | 'solo' | 'created_at' | 'repo_url'>>
  jobs: Array<Pick<Task, 'task_id' | 'project_id' | 'owner' | 'status' | 'outcome' | 'ready_state' | 'started_at' | 'finished_at'>>
  credits: TeamCredits[]; agents: Array<Pick<AgentRow, 'project_id' | 'member_id' | 'tool' | 'last_seen_at'>>; signIns: SignIn[]; refunds: RefundRow[]; waitlist: Array<WaitlistEntry & { created_at: string }>; log: Array<{ id: string; who: string; what: string; at: string }>
}

/** One landing-page sign-up. The email is lower-cased and checked before it gets here. */
export interface WaitlistEntry { email: string; team_size: string; answer: string | null }

export interface Store {
  /** One project's tasks. A project never sees another's. */
  tasks(project: string): Promise<Task[]>
  task(id: string): Promise<Task | null>
  insertTask(t: Task): Promise<void>
  patchTask(id: string, patch: Partial<Task>, guard: Guard): Promise<Task | null>
  cap(project: string, owner: string): Promise<OwnerCap | null>
  insertCap(c: OwnerCap): Promise<void>
  /** Atomic: reserves `cents` only if spent + cents stays within the cap. One compare-and-swap, never check-then-write. */
  reserveSpend(project: string, owner: string, cents: number): Promise<boolean>
  releaseSpend(project: string, owner: string, cents: number): Promise<void>
  /** Accounts. createProject returns null if the name is taken (case-insensitive). */
  createProject(name: string): Promise<Project | null>
  projectByName(name: string): Promise<Project | null>
  project(id: string): Promise<Project | null>
  /** Display-only repo link (migration 006). Returns false if the project is gone; throws repo_unavailable if the column does not exist yet. */
  setRepoUrl(id: string, url: string): Promise<boolean>
  /** Onboarding progress per team (migration 009). Throws onboarding_unavailable if the column does not exist yet. */
  setOnboarding(id: string, state: OnboardingState): Promise<boolean>
  /** GitHub App connection (migration 010). The nonce makes a connect link single-use; taking it is a compare-and-set. */
  beginGithubConnect(id: string, nonce: string): Promise<boolean>
  takeGithubNonce(id: string, nonce: string): Promise<boolean>
  setGithubInstallation(id: string, installationId: string | null): Promise<boolean>
  /** Landing page list (migration 007). 'duplicate' if the email is already there. Throws waitlist_unavailable if the table does not exist yet. */
  addWaitlist(e: WaitlistEntry): Promise<'created' | 'duplicate'>
  members(project: string): Promise<Member[]>
  member(project: string, name: string): Promise<Member | null>
  insertMember(m: Member): Promise<boolean>
  patchMember(id: string, patch: Partial<Member>, guard: Guard): Promise<Member | null>
  /** Accounts (migration 011). Throws accounts_unavailable if the tables are not there yet. */
  memberById(id: string): Promise<Member | null>
  memberByEmail(project: string, email: string): Promise<Member | null>
  deleteMember(id: string): Promise<boolean>
  /** Everything a space holds except its people and its ledger. Only used when the last person deletes their account. */
  wipeSpace(project: string): Promise<void>
  /** One row per test email, so the server can allow 3 an hour per person (migration 012). */
  insertMailTest(team: string, member: string): Promise<void>
  mailTestCount(member: string, sinceIso: string): Promise<number>
  insertOtp(o: OtpRow): Promise<void>
  otp(id: string): Promise<OtpRow | null>
  patchOtp(id: string, patch: Partial<OtpRow>, guard: Guard): Promise<OtpRow | null>
  /** How many codes were made since `sinceIso` for this member (`subject`) or this address (`email`). Counted in the database, not in memory. */
  otpCount(by: { subject: string } | { email: string }, sinceIso: string): Promise<number>
  insertInvite(i: InviteRow): Promise<void>
  inviteByHash(hash: string): Promise<InviteRow | null>
  invites(team: string): Promise<InviteRow[]>
  patchInvite(id: string, patch: Partial<InviteRow>, guard: Guard): Promise<InviteRow | null>
  insertTransfer(t: TransferRow): Promise<void>
  transfers(team: string): Promise<TransferRow[]>
  patchTransfer(id: string, patch: Partial<TransferRow>, guard: Guard): Promise<TransferRow | null>
  /** The newest runs, of one team when named. (Never all teams mixed for a team's own work: that would drop runs once there are many.) */
  runs(project?: string): Promise<Run[]>
  insertRun(r: Run): Promise<void>
  /** Compare-and-swap: UPDATE runs SET ... WHERE task_id = ? AND state = guard.state. Returns null if the state moved. */
  patchRun(taskId: string, patch: Partial<Run>, guard: RunGuard): Promise<Run | null>
  putCommit(c: Commit): Promise<void>
  getCommit(taskId: string): Promise<Commit | null>
  insertNote(n: HandoverNote): Promise<void>
  /** The newest row of the whole table (no argument: it carries the seq counter) or of one team's chain. */
  lastLedger(project?: string): Promise<LedgerRow | null>
  insertLedger(r: LedgerRow): Promise<void>
  allLedger(): Promise<LedgerRow[]>
  /** One team's newest `n` rows, newest first. */
  ledgerTail(project: string, n: number): Promise<LedgerRow[]>
  /** Links left behind by ledger rows that were erased on purpose (migration 008). Empty when there are none or the table is not there. */
  erasedLedger(): Promise<ErasedLink[]>
  /** Highest sequence number among erased ledger rows (0 if none): a new row never reuses one. */
  erasedMaxSeq(): Promise<number>
  // Billing (migration 005)
  credits(team: string): Promise<TeamCredits | null>
  /** Atomic: takes `n` credits only if the balance covers it. Never goes below zero. */
  reserveCredits(team: string, n: number): Promise<boolean>
  releaseCredits(team: string, n: number): Promise<void>
  /** One transaction: records the Stripe event id and applies its effect. A repeat of the same id changes nothing. */
  applyStripeEvent(e: StripeEffect): Promise<{ applied: boolean; ledgered: boolean }>
  markEventLedgered(eventId: string, seq: number): Promise<void>
  lastStripeEvent(): Promise<StripeEventRow | null>
  customer(team: string): Promise<StripeCustomer | null>
  customerByStripeId(id: string): Promise<StripeCustomer | null>
  putCustomer(c: StripeCustomer): Promise<void>
  /** Creates the balance row the first time only, so a new team starts with the pilot credits. A repeat changes nothing. */
  openCredits(team: string, credits: number): Promise<void>
  // Jobs (migration 013). Every method throws jobs_unavailable if the tables are not there yet.
  /** Rename a space, mark it as a team, or save its settings. Returns null if the name is taken or the project is gone. */
  patchProject(id: string, patch: { name?: string; solo?: boolean; settings?: ProjectSettings }): Promise<Project | null>
  /** Writes the settings only if they are still the ones that were read (`rev`). False = somebody else saved in between. */
  swapSettings(id: string, settings: ProjectSettings, rev: number | null): Promise<Project | false>
  /** Everyone, in any team, with this address. Only used to sign in by email and to list a person's own spaces. */
  membersByEmail(email: string): Promise<Member[]>
  agents(project: string): Promise<AgentRow[]>
  agent(id: string): Promise<AgentRow | null>
  insertAgent(a: AgentRow): Promise<void>
  patchAgent(id: string, patch: Partial<AgentRow>): Promise<void>
  deleteAgent(id: string): Promise<void>
  /** Read, change, write only if nobody else changed the card meanwhile. `change` returns null to leave it as it is. */
  patchCard(id: string, change: (c: Card, t: Task) => Card | null): Promise<Task | null>
  deleteDraft(id: string): Promise<boolean>
  messages(project: string): Promise<JobMessage[]>
  insertMessage(m: JobMessage): Promise<void>
  reports(project: string): Promise<ReportRow[]>
  insertReport(r: ReportRow): Promise<void>
  // Shared workspace (migration 014). Reading answers [] when the table is not there yet, so everything older keeps working; writing says which migration is missing.
  rows(project: string, kinds: RowKind[]): Promise<SpaceRow[]>
  row(id: string): Promise<SpaceRow | null>
  /** Teams with a repeating job, for the night watch. */
  repeatTeams(): Promise<string[]>
  putRow(r: Omit<SpaceRow, 'rev' | 'updated_at'>): Promise<void>
  /** Read, change, write only if nobody else changed it meanwhile. `change` returns null to leave it as it is. */
  changeRow(id: string, change: (d: Record<string, any>) => Record<string, any> | null): Promise<SpaceRow | null>
  dropRow(id: string): Promise<void>
  // The project map (migration 016). Reading answers nothing when the table is not there yet.
  map(id: string): Promise<CodeMap | null>
  mapSums(project: string): Promise<Array<Omit<CodeMap, 'data'>>>
  putMap(m: CodeMap): Promise<void>
  dropMap(id: string): Promise<void>
  // Requests for a refund (migration 017). Reading answers [] when the table is not there yet; writing says so and gives the address to write to.
  refunds(project: string): Promise<RefundRow[]>
  patchRefund(id: string, patch: Pick<RefundRow, 'state' | 'answer' | 'updated_at'>): Promise<RefundRow | null>
  // Aurora's own admin page (migration 018). The lists go across all teams, newest first, and never carry a password, a key or the text of a job.
  noteSignIn(s: Omit<SignIn, 'id' | 'at'>): Promise<void>
  appSettings(): Promise<AppSetting[]>
  putAppSetting(s: Omit<AppSetting, 'updated_at'>): Promise<void>
  dropAppSetting(name: string): Promise<void>
  noteAdmin(who: string, what: string): Promise<void>
  everything(): Promise<Everything>
  insertRefund(r: RefundRow): Promise<void>
  // A person's own chats (migration 015). Reading answers [] when the tables are not there yet.
  talks(member: string): Promise<Talk[]>
  talk(id: string): Promise<Talk | null>
  insertTalk(t: Talk): Promise<void>
  patchTalk(id: string, patch: Partial<Talk>): Promise<void>
  dropTalk(id: string): Promise<void>
  talkLines(talk: string): Promise<TalkLine[]>
  insertTalkLines(l: TalkLine[]): Promise<void>
  findTalkLines(talks: string[], word: string): Promise<TalkLine[]>
  /** Does this table (and column) exist? Used only by /api/health. 'error' = storage did not answer properly. */
  probe(table: string, column: string): Promise<'ok' | 'missing' | 'error'>
}
/** No SUPABASE_URL: everything lives in memory (lost on a cold start). Used by tests and local runs; it starts empty. */
class MemoryStore implements Store {
  async probe() { return 'ok' as const }
  r: Run[] = []; cm: Commit[] = []
  t: Task[] = []; c: OwnerCap[] = []; n: HandoverNote[] = []; l: LedgerRow[] = []
  pj: Project[] = []; mb: Member[] = []
  async tasks(project: string) { return this.t.filter(x => projectOf(x) === project).map(x => ({ ...x })) }
  async insertTask(t: Task) { this.t.push({ ...t }) }
  async task(id: string) { const x = this.t.find(y => y.task_id === id); return x ? { ...x } : null }
  async patchTask(id: string, patch: Partial<Task>, guard: Guard) {
    const x = this.t.find(y => y.task_id === id)
    if (!x) return null
    for (const [k, v] of Object.entries(guard)) if (((x as unknown as Record<string, unknown>)[k] ?? null) !== v) return null
    Object.assign(x, patch)
    return { ...x }
  }
  private cf(project: string, owner: string) { return this.c.find(y => projectOf(y) === project && y.owner === owner) }
  async cap(project: string, owner: string) { const x = this.cf(project, owner); return x ? { ...x } : null }
  async insertCap(c: OwnerCap) { this.c.push({ ...c }) }
  async createProject(name: string) { const k = name.toLowerCase(); if (this.pj.some(p => p.name.toLowerCase() === k)) return null; const p = { id: crypto.randomUUID(), name, created_at: new Date().toISOString() }; this.pj.push(p); return { ...p } }
  async projectByName(name: string) { const p = this.pj.find(x => x.name.toLowerCase() === name.toLowerCase()); return p ? { ...p } : null }
  async project(id: string) { const p = this.pj.find(x => x.id === id); return p ? { ...p } : null }
  async setRepoUrl(id: string, url: string) { const p = this.pj.find(x => x.id === id); if (!p) return false; p.repo_url = url; return true }
  async setOnboarding(id: string, state: OnboardingState) { const p = this.pj.find(x => x.id === id); if (!p) return false; p.onboarding = { skipped: [...state.skipped] }; return true }
  async beginGithubConnect(id: string, nonce: string) { const p = this.pj.find(x => x.id === id); if (!p) return false; p.github_connect_nonce = nonce; return true }
  async takeGithubNonce(id: string, nonce: string) { const p = this.pj.find(x => x.id === id); if (!p || !p.github_connect_nonce || p.github_connect_nonce !== nonce) return false; p.github_connect_nonce = null; return true }
  async setGithubInstallation(id: string, installationId: string | null) { const p = this.pj.find(x => x.id === id); if (!p) return false; p.github_installation_id = installationId; return true }
  wl: WaitlistEntry[] = []
  si: SignIn[] = []; ap: AppSetting[] = []; al: Everything['log'] = []
  async noteSignIn(s: Omit<SignIn, 'id' | 'at'>) { this.si.push({ ...s, id: crypto.randomUUID(), at: new Date().toISOString() }) }
  async appSettings() { return this.ap.map(x => ({ ...x })) }
  async putAppSetting(s: Omit<AppSetting, 'updated_at'>) { this.ap = this.ap.filter(x => x.name !== s.name).concat({ ...s, updated_at: new Date().toISOString() }) }
  async dropAppSetting(name: string) { this.ap = this.ap.filter(x => x.name !== name) }
  async noteAdmin(who: string, what: string) { this.al.push({ id: crypto.randomUUID(), who, what, at: new Date().toISOString() }) }
  async everything(): Promise<Everything> {
    const last = <T,>(l: T[]) => l.slice(-LIST).reverse().map(x => ({ ...x }))
    return {
      members: last(this.mb).map(({ id, project_id, name, role, email, email_verified_at, created_at, blocked_at, locked_until, seen }) => ({ id, project_id, name, role, email, email_verified_at, created_at, blocked_at, locked_until, seen })),
      projects: last(this.pj).map(({ id, name, solo, created_at, repo_url }) => ({ id, name, solo, created_at, repo_url })),
      jobs: last(this.t.filter(x => x.task_kind === 'job')).map(({ task_id, project_id, owner, status, outcome, ready_state, started_at, finished_at }) => ({ task_id, project_id, owner, status, outcome, ready_state, started_at, finished_at })),
      credits: last(this.tc), agents: last(this.ag).map(({ project_id, member_id, tool, last_seen_at }) => ({ project_id, member_id, tool, last_seen_at })), signIns: last(this.si), refunds: last(this.rf), waitlist: last(this.wl).map(w => ({ ...w, created_at: '' })), log: last(this.al),
    }
  }
  async addWaitlist(e: WaitlistEntry) { if (this.wl.some(x => x.email === e.email)) return 'duplicate' as const; this.wl.push({ ...e }); return 'created' as const }
  async members(project: string) { return this.mb.filter(m => m.project_id === project).map(m => ({ ...m })) }
  async member(project: string, name: string) { const m = this.mb.find(x => x.project_id === project && x.name.toLowerCase() === name.toLowerCase()); return m ? { ...m } : null }
  async insertMember(m: Member) { if (this.mb.some(x => x.project_id === m.project_id && x.name.toLowerCase() === m.name.toLowerCase())) return false; this.mb.push({ ...m }); return true }
  async patchMember(id: string, patch: Partial<Member>, guard: Guard) { const x = this.mb.find(y => y.id === id); if (!x) return null; for (const [k, v] of Object.entries(guard)) if (((x as unknown as Record<string, unknown>)[k] ?? null) !== v) return null; Object.assign(x, patch); return { ...x } }
  async memberById(id: string) { const m = this.mb.find(x => x.id === id); return m ? { ...m } : null }
  async memberByEmail(project: string, email: string) { const m = this.mb.find(x => x.project_id === project && (x.email ?? '').toLowerCase() === email.toLowerCase()); return m ? { ...m } : null }
  async deleteMember(id: string) { const n = this.mb.length; for (const t of this.tk.filter(x => x.member_id === id)) await this.dropTalk(t.id); this.si = this.si.filter(x => x.member_id !== id); this.mb = this.mb.filter(x => x.id !== id); return this.mb.length < n }
  async wipeSpace(p: string) { this.t = this.t.filter(x => projectOf(x) !== p); this.r = this.r.filter(x => projectOf(x) !== p); this.n = this.n.filter(x => projectOf(x) !== p); this.c = this.c.filter(x => projectOf(x) !== p); this.ag = this.ag.filter(x => x.project_id !== p); this.ms = this.ms.filter(x => x.project_id !== p); this.rp = this.rp.filter(x => x.project_id !== p); this.sr = this.sr.filter(x => x.project_id !== p); this.cd = this.cd.filter(x => x.project_id !== p); for (const t of this.tk.filter(x => x.project_id === p)) await this.dropTalk(t.id); this.iv = this.iv.filter(x => x.team !== p); const j = this.pj.find(x => x.id === p); if (j) Object.assign(j, { repo_url: null, github_installation_id: null }) }
  mt: Array<{ team: string; member: string; created_at: string }> = []
  ot: OtpRow[] = []; iv: InviteRow[] = []; tf: TransferRow[] = []
  private ok(x: object, guard: Guard) { for (const [k, v] of Object.entries(guard)) if (((x as Record<string, unknown>)[k] ?? null) !== v) return false; return true }
  async insertMailTest(team: string, member: string) { this.mt.push({ team, member, created_at: new Date().toISOString() }) }
  async mailTestCount(member: string, since: string) { return this.mt.filter(x => x.member === member && Date.parse(x.created_at) >= Date.parse(since)).length }
  async insertOtp(o: OtpRow) { this.ot.push({ ...o }) }
  async otp(id: string) { const x = this.ot.find(y => y.id === id); return x ? { ...x } : null }
  async patchOtp(id: string, patch: Partial<OtpRow>, guard: Guard) { const x = this.ot.find(y => y.id === id); if (!x || !this.ok(x, guard)) return null; Object.assign(x, patch); return { ...x } }
  async otpCount(by: { subject: string } | { email: string }, since: string) { return this.ot.filter(o => Date.parse(o.created_at) >= Date.parse(since) && ('subject' in by ? o.subject === by.subject : o.email === by.email)).length }
  async insertInvite(i: InviteRow) { this.iv.push({ ...i }) }
  async inviteByHash(h: string) { const x = this.iv.find(y => y.token_hash === h); return x ? { ...x } : null }
  async invites(team: string) { return this.iv.filter(y => y.team === team).map(y => ({ ...y })) }
  async patchInvite(id: string, patch: Partial<InviteRow>, guard: Guard) { const x = this.iv.find(y => y.id === id); if (!x || !this.ok(x, guard)) return null; Object.assign(x, patch); return { ...x } }
  async insertTransfer(t: TransferRow) { this.tf.push({ ...t }) }
  async transfers(team: string) { return this.tf.filter(y => y.team === team).map(y => ({ ...y })) }
  async patchTransfer(id: string, patch: Partial<TransferRow>, guard: Guard) { const x = this.tf.find(y => y.id === id); if (!x || !this.ok(x, guard)) return null; Object.assign(x, patch); return { ...x } }
  async reserveSpend(project: string, owner: string, cents: number) { const x = this.cf(project, owner); if (!x) return false; const n = reserveStep(x, cents); if (n === null) return false; x.spent_cents = n; return true }
  async releaseSpend(project: string, owner: string, cents: number) { const x = this.cf(project, owner); if (x) x.spent_cents = Math.max(0, x.spent_cents - cents) }
  async runs(project?: string) { return this.r.filter(x => project === undefined || projectOf(x) === project).map(x => ({ ...x })) }
  async insertRun(r: Run) { this.r.push({ ...r }) }
  async patchRun(id: string, patch: Partial<Run>, guard: RunGuard) { const x = this.r.find(y => y.task_id === id); if (!x) return null; for (const [k, v] of Object.entries(guard)) if (((x as unknown as Record<string, unknown>)[k] ?? null) !== v) return null; Object.assign(x, patch); return { ...x } }
  async putCommit(c: Commit) { this.cm = this.cm.filter(x => x.task_id !== c.task_id).concat({ ...c }) }
  async getCommit(id: string) { const x = this.cm.find(y => y.task_id === id); return x ? { ...x } : null }
  async insertNote(n: HandoverNote) { this.n.push(n) }
  async lastLedger(project?: string) { const rows = project === undefined ? this.l : this.l.filter(r => projectOf(r) === project); const x = rows[rows.length - 1]; return x ? { ...x } : null }
  async insertLedger(r: LedgerRow) { if (this.l.some(x => x.seq === r.seq)) throw new ConflictError(); this.l.push({ ...r }) }
  async allLedger() { return this.l.map(x => ({ ...x })) }
  async ledgerTail(project: string, n: number) { return this.l.filter(r => projectOf(r) === project).slice(-n).reverse().map(x => ({ ...x })) }
  er: ErasedLink[] = []
  async erasedLedger() { return this.er.map(x => ({ ...x })) }
  async erasedMaxSeq() { return this.er.reduce((n, x) => Math.max(n, x.seq), 0) }
  tc: TeamCredits[] = []; se: StripeEventRow[] = []; sc: StripeCustomer[] = []
  async credits(team: string) { const x = this.tc.find(y => y.team_id === team); return x ? { ...x } : null }
  async reserveCredits(team: string, n: number) { const x = this.tc.find(y => y.team_id === team); if (!x || !Number.isInteger(n) || n < 0 || x.credits < n) return false; x.credits -= n; return true }
  async releaseCredits(team: string, n: number) { const x = this.tc.find(y => y.team_id === team); if (x) x.credits += n }
  async applyStripeEvent(e: StripeEffect) {
    const old = this.se.find(y => y.event_id === e.event_id)
    if (old) return { applied: false, ledgered: old.ledger_seq !== null }
    this.se.push({ event_id: e.event_id, type: e.type, team_id: e.team_id, summary: e.summary, stripe_created: e.created, received_at: new Date().toISOString(), ledger_seq: null })
    if (e.team_id) {
      let t = this.tc.find(y => y.team_id === e.team_id); if (!t) { t = { team_id: e.team_id, credits: 0, seats: 0, seat_status: null, seats_event_at: null }; this.tc.push(t) }
      t.credits += e.credits
      if (e.seats !== null && (!t.seats_event_at || Date.parse(e.created) >= Date.parse(t.seats_event_at))) { t.seats = e.seats; t.seat_status = e.seat_status; t.seats_event_at = e.created }
    }
    return { applied: true, ledgered: false }
  }
  async openCredits(team: string, credits: number) { if (!this.tc.some(y => y.team_id === team)) this.tc.push({ team_id: team, credits, seats: 0, seat_status: null, seats_event_at: null }) }
  ag: AgentRow[] = []; ms: JobMessage[] = []; rp: ReportRow[] = []
  async swapSettings(id: string, settings: ProjectSettings, rev: number | null) { const p = this.pj.find(x => x.id === id); if (!p || (p.settings?.rev ?? null) !== rev) return false as const; p.settings = structuredClone(settings); return { ...p } }
  async patchProject(id: string, patch: { name?: string; solo?: boolean; settings?: ProjectSettings }) {
    const p = this.pj.find(x => x.id === id); if (!p) return null
    if (patch.name && this.pj.some(x => x.id !== id && x.name.toLowerCase() === patch.name!.toLowerCase())) return null
    Object.assign(p, structuredClone(patch)); return structuredClone(p)
  }
  async membersByEmail(email: string) { return this.mb.filter(m => (m.email ?? '').toLowerCase() === email.toLowerCase()).map(m => ({ ...m })) }
  async agents(project: string) { return this.ag.filter(a => a.project_id === project).map(a => ({ ...a })) }
  async agent(id: string) { const a = this.ag.find(x => x.id === id); return a ? { ...a } : null }
  async insertAgent(a: AgentRow) { this.ag.push({ ...a }) }
  async patchAgent(id: string, patch: Partial<AgentRow>) { const a = this.ag.find(x => x.id === id); if (a) Object.assign(a, patch) }
  async deleteAgent(id: string) { this.ag = this.ag.filter(x => x.id !== id) }
  async patchCard(id: string, change: (c: Card, t: Task) => Card | null) {
    const x = this.t.find(y => y.task_id === id); if (!x?.card) return null
    const next = change(structuredClone(x.card), structuredClone(x)); if (next) x.card = { ...structuredClone(next), rev: x.card.rev + 1 }
    return structuredClone(x)
  }
  async deleteDraft(id: string) { const n = this.t.length; this.t = this.t.filter(x => !(x.task_id === id && x.status === 'proposed')); return this.t.length < n }
  async messages(project: string) { return this.ms.filter(m => m.project_id === project).map(m => ({ ...m })) }
  async insertMessage(m: JobMessage) { this.ms.push({ ...m }) }
  async reports(project: string) { return this.rp.filter(m => m.project_id === project).map(m => structuredClone(m)) }
  async insertReport(r: ReportRow) { this.rp.push(structuredClone(r)) }
  sr: SpaceRow[] = []
  async rows(project: string, kinds: RowKind[]) { return this.sr.filter(r => r.project_id === project && kinds.includes(r.kind)).sort((a, b) => a.updated_at.localeCompare(b.updated_at)).map(r => structuredClone(r)) }
  async repeatTeams() { return [...new Set(this.sr.filter(r => r.kind === 'repeat').map(r => r.project_id))] }
  async row(id: string) { const r = this.sr.find(x => x.id === id); return r ? structuredClone(r) : null }
  async putRow(r: Omit<SpaceRow, 'rev' | 'updated_at'>) { const old = this.sr.find(x => x.id === r.id); this.sr = this.sr.filter(x => x.id !== r.id).concat({ ...structuredClone(r), rev: (old?.rev ?? 0) + 1, updated_at: new Date().toISOString() }) }
  async changeRow(id: string, change: (d: Record<string, any>) => Record<string, any> | null) { const x = this.sr.find(y => y.id === id); if (!x) return null; const next = change(structuredClone(x.data)); if (next) Object.assign(x, { data: structuredClone(next), rev: x.rev + 1, updated_at: new Date().toISOString() }); return structuredClone(x) }
  async dropRow(id: string) { this.sr = this.sr.filter(x => x.id !== id) }
  cd: CodeMap[] = []
  rf: RefundRow[] = []
  async refunds(project: string) { return this.rf.filter(r => r.project_id === project).map(r => structuredClone(r)).reverse() }
  async insertRefund(r: RefundRow) { this.rf.push(structuredClone(r)) }
  async patchRefund(id: string, patch: Pick<RefundRow, 'state' | 'answer' | 'updated_at'>) { const r = this.rf.find(x => x.id === id); if (!r) return null; Object.assign(r, patch); return structuredClone(r) }
  async map(id: string) { const m = this.cd.find(x => x.id === id); return m ? structuredClone(m) : null }
  async mapSums(project: string) { return this.cd.filter(m => m.project_id === project).map(({ data: _, ...m }) => structuredClone(m)) }
  async putMap(m: CodeMap) { this.cd = this.cd.filter(x => x.id !== m.id).concat(structuredClone(m)) }
  async dropMap(id: string) { this.cd = this.cd.filter(x => x.id !== id) }
  tk: Talk[] = []; tl: TalkLine[] = []
  async talks(member: string) { return this.tk.filter(t => t.member_id === member).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map(t => structuredClone(t)) }
  async talk(id: string) { const t = this.tk.find(x => x.id === id); return t ? structuredClone(t) : null }
  async insertTalk(t: Talk) { this.tk.push(structuredClone(t)) }
  async patchTalk(id: string, patch: Partial<Talk>) { const t = this.tk.find(x => x.id === id); if (t) Object.assign(t, structuredClone(patch)) }
  async dropTalk(id: string) { this.tk = this.tk.filter(t => t.id !== id); this.tl = this.tl.filter(l => l.talk_id !== id) }
  async talkLines(talk: string) { return this.tl.filter(l => l.talk_id === talk).sort((a, b) => a.created_at.localeCompare(b.created_at)).map(l => ({ ...l })) }
  async insertTalkLines(l: TalkLine[]) { this.tl.push(...l.map(x => ({ ...x }))) }
  async findTalkLines(talks: string[], word: string) { const w = word.toLowerCase(); return this.tl.filter(l => talks.includes(l.talk_id) && l.body.toLowerCase().includes(w)).slice(-200).map(l => ({ ...l })) }
  async markEventLedgered(id: string, seq: number) { const x = this.se.find(y => y.event_id === id); if (x) x.ledger_seq = seq }
  async lastStripeEvent() { const x = [...this.se].sort((a, b) => Date.parse(a.received_at) - Date.parse(b.received_at)).pop(); return x ? { ...x } : null }
  async customer(team: string) { const x = this.sc.find(y => y.team_id === team); return x ? { ...x } : null }
  async customerByStripeId(id: string) { const x = this.sc.find(y => y.customer_id === id); return x ? { ...x } : null }
  async putCustomer(c: StripeCustomer) { this.sc = this.sc.filter(x => x.team_id !== c.team_id).concat({ ...c }) }
}

/** Supabase over its REST API with the service key. The key stays on the server and is never logged. */
class SupabaseStore implements Store {
  constructor(private url: string, private key: string) {}
  private async rest<T>(path: string, init: RequestInit = {}): Promise<T> {
    let r: Response
    try {
      r = await fetch(`${this.url}/rest/v1/${path}`, {
        ...init, signal: AbortSignal.timeout(8000),
        headers: { apikey: this.key, ...(this.key.startsWith('sb_') ? {} : { Authorization: `Bearer ${this.key}` }), /* the newer sb_ keys are not tokens: they go in apikey only */ 'content-type': 'application/json', Prefer: 'return=representation', ...(init.headers as Record<string, string>) },
      })
    } catch (e) {
      // Only the kind of failure is kept: the error text can contain the storage address.
      throw new HttpError(502, 'storage', 'Storage did not answer.', { reason: e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'timeout' : 'unreachable' })
    }
    if (r.status === 409) throw new ConflictError()
    if (!r.ok) throw new HttpError(502, 'storage', `Storage error (${r.status}).`, { reason: reasonForStatus(r.status) })
    return (r.status === 204 ? [] : await r.json()) as T
  }
  /** The newest 500, oldest first. */
  async tasks(project: string) { return (await this.rest<Task[]>(`task_events?project_id=eq.${encodeURIComponent(project)}&select=*&order=proposed_at.desc.nullsfirst&limit=500`)).reverse() }
  async insertTask(t: Task) { await this.rest('task_events', { method: 'POST', body: JSON.stringify(t) }) }
  async task(id: string) { return (await this.rest<Task[]>(`task_events?task_id=eq.${encodeURIComponent(id)}&select=*`))[0] ?? null }
  async patchTask(id: string, patch: Partial<Task>, guard: Guard) {
    const g = Object.entries(guard).map(([k, v]) => (v === null ? `${k}=is.null` : `${k}=eq.${encodeURIComponent(String(v))}`)).join('&')
    const rows = await this.rest<Task[]>(`task_events?task_id=eq.${encodeURIComponent(id)}${g ? '&' + g : ''}`, { method: 'PATCH', body: JSON.stringify(patch) })
    return rows[0] ?? null
  }
  private cq(project: string, owner: string) { return `project_id=eq.${encodeURIComponent(project)}&owner=eq.${encodeURIComponent(owner)}` }
  async cap(project: string, owner: string) { return (await this.rest<OwnerCap[]>(`owner_caps?${this.cq(project, owner)}&select=*`))[0] ?? null }
  async insertCap(c: OwnerCap) { await this.rest('owner_caps', { method: 'POST', body: JSON.stringify(c) }) }
  /** UPDATE owner_caps SET spent = new WHERE project = ? AND owner = ? AND spent = old. Retries when another writer got there first. */
  async reserveSpend(project: string, owner: string, cents: number) {
    for (let i = 0; i < 8; i++) {
      const c = await this.cap(project, owner); if (!c) return false
      const next = reserveStep(c, cents); if (next === null) return false
      const rows = await this.rest<OwnerCap[]>(`owner_caps?${this.cq(project, owner)}&spent_cents=eq.${c.spent_cents}`, { method: 'PATCH', body: JSON.stringify({ spent_cents: next }) })
      if (rows.length) return true
    }
    return false
  }
  async releaseSpend(project: string, owner: string, cents: number) {
    for (let i = 0; i < 8; i++) {
      const c = await this.cap(project, owner); if (!c) return
      const rows = await this.rest<OwnerCap[]>(`owner_caps?${this.cq(project, owner)}&spent_cents=eq.${c.spent_cents}`, { method: 'PATCH', body: JSON.stringify({ spent_cents: Math.max(0, c.spent_cents - cents) }) })
      if (rows.length) return
    }
  }
  async createProject(name: string) {
    try { return (await this.rest<Project[]>('projects', { method: 'POST', body: JSON.stringify({ name }) }))[0] ?? null } catch (e) { if (e instanceof ConflictError) return null; throw e }
  }
  async projectByName(name: string) { return (await this.rest<Project[]>(`projects?name_key=eq.${encodeURIComponent(name.toLowerCase())}&select=*`))[0] ?? null }
  async project(id: string) { return (await this.rest<Project[]>(`projects?id=eq.${encodeURIComponent(id)}&select=*`))[0] ?? null } // select=* : a missing repo_url column just reads as absent
  async setRepoUrl(id: string, url: string) {
    try { return (await this.rest<Project[]>(`projects?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ repo_url: url }) })).length > 0 }
    catch (e) { if (e instanceof HttpError && e.code === 'storage') throw new HttpError(503, 'repo_unavailable', 'Repo links are not switched on yet (the database needs migration 006).'); throw e }
  }
  async setOnboarding(id: string, state: OnboardingState) {
    try { return (await this.rest<Project[]>(`projects?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ onboarding: state }) })).length > 0 }
    catch (e) { if (e instanceof HttpError && e.code === 'storage') throw new HttpError(503, 'onboarding_unavailable', 'Setup progress is not switched on yet (the database needs migration 009).'); throw e }
  }
  private async ghPatch(id: string, filter: string, body: Record<string, unknown>) {
    try { return (await this.rest<Project[]>(`projects?id=eq.${encodeURIComponent(id)}${filter}`, { method: 'PATCH', body: JSON.stringify(body) })).length > 0 }
    catch (e) { if (e instanceof HttpError && e.code === 'storage') throw new HttpError(503, 'github_unavailable', 'Connecting GitHub is not switched on yet (the database needs migration 010).'); throw e }
  }
  beginGithubConnect(id: string, nonce: string) { return this.ghPatch(id, '', { github_connect_nonce: nonce }) }
  takeGithubNonce(id: string, nonce: string) { return this.ghPatch(id, `&github_connect_nonce=eq.${encodeURIComponent(nonce)}`, { github_connect_nonce: null }) }
  setGithubInstallation(id: string, installationId: string | null) { return this.ghPatch(id, '', { github_installation_id: installationId }) }
  async addWaitlist(e: WaitlistEntry) {
    try {
      const rows = await this.rest<unknown[]>('waitlist?on_conflict=email_key', { method: 'POST', body: JSON.stringify(e), headers: { Prefer: 'return=representation,resolution=ignore-duplicates' } })
      return rows.length > 0 ? 'created' as const : 'duplicate' as const
    } catch (err) {
      if (err instanceof ConflictError) return 'duplicate' as const
      if (err instanceof HttpError && err.code === 'storage') throw new HttpError(503, 'waitlist_unavailable', 'The list is not switched on yet (the database needs migration 007).')
      throw err
    }
  }
  members(project: string) { return this.rest<Member[]>(`members?project_id=eq.${encodeURIComponent(project)}&select=*&order=created_at.asc&limit=200`) }
  async member(project: string, name: string) { return (await this.rest<Member[]>(`members?project_id=eq.${encodeURIComponent(project)}&name_key=eq.${encodeURIComponent(name.toLowerCase())}&select=*`))[0] ?? null }
  async insertMember(m: Member) { try { await this.rest('members', { method: 'POST', body: JSON.stringify(m) }); return true } catch (e) { if (e instanceof ConflictError) return false; throw e } }
  async patchMember(id: string, patch: Partial<Member>, guard: Guard) {
    const g = Object.entries(guard).map(([k, v]) => (v === null ? `${k}=is.null` : `${k}=eq.${encodeURIComponent(String(v))}`)).join('&')
    return (await this.rest<Member[]>(`members?id=eq.${encodeURIComponent(id)}${g ? '&' + g : ''}`, { method: 'PATCH', body: JSON.stringify(patch) }))[0] ?? null
  }
  async memberById(id: string) { return (await this.rest<Member[]>(`members?id=eq.${encodeURIComponent(id)}&select=*`))[0] ?? null }
  async memberByEmail(project: string, email: string) {
    try { return (await this.rest<Member[]>(`members?project_id=eq.${encodeURIComponent(project)}&email=eq.${encodeURIComponent(email.toLowerCase())}&select=*`))[0] ?? null }
    catch (e) { throw this.accountsOff(e) }
  }
  async deleteMember(id: string) { return (await this.rest<Member[]>(`members?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' })).length > 0 }
  async wipeSpace(p: string) {
    const q = `project_id=eq.${encodeURIComponent(p)}`
    const old = (await this.tasks(p)).map(t => t.task_id); for (let i = 0; i < old.length; i += 50) await this.rest(`branch_commits?task_id=in.(${old.slice(i, i + 50).map(encodeURIComponent).join(',')})`, { method: 'DELETE' })
    for (const t of ['space_rows', 'reports', 'job_messages', 'agents', 'runs', 'handover_notes', 'owner_caps', 'task_events']) await this.rest(`${t}?${q}`, { method: 'DELETE' })
    await this.maps(`code_maps?${q}`, null, { method: 'DELETE' })
    try { await this.chats(`talks?${q}`, { method: 'DELETE' }) } catch (e) { if (!(e instanceof HttpError && e.code === 'chats_unavailable')) throw e }
    await this.rest(`invites?team=eq.${encodeURIComponent(p)}`, { method: 'DELETE' }); await this.rest(`projects?id=eq.${encodeURIComponent(p)}`, { method: 'PATCH', body: JSON.stringify({ repo_url: null, github_installation_id: null }) })
  }
  private accountsOff(e: unknown) { return e instanceof HttpError && e.code === 'storage' ? new HttpError(503, 'accounts_unavailable', 'Email accounts are not switched on yet (the database needs migrations 011 and 012).') : e }
  private async acc<T>(path: string, init?: RequestInit) { try { return await this.rest<T>(path, init) } catch (e) { throw this.accountsOff(e) } }
  private gq(guard: Guard) { return Object.entries(guard).map(([k, v]) => (v === null ? `${k}=is.null` : `${k}=eq.${encodeURIComponent(String(v))}`)).join('&') }
  async insertMailTest(team: string, member: string) { await this.acc('mail_tests', { method: 'POST', body: JSON.stringify({ team, member }) }) }
  async mailTestCount(member: string, since: string) { return (await this.acc<Array<{ id: string }>>(`mail_tests?member=eq.${encodeURIComponent(member)}&created_at=gte.${encodeURIComponent(since)}&select=id&limit=20`)).length }
  async insertOtp(o: OtpRow) { await this.acc('otp_codes', { method: 'POST', body: JSON.stringify(o) }) }
  async otp(id: string) { return (await this.acc<OtpRow[]>(`otp_codes?id=eq.${encodeURIComponent(id)}&select=*`))[0] ?? null }
  async patchOtp(id: string, patch: Partial<OtpRow>, guard: Guard) { return (await this.acc<OtpRow[]>(`otp_codes?id=eq.${encodeURIComponent(id)}&${this.gq(guard)}`, { method: 'PATCH', body: JSON.stringify(patch) }))[0] ?? null }
  async otpCount(by: { subject: string } | { email: string }, since: string) {
    const col = 'subject' in by ? `subject=eq.${encodeURIComponent(by.subject)}` : `email=eq.${encodeURIComponent(by.email)}`
    return (await this.acc<Array<{ id: string }>>(`otp_codes?${col}&created_at=gte.${encodeURIComponent(since)}&select=id&limit=50`)).length
  }
  async insertInvite(i: InviteRow) { await this.acc('invites', { method: 'POST', body: JSON.stringify(i) }) }
  async inviteByHash(h: string) { return (await this.acc<InviteRow[]>(`invites?token_hash=eq.${encodeURIComponent(h)}&select=*`))[0] ?? null }
  invites(team: string) { return this.acc<InviteRow[]>(`invites?team=eq.${encodeURIComponent(team)}&select=*&order=created_at.desc&limit=200`) }
  async patchInvite(id: string, patch: Partial<InviteRow>, guard: Guard) { return (await this.acc<InviteRow[]>(`invites?id=eq.${encodeURIComponent(id)}&${this.gq(guard)}`, { method: 'PATCH', body: JSON.stringify(patch) }))[0] ?? null }
  async insertTransfer(t: TransferRow) { await this.acc('admin_transfers', { method: 'POST', body: JSON.stringify(t) }) }
  transfers(team: string) { return this.acc<TransferRow[]>(`admin_transfers?team=eq.${encodeURIComponent(team)}&select=*&order=created_at.desc&limit=50`) }
  async patchTransfer(id: string, patch: Partial<TransferRow>, guard: Guard) { return (await this.acc<TransferRow[]>(`admin_transfers?id=eq.${encodeURIComponent(id)}&${this.gq(guard)}`, { method: 'PATCH', body: JSON.stringify(patch) }))[0] ?? null }
  runs(project?: string) { return this.rest<Run[]>(`runs?select=*${project === undefined ? '' : `&project_id=eq.${encodeURIComponent(project)}`}&order=started_at.desc&limit=500`) }
  async insertRun(r: Run) { await this.rest('runs', { method: 'POST', body: JSON.stringify(r) }) }
  async patchRun(id: string, patch: Partial<Run>, guard: RunGuard) {
    const g = Object.entries(guard).map(([k, v]) => (v === null ? `${k}=is.null` : `${k}=eq.${encodeURIComponent(String(v))}`)).join('&')
    const rows = await this.rest<Run[]>(`runs?task_id=eq.${encodeURIComponent(id)}&${g}`, { method: 'PATCH', body: JSON.stringify(patch) })
    return rows[0] ?? null
  }
  async putCommit(c: Commit) { await this.rest('branch_commits?on_conflict=task_id', { method: 'POST', body: JSON.stringify(c), headers: { Prefer: 'return=representation,resolution=merge-duplicates' } }) }
  async getCommit(id: string) { return (await this.rest<Commit[]>(`branch_commits?task_id=eq.${encodeURIComponent(id)}&select=*`))[0] ?? null }
  async insertNote(n: HandoverNote) { await this.rest('handover_notes', { method: 'POST', body: JSON.stringify(n) }) }
  async lastLedger(project?: string) { return (await this.rest<LedgerRow[]>(`ledger?select=*${project === undefined ? '' : `&project_id=eq.${encodeURIComponent(project)}`}&order=seq.desc&limit=1`))[0] ?? null }
  async insertLedger(r: LedgerRow) { await this.rest('ledger', { method: 'POST', body: JSON.stringify(r) }) }
  /** Page by page: the storage answers at most 1000 rows at a time, and a ledger check over only some of the rows would be worthless. */
  async allLedger() {
    const out: LedgerRow[] = []
    for (;;) {
      const page = await this.rest<LedgerRow[]>(`ledger?select=*&seq=gt.${out[out.length - 1]?.seq ?? 0}&order=seq.asc&limit=1000`)
      if (!page.length) return out
      out.push(...page)
    }
  }
  ledgerTail(project: string, n: number) { return this.rest<LedgerRow[]>(`ledger?project_id=eq.${encodeURIComponent(project)}&select=*&order=seq.desc&limit=${n}`) }
  async erasedLedger() { try { return await this.rest<ErasedLink[]>('ledger_erased?select=seq,prev_hash,hash,project_id&order=seq.asc&limit=1000') } catch { return [] } } // the table exists only after migration 008
  async erasedMaxSeq() { try { return (await this.rest<Array<{ seq: number }>>('ledger_erased?select=seq&order=seq.desc&limit=1'))[0]?.seq ?? 0 } catch { return 0 } }
  async credits(team: string) { return (await this.rest<TeamCredits[]>(`team_credits?team_id=eq.${encodeURIComponent(team)}&select=*`))[0] ?? null }
  async openCredits(team: string, credits: number) { await this.rest('team_credits?on_conflict=team_id', { method: 'POST', body: JSON.stringify({ team_id: team, credits }), headers: { Prefer: 'return=representation,resolution=ignore-duplicates' } }) }
  private async jobsRest<T>(path: string, init?: RequestInit): Promise<T> {
    try { return await this.rest<T>(path, init) }
    catch (e) {
      const why = e instanceof HttpError ? e.extra?.reason : null
      if (why === 'schema_missing' || why === 'bad_request') throw new HttpError(503, 'jobs_unavailable', 'This part of Aurora is not switched on yet (the database needs migration 013).')
      throw e
    }
  }
  async swapSettings(id: string, settings: ProjectSettings, rev: number | null) { return (await this.jobsRest<Project[]>(`projects?id=eq.${encodeURIComponent(id)}&settings->>rev=${rev === null ? 'is.null' : `eq.${rev}`}`, { method: 'PATCH', body: JSON.stringify({ settings }) }))[0] ?? false }
  async patchProject(id: string, patch: { name?: string; solo?: boolean; settings?: ProjectSettings }) {
    try { return (await this.jobsRest<Project[]>(`projects?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }))[0] ?? null }
    catch (e) { if (e instanceof ConflictError) return null; throw e }
  }
  // Addresses are always stored in lower case (emailOf), so an exact match is enough.
  membersByEmail(email: string) { return this.jobsRest<Member[]>(`members?email=eq.${encodeURIComponent(email.toLowerCase())}&select=*&order=created_at.desc&limit=20`) }
  agents(project: string) { return this.jobsRest<AgentRow[]>(`agents?project_id=eq.${encodeURIComponent(project)}&select=*&order=created_at.asc&limit=200`) }
  async agent(id: string) { return (await this.jobsRest<AgentRow[]>(`agents?id=eq.${encodeURIComponent(id)}&select=*`))[0] ?? null }
  async insertAgent(a: AgentRow) { await this.jobsRest('agents', { method: 'POST', body: JSON.stringify(a) }) }
  async patchAgent(id: string, patch: Partial<AgentRow>) { await this.jobsRest(`agents?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }) }
  async deleteAgent(id: string) { await this.jobsRest(`agents?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' }) }
  async patchCard(id: string, change: (c: Card, t: Task) => Card | null) {
    for (let i = 0; i < 8; i++) {
      const t = await this.task(id); if (!t?.card) return null
      const rev = t.card.rev, next = change(structuredClone(t.card), t); if (!next) return t
      const rows = await this.jobsRest<Task[]>(`task_events?task_id=eq.${encodeURIComponent(id)}&card->>rev=eq.${rev}`, { method: 'PATCH', body: JSON.stringify({ card: { ...next, rev: rev + 1 } }) })
      if (rows.length) return rows[0]
    }
    throw new HttpError(409, 'busy', 'Someone else changed this job at the same moment. Try again.')
  }
  private async space<T>(path: string, init?: RequestInit) { try { return await this.rest<T>(path, init) } catch (e) { if (storageReason(e) === 'schema_missing') throw new HttpError(503, 'space_unavailable', 'Projects and the workspace are not switched on yet (the database needs migration 014).'); throw e } }
  async rows(project: string, kinds: RowKind[]) {
    // The chat is read by itself: however long it gets, it can never push a project, a note or a repeating job out of the answer.
    const get = async (k: RowKind[], limit: number) => (k.length ? (await this.space<SpaceRow[]>(`space_rows?project_id=eq.${encodeURIComponent(project)}&kind=in.(${k.join(',')})&select=*&order=updated_at.desc&limit=${limit}`)).reverse() : [])
    try { return (await Promise.all([get(kinds.filter(k => k !== 'chat'), 1000), get(kinds.filter(k => k === 'chat'), 200)])).flat() }
    catch (e) { if (e instanceof HttpError && e.code === 'space_unavailable') return []; throw e }
  }
  /** Before migration 016 there is no map: reading finds nothing, and writing is skipped so the helper's other calls go on. */
  private async maps<T>(path: string, none: T, init?: RequestInit): Promise<T> { try { return await this.rest<T>(path, init) } catch (e) { if (storageReason(e) === 'schema_missing') return none; throw e } }
  async refunds(project: string) { try { return await this.rest<RefundRow[]>(`refund_requests?project_id=eq.${encodeURIComponent(project)}&select=*&order=created_at.desc&limit=100`) } catch (e) { if (storageReason(e) === 'schema_missing') return []; throw e } }
  async insertRefund(r: RefundRow) { try { await this.rest('refund_requests', { method: 'POST', body: JSON.stringify(r) }) } catch (e) { if (storageReason(e) === 'schema_missing') throw new HttpError(503, 'refunds_unavailable', 'This form is not switched on yet (the database needs migration 017). Write to singularity.dev.inc@gmail.com and we answer there. Your rights are the same.'); throw e } }
  async patchRefund(id: string, patch: Pick<RefundRow, 'state' | 'answer' | 'updated_at'>) { return (await this.rest<RefundRow[]>(`refund_requests?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }))[0] ?? null }
  // The admin page (migration 018). Before it exists: signing in goes on without a line, settings read as none, and the page says what is missing.
  private async adm<T>(path: string, init?: RequestInit) { try { return await this.rest<T>(path, init) } catch (e) { if (['schema_missing', 'bad_request'].includes(storageReason(e))) throw new HttpError(503, 'admin_unavailable', 'The admin page is not switched on yet (the database needs migration 018).'); throw e } }
  async noteSignIn(s: Omit<SignIn, 'id' | 'at'>) {
    await this.adm('sign_ins?select=id', { method: 'POST', body: JSON.stringify(s) })
    await this.adm(`sign_ins?at=lt.${encodeURIComponent(new Date(Date.now() - 90 * 86_400_000).toISOString())}&select=id`, { method: 'DELETE' })
  }
  async appSettings() { try { return await this.adm<AppSetting[]>('app_settings?select=*') } catch (e) { if (e instanceof HttpError && e.code === 'admin_unavailable') return []; throw e } }
  async putAppSetting(s: Omit<AppSetting, 'updated_at'>) { await this.adm('app_settings?on_conflict=name', { method: 'POST', body: JSON.stringify({ ...s, updated_at: new Date().toISOString() }), headers: { Prefer: 'return=representation,resolution=merge-duplicates' } }) }
  async dropAppSetting(name: string) { await this.adm(`app_settings?name=eq.${encodeURIComponent(name)}`, { method: 'DELETE' }) }
  async noteAdmin(who: string, what: string) { await this.adm('admin_log', { method: 'POST', body: JSON.stringify({ who, what }) }) }
  async everything(): Promise<Everything> {
    const n = `&limit=${LIST}`
    const [members, projects, jobs, credits, agents, signIns, refunds, waitlist, log] = await Promise.all([
      this.adm<Everything['members']>(`members?select=id,project_id,name,role,email,email_verified_at,created_at,blocked_at,locked_until,seen&order=created_at.desc${n}`),
      this.adm<Everything['projects']>(`projects?select=id,name,solo,created_at,repo_url&order=created_at.desc${n}`),
      this.adm<Everything['jobs']>(`task_events?task_kind=eq.job&select=task_id,project_id,owner,status,outcome,ready_state,started_at,finished_at&order=proposed_at.desc.nullslast${n}`),
      this.adm<TeamCredits[]>(`team_credits?select=*&order=updated_at.desc${n}`), this.adm<Everything['agents']>(`agents?select=project_id,member_id,tool,last_seen_at&order=created_at.desc${n}`),
      this.adm<SignIn[]>(`sign_ins?select=*&order=at.desc${n}`), this.adm<RefundRow[]>(`refund_requests?select=*&order=created_at.desc${n}`),
      this.adm<Everything['waitlist']>(`waitlist?select=email,team_size,answer,created_at&order=created_at.desc${n}`), this.adm<Everything['log']>('admin_log?select=*&order=at.desc&limit=200')])
    return { members, projects, jobs, credits, agents, signIns, refunds, waitlist, log }
  }
  async map(id: string) { return (await this.maps<CodeMap[]>(`code_maps?id=eq.${encodeURIComponent(id)}&select=*`, []))[0] ?? null }
  mapSums(project: string) { return this.maps<Array<Omit<CodeMap, 'data'>>>(`code_maps?project_id=eq.${encodeURIComponent(project)}&select=id,project_id,repo_id,sum,updated_at`, []) }
  async putMap(m: CodeMap) { await this.maps<unknown>('code_maps?on_conflict=id&select=id', null, { method: 'POST', body: JSON.stringify(m), headers: { Prefer: 'return=representation,resolution=merge-duplicates' } }) }
  async dropMap(id: string) { await this.maps(`code_maps?id=eq.${encodeURIComponent(id)}`, null, { method: 'DELETE' }) }
  private async chats<T>(path: string, init?: RequestInit) { try { return await this.rest<T>(path, init) } catch (e) { if (storageReason(e) === 'schema_missing') throw new HttpError(503, 'chats_unavailable', 'Saved chats are not switched on yet (the database needs migration 015).'); throw e } }
  async talks(member: string) { try { return await this.chats<Talk[]>(`talks?member_id=eq.${encodeURIComponent(member)}&select=*&order=updated_at.desc&limit=500`) } catch (e) { if (e instanceof HttpError && e.code === 'chats_unavailable') return []; throw e } }
  async talk(id: string) { return (await this.chats<Talk[]>(`talks?id=eq.${encodeURIComponent(id)}&select=*`))[0] ?? null }
  async insertTalk(t: Talk) { await this.chats('talks', { method: 'POST', body: JSON.stringify(t) }) }
  async patchTalk(id: string, patch: Partial<Talk>) { await this.chats(`talks?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }) }
  async dropTalk(id: string) { await this.chats(`talks?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' }) }
  talkLines(talk: string) { return this.chats<TalkLine[]>(`talk_lines?talk_id=eq.${encodeURIComponent(talk)}&select=*&order=created_at.asc&limit=500`) }
  async insertTalkLines(l: TalkLine[]) { await this.chats('talk_lines', { method: 'POST', body: JSON.stringify(l) }) }
  async findTalkLines(talks: string[], word: string) {
    // The word is only ever a pattern between two stars: signs that mean something to the database are taken out first.
    const w = word.replace(/[*%_\\"(),]/g, ' ').trim(); if (!talks.length || !w) return []
    const all: TalkLine[] = []; for (let i = 0; i < talks.length; i += 60) all.push(...await this.chats<TalkLine[]>(`talk_lines?talk_id=in.(${talks.slice(i, i + 60).map(encodeURIComponent).join(',')})&body=ilike.${encodeURIComponent(`*${w}*`)}&select=*&order=created_at.desc&limit=200`)); return all
  }
  async repeatTeams() { try { return [...new Set((await this.space<SpaceRow[]>('space_rows?kind=eq.repeat&select=project_id&limit=1000')).map(r => r.project_id))] } catch { return [] } }
  async row(id: string) { return (await this.space<SpaceRow[]>(`space_rows?id=eq.${encodeURIComponent(id)}&select=*`))[0] ?? null }
  async putRow(r: Omit<SpaceRow, 'rev' | 'updated_at'>) { await this.space('space_rows?on_conflict=id', { method: 'POST', body: JSON.stringify({ ...r, updated_at: new Date().toISOString() }), headers: { Prefer: 'return=representation,resolution=merge-duplicates' } }) }
  async changeRow(id: string, change: (d: Record<string, any>) => Record<string, any> | null) {
    for (let i = 0; i < 8; i++) {
      const r = await this.row(id); if (!r) return null
      const data = change(structuredClone(r.data)); if (!data) return r
      const done = await this.space<SpaceRow[]>(`space_rows?id=eq.${encodeURIComponent(id)}&rev=eq.${r.rev}`, { method: 'PATCH', body: JSON.stringify({ data, rev: r.rev + 1, updated_at: new Date().toISOString() }) })
      if (done.length) return done[0]
    }
    throw new HttpError(409, 'busy', 'Someone else changed this at the same moment. Try again.')
  }
  async dropRow(id: string) { await this.space(`space_rows?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' }) }
  async deleteDraft(id: string) { return (await this.rest<Task[]>(`task_events?task_id=eq.${encodeURIComponent(id)}&status=eq.proposed`, { method: 'DELETE' })).length > 0 }
  async messages(project: string) { return (await this.jobsRest<JobMessage[]>(`job_messages?project_id=eq.${encodeURIComponent(project)}&select=*&order=created_at.desc&limit=500`)).reverse() }
  async insertMessage(m: JobMessage) { await this.jobsRest('job_messages', { method: 'POST', body: JSON.stringify(m) }) }
  async reports(project: string) { return (await this.jobsRest<ReportRow[]>(`reports?project_id=eq.${encodeURIComponent(project)}&select=*&order=created_at.desc&limit=100`)).reverse() }
  async insertReport(r: ReportRow) { await this.jobsRest('reports', { method: 'POST', body: JSON.stringify(r) }) }
  async reserveCredits(team: string, n: number) {
    if (!Number.isInteger(n) || n < 0) return false
    for (let i = 0; i < 8; i++) {
      const c = await this.credits(team); if (!c || c.credits < n) return false
      const rows = await this.rest<TeamCredits[]>(`team_credits?team_id=eq.${encodeURIComponent(team)}&credits=eq.${c.credits}`, { method: 'PATCH', body: JSON.stringify({ credits: c.credits - n, updated_at: new Date().toISOString() }) })
      if (rows.length) return true
    }
    return false
  }
  async releaseCredits(team: string, n: number) {
    for (let i = 0; i < 8; i++) {
      const c = await this.credits(team); if (!c) return
      const rows = await this.rest<TeamCredits[]>(`team_credits?team_id=eq.${encodeURIComponent(team)}&credits=eq.${c.credits}`, { method: 'PATCH', body: JSON.stringify({ credits: c.credits + n, updated_at: new Date().toISOString() }) })
      if (rows.length) return
    }
  }
  async applyStripeEvent(e: StripeEffect) { return this.rest<{ applied: boolean; ledgered: boolean }>('rpc/apply_stripe_event', { method: 'POST', body: JSON.stringify({ p: e }) }) }
  async markEventLedgered(id: string, seq: number) { await this.rest(`stripe_events?event_id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ ledger_seq: seq }) }) }
  async lastStripeEvent() { return (await this.rest<StripeEventRow[]>('stripe_events?select=*&order=received_at.desc&limit=1'))[0] ?? null }
  async customer(team: string) { return (await this.rest<StripeCustomer[]>(`stripe_customers?team_id=eq.${encodeURIComponent(team)}&select=*`))[0] ?? null }
  async customerByStripeId(id: string) { return (await this.rest<StripeCustomer[]>(`stripe_customers?customer_id=eq.${encodeURIComponent(id)}&select=*`))[0] ?? null }
  async probe(table: string, column: string) {
    try { await this.rest(`${encodeURIComponent(table)}?select=${encodeURIComponent(column)}&limit=1`); return 'ok' as const }
    catch (e) { const r = storageReason(e); return r === 'schema_missing' || r === 'bad_request' ? 'missing' as const : 'error' as const }
  }
  async putCustomer(c: StripeCustomer) { await this.rest('stripe_customers?on_conflict=team_id', { method: 'POST', body: JSON.stringify(c), headers: { Prefer: 'return=representation,resolution=merge-duplicates' } }) }
}

let current: Store | null = null
const pair = (url: string | undefined, key: string | undefined) => { const u = url?.trim().replace(/\/+$/, ''), k = key?.trim(); return u && k ? { url: u, key: k } : null }
/** The new database counts only when its address AND its key are there, so a half-finished move never leaves Aurora without storage. */
const moved = () => pair(process.env.AURORA_DB_URL, process.env.AURORA_DB_KEY)
const supa = () => moved() ?? pair(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY)
export const onNewDatabase = () => !!moved()
/** Real deployments (Vercel production) never fall back to memory: each serverless instance has its own memory, so a team created on one
 *  instance would not exist on the next. Memory mode is for local runs and tests only. */
export const memoryAllowed = () => process.env.VERCEL_ENV !== 'production'
export function getStore(): Store {
  if (!current) {
    const s = supa()
    if (s) current = new SupabaseStore(s.url, s.key)
    else if (memoryAllowed()) current = new MemoryStore()
    else throw new HttpError(503, 'storage_unavailable', 'Storage is not connected. Nothing you enter can be saved.')
  }
  return current
}
/** 'supabase' | 'memory' | 'missing' (production without Supabase settings). Never throws. */
export const storeKind = (): 'supabase' | 'memory' | 'missing' => (supa() ? 'supabase' : memoryAllowed() ? 'memory' : 'missing')
export function resetStoreForTests() { current = null }
