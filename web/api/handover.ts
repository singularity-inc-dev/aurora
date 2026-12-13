import { HttpError, bodyOf, q1, route, str } from './_lib/http.js'
import { requireOwner } from './_lib/auth.js'
import { appendLedger, ensureSeed } from './_lib/ledger.js'
import { CENTS_PER_CREDIT, checkBranches, checkBudget, checkClaims, type Refusal } from './_lib/rules.js'
import { getStore } from './_lib/store.js'
import { taskView } from './_lib/view.js'
import { TEAM_ID } from './_lib/billing/stripe.js'

const OWNERS = ['asha', 'tom', 'rui']
const owner = (v: unknown) => { const o = typeof v === 'string' ? v.toLowerCase() : ''; if (!OWNERS.includes(o)) throw new HttpError(400, 'bad_owner', 'Unknown owner.'); return o }

export default route(['GET', 'POST'], async req => {
  const store = getStore()
  if (req.method === 'GET') {
    const o = owner(q1(req.query.owner) ?? 'asha')
    const [tasks, cap] = await Promise.all([store.tasks(), store.cap(o)])
    return { body: { tasks: tasks.filter(t => t.owner === o && t.status === 'proposed').map(taskView), cap: cap && { capCents: cap.cap_cents, spentCents: cap.spent_cents }, centsPerCredit: CENTS_PER_CREDIT } }
  }
  const b = bodyOf(req)
  const o = requireOwner(req) // the signed-in owner; a different owner in the body is refused
  if (b.owner !== undefined && owner(b.owner) !== o) throw new HttpError(403, 'not_owner', `You are signed in as ${o}, so you cannot hand over ${String(b.owner)}'s work.`)
  await ensureSeed(store)
  const ids = Array.isArray(b.taskIds) ? b.taskIds.filter((x): x is string => typeof x === 'string') : []
  if (!ids.length || ids.length > 10) throw new HttpError(400, 'no_tasks', 'Pick between 1 and 10 tasks to hand over.')
  const away = str(b.away, 60) ?? 'Custom'
  const allowed = str(b.allowedBranches, 200) ?? 'feat/*'
  const report = str(b.reportBack, 200) ?? 'Mon 09:00, in the cockpit'

  const [all, cap] = await Promise.all([store.tasks(), store.cap(o)])
  if (!cap) throw new HttpError(404, 'no_cap', 'No credit cap is set for this owner.')
  const selected = ids.map(id => all.find(t => t.task_id === id))
  if (selected.some(t => !t || t.owner !== o || t.status !== 'proposed')) throw new HttpError(409, 'bad_tasks', 'Some of those tasks are not yours or are no longer open for handover.')
  const sel = selected as NonNullable<(typeof selected)[number]>[]

  // Trust rules, in the order a person would hit them. A refusal is itself written to the ledger.
  const refusal: Refusal | null =
    checkClaims(sel, all, o) ?? checkBranches(sel, allowed) ?? checkBudget(cap, b.capCents, sel.reduce((s, t) => s + t.est_cents, 0))
  if (refusal) {
    try { await appendLedger(store, { who: 'Hardy', what: `Refused a handover: ${refusal.code.replace(/_/g, ' ')}`, allowed_by: 'Team rule', model: 'none', kind: 'blocked' }) } catch { /* best effort */ }
    throw new HttpError(422, refusal.code, refusal.message, refusal.conflicts ? { conflicts: refusal.conflicts } : undefined)
  }

  // Reserve the money first, in one compare-and-swap, so two handovers at once cannot both fit under the cap.
  const est = sel.reduce((n, t) => n + t.est_cents, 0)
  if (!(await store.reserveSpend(o, est))) {
    try { await appendLedger(store, { who: 'Hardy', what: 'Refused a handover: over owner cap', allowed_by: 'Team rule', model: 'none', kind: 'blocked' }) } catch { /* best effort */ }
    throw new HttpError(422, 'over_owner_cap', `Another handover just used the budget: ${est}¢ no longer fits under your owner limit.`)
  }
  // Credits are real: the handover takes them from the team balance (one compare-and-swap) and is refused when they run out.
  const needCredits = Math.ceil(est / CENTS_PER_CREDIT)
  if (!(await store.reserveCredits(TEAM_ID, needCredits))) {
    await store.releaseSpend(o, est)
    const have = (await store.credits(TEAM_ID))?.credits ?? 0
    try { await appendLedger(store, { who: 'Hardy', what: 'Refused a handover: not enough team credits', allowed_by: 'Team rule', model: 'none', kind: 'blocked' }) } catch { /* best effort */ }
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
    await store.insertRun({ task_id: t.task_id, note_id: noteId, owner: o, state: 'running', started_at: now, last_step_at: now, window_end: new Date(nowMs + 8 * 3_600_000).toISOString(), handover_cap_cents: b.capCents as number, task_cap_cents: t.est_cents, task_spent_cents: 0, task_minutes: taskMinutes, step_timeout_minutes: worker === 'agent' ? idle : 60, retries: 0, max_retries: 1, step_count: 0, ticket_done: false, blocked_reason: null, ...(worker === 'agent' ? { worker } : {}) })
  }
  const skipped = sel.filter(t => !moved.includes(t.task_id)).reduce((n, t) => n + t.est_cents, 0)
  if (skipped) { await store.releaseSpend(o, skipped); await store.releaseCredits(TEAM_ID, needCredits - Math.ceil((est - skipped) / CENTS_PER_CREDIT)) }
  const spent = est - skipped
  await store.insertNote({ id: noteId, owner: o, away_label: away, task_ids: moved, cap_cents: b.capCents as number, allowed_branches: allowed, report_back: report, created_at: now })
  const row = await appendLedger(store, { who: o[0].toUpperCase() + o.slice(1), what: `Handed over ${moved.length} task${moved.length === 1 ? '' : 's'} (${away})`, allowed_by: o[0].toUpperCase() + o.slice(1), model: 'none', kind: 'handovers' })
  return { status: 201, body: { handedOver: moved, reservedCents: spent, ledgerSeq: row.seq, message: worker === 'agent' ? 'Handed over. Your own agent picks the note up with GET /api/agent/next; Hardy stops it if it goes quiet, and nothing merges until you approve.' : 'Handed over. Your agent starts on the next tick, and nothing merges until you approve it on the way back.' } }
})
