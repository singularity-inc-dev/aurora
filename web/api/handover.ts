import { HttpError, bodyOf, q1, route, str } from './_lib/http.js'
import { appendLedger, ensureSeed } from './_lib/ledger.js'
import { CENTS_PER_CREDIT, checkBranches, checkBudget, checkClaims, type Refusal } from './_lib/rules.js'
import { getStore } from './_lib/store.js'
import { taskView } from './_lib/view.js'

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
  const o = owner(b.owner)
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
    checkBudget(cap, b.capCents, sel.reduce((s, t) => s + t.est_cents, 0)) ?? checkBranches(sel, allowed) ?? checkClaims(sel, all, o)
  if (refusal) {
    try { await appendLedger(store, { who: 'Hardy', what: `Refused a handover: ${refusal.code.replace(/_/g, ' ')}`, allowed_by: 'Team rule', model: 'none', kind: 'blocked' }) } catch { /* best effort */ }
    throw new HttpError(422, refusal.code, refusal.message, refusal.conflicts ? { conflicts: refusal.conflicts } : undefined)
  }

  const now = new Date().toISOString()
  const moved: string[] = []
  for (const t of sel) {
    // Compare-and-set: a task already handed over by another request is skipped, never done twice.
    const done = await store.patchTask(t.task_id, { status: 'handed_over', approved_at: now, started_at: now }, { status: 'proposed' })
    if (done) moved.push(done.task_id)
  }
  const spent = sel.filter(t => moved.includes(t.task_id)).reduce((s, t) => s + t.est_cents, 0)
  if (spent) await store.addSpent(o, spent)
  await store.insertNote({ id: `n-${Date.now().toString(36)}`, owner: o, away_label: away, task_ids: moved, cap_cents: b.capCents as number, allowed_branches: allowed, report_back: report, created_at: now })
  const row = await appendLedger(store, { who: o[0].toUpperCase() + o.slice(1), what: `Handed over ${moved.length} task${moved.length === 1 ? '' : 's'} (${away})`, allowed_by: o[0].toUpperCase() + o.slice(1), model: 'none', kind: 'handovers' })
  return { status: 201, body: { handedOver: moved, reservedCents: spent, ledgerSeq: row.seq, message: 'Handed over. Nothing merges until you approve it on the way back.' } }
})
