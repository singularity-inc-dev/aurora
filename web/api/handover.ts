import { HttpError, bodyOf, q1, route, str } from './_lib/http.js'
import { requireMember } from './_lib/auth.js'
import { appendLedger } from './_lib/ledger.js'
import { CENTS_PER_CREDIT, checkBranches, checkBudget, checkClaims, type Refusal } from './_lib/rules.js'
import { getStore } from './_lib/store.js'
import { normalizeClaim } from './_lib/core/index.js'
import { projectOf, type Task } from './_lib/types.js'
import { jobRoute } from './_lib/jobroute.js'
import { taskView } from './_lib/view.js'
import { openCredits } from './_lib/billing/credits.js'


export default route(['GET', 'POST', 'PUT'], async req => {
  const store = getStore()
  const me = await requireMember(req) // every call is a signed-in member; the project and the owner both come from the token
  const o = me.owner
  const action = q1(req.query.action)
  if (action) return jobRoute(action, req, me)
  if (req.method === 'GET') {
    const [tasks, cap] = await Promise.all([store.tasks(me.projectId), store.cap(me.projectId, o)])
    return { body: { tasks: tasks.filter(t => t.owner === o && t.status === 'proposed').map(taskView), cap: cap && { capCents: cap.cap_cents, spentCents: cap.spent_cents }, centsPerCredit: CENTS_PER_CREDIT } }
  }
  const b = bodyOf(req)
  if (b.owner !== undefined && String(b.owner).toLowerCase() !== o) throw new HttpError(403, 'not_owner', `You are signed in as ${me.name}, so you cannot hand over ${String(b.owner)}'s work.`)
  if (req.method === 'PUT') {
    // A member proposes a task of their own: title, the files it will change, a cent estimate.
    const title = str(b.title, 80)
    const claims = (Array.isArray(b.claims) ? b.claims : typeof b.claims === 'string' ? b.claims.split(/[\s,]+/) : []).filter((x): x is string => typeof x === 'string' && !!x.trim()).slice(0, 10)
    const norm = claims.map(c => normalizeClaim(c))
    const est = Number.isInteger(b.estCents) ? (b.estCents as number) : NaN
    const doneWhen = str(b.doneWhen, 500)
    if (!title || !claims.length || norm.some(c => !c) || !(est >= 10 && est <= 5000)) throw new HttpError(400, 'bad_task', 'Give a title, one or more file paths (like src/invoices), and a cost estimate between 10 and 5000 cents.')
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'task'
    const t: Task = { ...(doneWhen ? { done_when: doneWhen } : {}), task_id: `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, project_id: me.projectId, owner: o, agent: 'own', task_kind: 'feature', title, branch: `feat/${slug}`, claims: norm as string[], est_cents: est, status: 'proposed',
      proposed_at: new Date().toISOString(), approved_at: null, started_at: null, finished_at: null, checks_result: null, outcome: null, reject_reason: null, handed_off_to: null, head_sha: null, branch_head: null, pr_ref: null, merged_at: null, ready_state: null, evidence: null, agent_note: null, acceptance: [] }
    await store.insertTask(t)
    await appendLedger(store, { who: me.name, what: `Proposed the task "${title}"`, allowed_by: me.name, model: 'none', kind: 'manual', project_id: me.projectId })
    return { status: 201, body: { task: taskView(t) } }
  }
  const ids = Array.isArray(b.taskIds) ? b.taskIds.filter((x): x is string => typeof x === 'string') : []
  if (!ids.length || ids.length > 10) throw new HttpError(400, 'no_tasks', 'Pick between 1 and 10 tasks to hand over.')
  const away = str(b.away, 60) ?? 'Custom'
  const allowed = str(b.allowedBranches, 200) ?? 'feat/*'
  const report = str(b.reportBack, 200) ?? 'Mon 09:00, on the Home page'

  const [all, cap] = await Promise.all([store.tasks(me.projectId), store.cap(me.projectId, o)])
  if (!cap) throw new HttpError(404, 'no_cap', 'No credit cap is set for this owner.')
  const selected = ids.map(id => all.find(t => t.task_id === id))
  if (selected.some(t => !t || t.owner !== o || t.status !== 'proposed')) throw new HttpError(409, 'bad_tasks', 'Some of those tasks are not yours or are no longer open for handover.')
  const sel = selected as NonNullable<(typeof selected)[number]>[]

  // Trust rules, in the order a person would hit them. A refusal is itself written to the ledger.
  const refusal: Refusal | null =
    checkClaims(sel, all, o) ?? checkBranches(sel, allowed) ?? checkBudget(cap, b.capCents, sel.reduce((s, t) => s + t.est_cents, 0))
  if (refusal) {
    try { await appendLedger(store, { who: 'Hardy', what: `Refused a handover: ${refusal.code.replace(/_/g, ' ')}${refusal.code === 'claims_overlap' ? `. ${refusal.message}` : ''}`, allowed_by: 'Team rule', model: 'none', kind: 'blocked', project_id: me.projectId }) } catch { /* best effort */ }
    throw new HttpError(422, refusal.code, refusal.message, refusal.conflicts ? { conflicts: refusal.conflicts } : undefined)
  }

  // Reserve the money first, in one compare-and-swap, so two handovers at once cannot both fit under the cap.
  const est = sel.reduce((n, t) => n + t.est_cents, 0)
  if (!(await store.reserveSpend(me.projectId, o, est))) {
    try { await appendLedger(store, { who: 'Hardy', what: 'Refused a handover: over owner cap', allowed_by: 'Team rule', model: 'none', kind: 'blocked', project_id: me.projectId }) } catch { /* best effort */ }
    throw new HttpError(422, 'over_owner_cap', `Another handover just used the budget: ${est}¢ no longer fits under your owner limit.`)
  }
  // Credits are real: the handover takes them from the team balance (one compare-and-swap) and is refused when they run out.
  await openCredits(store, me.projectId)
  const needCredits = Math.ceil(est / CENTS_PER_CREDIT)
  if (!(await store.reserveCredits(me.projectId, needCredits))) {
    await store.releaseSpend(me.projectId, o, est)
    const have = (await store.credits(me.projectId))?.credits ?? 0
    try { await appendLedger(store, { who: 'Hardy', what: 'Refused a handover: not enough team credits', allowed_by: 'Team rule', model: 'none', kind: 'blocked', project_id: me.projectId }) } catch { /* best effort */ }
    throw new HttpError(422, 'no_credits', `The team has ${have} credits and this handover needs ${needCredits}. Buy credits on the Credits screen.`, { have, need: needCredits })
  }
  const nowMs = Date.now(), now = new Date(nowMs).toISOString()
  const noteId = `n-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  const taskMinutes = Math.max(5, parseInt(String(b.taskMinutes ?? 60), 10) || 60)
  // Who does the work: Hardy's built-in Gemini worker, or the owner's own agent (polls /api/agent/next).
  const worker: 'gemini' | 'agent' = (b.worker ?? process.env.DEFAULT_WORKER) === 'agent' ? 'agent' : 'gemini'
  const idle = Math.min(120, Math.max(1, parseInt(String(b.idleMinutes ?? process.env.AGENT_IDLE_MINUTES ?? 15), 10) || 15))
  const moved: string[] = []
  for (const t of sel) {
    // Compare-and-swap: a task already handed over by another request is skipped, never done twice.
    const done = await store.patchTask(t.task_id, { status: 'handed_over', approved_at: now, started_at: now }, { status: 'proposed' })
    if (!done) continue
    moved.push(done.task_id)
    await store.insertRun({ project_id: me.projectId, task_id: t.task_id, note_id: noteId, owner: o, state: 'running', started_at: now, last_step_at: now, window_end: new Date(nowMs + 8 * 3_600_000).toISOString(), handover_cap_cents: b.capCents as number, task_cap_cents: t.est_cents, task_spent_cents: 0, task_minutes: taskMinutes, step_timeout_minutes: worker === 'agent' ? idle : 60, retries: 0, max_retries: 1, step_count: 0, ticket_done: false, blocked_reason: null, ...(worker === 'agent' ? { worker } : {}) })
  }
  const skipped = sel.filter(t => !moved.includes(t.task_id)).reduce((n, t) => n + t.est_cents, 0)
  if (skipped) { await store.releaseSpend(me.projectId, o, skipped); await store.releaseCredits(me.projectId, needCredits - Math.ceil((est - skipped) / CENTS_PER_CREDIT)) }
  const spent = est - skipped
  await store.insertNote({ project_id: me.projectId, id: noteId, owner: o, away_label: away, task_ids: moved, cap_cents: b.capCents as number, allowed_branches: allowed, report_back: report, created_at: now })
  const row = await appendLedger(store, { who: me.name, what: `Handed over ${moved.length} task${moved.length === 1 ? '' : 's'} (${away})`, allowed_by: me.name, model: 'none', kind: 'handovers', project_id: me.projectId })
  return { status: 201, body: { handedOver: moved, reservedCents: spent, ledgerSeq: row.seq, message: worker === 'agent' ? 'Handed over. Your own agent picks the note up with GET /api/agent/next; Hardy stops it if it goes quiet, and nothing merges until you approve.' : 'Handed over. Your agent starts on the next tick, and nothing merges until you approve it on the way back.' } }
})
