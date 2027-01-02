import type { Req } from './http.js'
import type { Principal } from './auth.js'
import { openCredits } from './billing/credits.js'
import { PACK_CENTS, PACK_CREDITS, SEAT_CENTS } from './billing/stripe.js'
import { invitesFor, transfersFor } from './accounts.js'
import { proofOf } from './core/index.js'
import { isStaff } from './admin.js'
import { loadApp } from './app.js'
import { modelReady } from './gemini.js'
import { appConfigured } from './githubapp.js'
import { repoSlug } from './github.js'
import { EFFORTS, MODELS } from './models.js'
import { FIRST, laneOf, liveOf, projectsFrom, viewId, type Repeat } from './space.js'
import { offersFor } from './next.js'
import { TOOL_NAME, TYPED, agentRate, hoursOf, queued } from './jobs.js'
import { CENTS_PER_CREDIT } from './rules.js'
import { mailReady } from './mailer.js'
import { keyView, ownKey, settingsOf, unseal } from './settings.js'
import { tourFor } from './tour.js'
import { talkView } from './talks.js'
import type { Store } from './store.js'
import { type AgentRow, type Card, type Run, type Task } from './types.js'

/** The ledger page shows this many lines; the check of the whole chain runs on /api/ledger. */
export const LEDGER_SHOWN = 300
/** Seen in the last two minutes = the helper is running (it asks for work every 20 seconds). */
const AWAKE_MS = 2 * 60_000
const cap = (s: string) => s.replace(/(^|[ '’.])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
export type JobState = 'draft' | 'queued' | 'working' | 'ready' | 'stuck' | 'approved' | 'declined'
const agentState = (a: AgentRow, busy: Set<string>, now: number): 'working' | 'ready' | 'offline' | 'new' => (!a.last_seen_at || now - Date.parse(a.last_seen_at) > AWAKE_MS ? (busy.has(a.id) && a.last_seen_at && now - Date.parse(a.last_seen_at) < 20 * 60_000 ? 'working' : a.last_seen_at ? 'offline' : 'new') : busy.has(a.id) ? 'working' : 'ready')

function jobView(t: Task & { card: Card }, run: Run | undefined, rate: number, agents: AgentRow[], names: Map<string, string>) {
  const c = t.card, spent = run ? Math.ceil(run.task_spent_cents / CENTS_PER_CREDIT) : 0
  const by = new Map<string, number>(); for (const s of c.steps) by.set(s.agent ?? '', (by.get(s.agent ?? '') ?? 0) + s.minutes)
  const state: JobState = t.outcome === 'accepted' ? 'approved' : t.outcome === 'rejected' ? 'declined' : t.status === 'handed_back' ? (t.ready_state === 'ready' ? 'ready' : 'stuck') : t.status === 'handed_over' ? 'working' : queued(t) ? 'queued' : 'draft'
  return {
    id: t.task_id, project: viewId(t), lane: laneOf(t), base: c.base ?? null, model: c.model ?? 'auto', effort: c.effort ?? 'auto', seen: c.files_seen ?? 0, pass: c.pass ?? null, repeat: c.repeat ?? null, owner: t.owner, title: t.title, branch: t.branch, state, by: c.by, ask: c.ask, outcome: c.outcome, asked: c.asked, guesses: c.guesses, left: c.left, word: c.word, risk: c.risk, question: c.question,
    checks: c.checks.map(k => ({ id: k.id, text: k.text, how: k.how, kind: k.kind, state: k.state, proof: k.proof })),
    steps: c.steps.map(s => ({ id: s.id, title: s.title, agent: s.agent, minutes: s.minutes, state: s.state, tries: s.tries, files: s.files, summary: s.summary, reason: s.reason, doneAt: s.done_at, model: s.model ?? null, effort: s.effort ?? null, why: s.why ?? null })),
    spend: [...[...by].map(([id, m]) => { const a = agents.find(x => x.id === id); return { who: a ? names.get(a.member_id) ?? '' : '', label: a ? `${cap(names.get(a.member_id) ?? 'Someone')}'s ${TOOL_NAME[a.tool]}` : 'No agent yet', credits: Math.max(1, Math.round(m * rate)) } }), { who: 'hardy', label: 'Hardy', credits: c.hardy_credits }],
    agentSpent: spent, cap: c.cap_credits, hours: hoursOf(c), endsAt: t.status === 'handed_over' ? run?.window_end ?? null : null, stopped: t.status === 'handed_back' && t.evidence?.[0]?.check === 'stopped' && t.outcome === null, writes: t.claims, reads: c.reads, claimedAt: Date.parse(c.queued_at ?? t.proposed_at ?? '') || 0, after: c.after, yields: c.yields, swap: c.swap,
    headSha: t.head_sha, reason: t.reject_reason, why: t.ready_state === 'blocked' ? t.evidence?.[0]?.detail ?? null : null, startedAt: t.started_at, finishedAt: t.finished_at,
  }
}

/** Everything the screens show, for one signed-in person. Drafts stay with the person who wrote them. */
export async function appState(store: Store, me: Principal, req: Req) {
  const now = Date.now()
  const [rows, project, members, agents, tasks, runs, reports, messages, ledger, opened, talks] = await Promise.all([
    store.rows(me.projectId, ['project', 'note', 'chat', 'live', 'here', 'repeat']), store.project(me.projectId), store.members(me.projectId), store.agents(me.projectId), store.tasks(me.projectId), store.runs(me.projectId), store.reports(me.projectId), store.messages(me.projectId), store.ledgerTail(me.projectId, LEDGER_SHOWN), openCredits(store, me.projectId), store.talks(me.memberId)])
  const mine = members.find(m => m.id === me.memberId)!, names = new Map(members.map(m => [m.id, m.name.toLowerCase()])), rate = agentRate(runs, tasks), credits = opened, s = settingsOf(project), admin = me.role === 'admin'
  const jobs = tasks.filter((t): t is Task & { card: Card } => !!t.card && (t.owner === me.owner || t.status !== 'proposed' || !!t.card.queued_at || t.card.pass?.to === me.owner))
  const busy = new Set(jobs.filter(t => t.status === 'handed_over').map(t => t.card.steps.find(x => x.state === 'working')?.agent ?? ''))
  const both = (t: Task & { card: Card }) => { const g = t.card.together; if (!g || g.state !== 'done' || t.outcome !== null) return null; const o = g.with.map(id => tasks.find(x => x.task_id === id)); return o.every(x => x && x.outcome === null && x.ready_state === 'ready') ? { result: g.result!, with: o.map(x => ({ id: x!.task_id, title: x!.title })), at: g.at } : null }
  const views = jobs.map(t => ({ ...jobView(t, runs.find(r => r.task_id === t.task_id), rate, agents, names), together: both(t), next: [] as Array<{ id: string; text: string; why: string; from: 'hardy' | 'agent' }> }))
  for (const o of offersFor(jobs, me.owner, mine.seen, now)) views.find(v => v.id === o.job)!.next = [o.offer]
  const month = new Date(now).toISOString().slice(0, 7), used = new Map<string, { who: string; label: string; credits: number }>()
  for (const j of views) if (j.startedAt?.startsWith(month)) {
    const add = (who: string, label: string, n: number) => { if (n > 0) used.set(who, { who, label, credits: (used.get(who)?.credits ?? 0) + n }) }
    add(j.owner, `${cap(j.owner)}'s agents`, j.agentSpent); add('hardy', 'Hardy', j.spend.find(x => x.who === 'hardy')!.credits)
  }
  const spaces = mine.email && mine.email_verified_at ? (await store.membersByEmail(mine.email)).filter(m => m.email_verified_at && m.project_id !== me.projectId) : []
  const app = await loadApp(store)
  return {
    projects: projectsFrom(project, rows).map(p => { const infos = agents.filter(a => viewId(a) === p.id && a.info?.branches?.length); return { id: p.id, name: p.name, about: p.about, repo: p.repo, connected: !!p.installation, base: p.base, main: p.base ?? infos[0]?.info?.base ?? null, colour: p.colour, branches: [...new Set(infos.flatMap(a => a.info!.branches!))] } }),
    ...liveOf(rows, me.owner, now), models: MODELS, efforts: [...EFFORTS],
    notes: rows.filter(r => r.kind === 'note').reverse().map(r => ({ id: r.id, project: String(r.data.project), title: String(r.data.title), body: String(r.data.body), by: String(r.data.by), at: String(r.data.at), rev: r.rev })),
    chat: rows.filter(r => r.kind === 'chat').slice(-200).map(r => ({ id: r.id, project: String(r.data.project), from: String(r.data.who), text: String(r.data.text), at: String(r.data.at) })),
    talks: talks.filter(t => t.project_id === me.projectId).map(talkView),
    repeats: rows.filter(r => r.kind === 'repeat').map(r => { const d = r.data as Repeat; return { id: r.id, project: d.project ?? FIRST, owner: d.owner, title: d.title, days: d.days, time: d.time, tz: d.tz, next: d.next, on: d.on, last: d.last, skipped: d.skipped } }),
    now: new Date(now).toISOString(), me: me.owner, admin, team: project?.solo ? null : project?.name ?? null, repo: repoSlug(project?.repo_url), github: { app: appConfigured(), connected: !!project?.github_installation_id },
    email: { address: mine.email ?? null, checked: !!mine.email_verified_at }, on: { mail: mailReady(), model: modelReady() || !!ownKey(project), stripe: !!process.env.STRIPE_SECRET_KEY?.trim() },
    hardyKey: keyView(project), staff: isStaff(mine), notice: app.notice, tour: tourFor(app, mine.seen, mine.created_at), suggest: mine.seen?.suggest !== false,
    spaces: await Promise.all(spaces.map(async m => { const p = await store.project(m.project_id); return { id: m.project_id, name: p?.solo ? 'Just you' : p?.name ?? 'A team' } })),
    people: members.map((m, i) => ({ id: m.name.toLowerCase(), member: m.id, name: m.name, role: m.role, colour: ((i % 4) + 1) as 1 | 2 | 3 | 4, email: admin || m.id === me.memberId ? m.email ?? null : null, checked: !!m.email_verified_at })),
    invites: admin ? await invitesFor(store, me.projectId, req) : [], transfers: await transfersFor(store, me),
    agents: agents.map(a => ({ id: a.id, project: viewId(a), live: !!a.live, owner: names.get(a.member_id) ?? '', tool: TOOL_NAME[a.tool], state: agentState(a, busy, now), shared: a.shared, seenAt: a.last_seen_at })),
    jobs: views, areas: s.areas.map(a => ({ path: a.path, owner: a.owner, project: a.repo ?? FIRST })), every: s.every, limits: s.limits, rules: s.rules,
    messages: messages.map(m => ({ id: m.id, job: m.task_id, from: m.who, text: m.body.replace(TYPED, ''), typed: m.body.startsWith(TYPED), at: m.created_at })),
    reports: reports.filter(r => jobs.some(t => t.task_id === r.task_id)).reverse().map(r => ({ id: r.id, job: r.task_id, title: r.title, step: r.step, lines: r.lines, sent: r.sent, at: r.created_at })),
    ledger: ledger.map(r => ({ seq: r.seq, at: r.ts, who: r.who, what: r.what, allowed: r.allowed_by, model: r.model, kind: r.kind, proof: proofOf(r.hash) })),
    channels: [
      { id: 'gmail' as const, name: 'Email', on: s.gmail.on, pdf: s.gmail.pdf, connected: mailReady(), to: "Each person's own address" },
      { id: 'discord' as const, name: 'Discord', on: s.discord.on, pdf: s.discord.pdf, connected: !!unseal(s.discord.secret), to: s.discord.secret ? 'Your Discord channel' : 'Not connected yet' },
      { id: 'slack' as const, name: 'Slack', on: s.slack.on, pdf: s.slack.pdf, connected: !!unseal(s.slack.secret), to: s.slack.channel ? `Channel ${s.slack.channel}` : 'Not connected yet' },
    ],
    credits: { left: credits?.credits ?? 0, seats: credits?.seats ?? 0, seatStatus: credits?.seat_status ?? null, used: [...used.values()] }, price: { seatCents: SEAT_CENTS, packCents: PACK_CENTS, packCredits: PACK_CREDITS },
  }
}
export type AppState = Awaited<ReturnType<typeof appState>>
