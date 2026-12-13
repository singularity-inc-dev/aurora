import { route } from '../_lib/http.js'
import { requireAgentOwner } from '../_lib/auth.js'
import { appendLedger } from '../_lib/ledger.js'
import { getStore } from '../_lib/store.js'

/** The owner's queued note for their own agent: the oldest running task whose worker is "agent". */
export default route(['GET'], async req => {
  const owner = requireAgentOwner(req)
  const store = getStore()
  const runs = (await store.runs()).filter(r => r.owner === owner && r.worker === 'agent' && r.state === 'running').sort((a, b) => a.started_at.localeCompare(b.started_at))
  const run = runs[0]
  if (!run) return { body: { task: null } }
  const task = await store.task(run.task_id)
  if (!task || task.status !== 'handed_over') return { body: { task: null } }
  const nowIso = new Date().toISOString()
  // First fetch claims the note and starts the idle clock. Fetching again (agent restarted) returns the same note.
  if (run.step_count === 0 && await store.patchRun(run.task_id, { step_count: 1, last_step_at: nowIso }, { state: 'running', step_count: 0 }))
    await appendLedger(store, { who: `${owner[0].toUpperCase() + owner.slice(1)}'s agent`, what: `Picked up "${task.title}"`, allowed_by: owner[0].toUpperCase() + owner.slice(1), model: 'own agent', kind: 'agents' })
  const minutesLeft = Math.max(0, Math.floor(run.task_minutes - (Date.now() - Date.parse(run.started_at)) / 60_000))
  return { body: { task: {
    taskId: task.task_id, title: task.title, branch: task.branch,
    scope: task.claims, acceptance: task.acceptance,
    minutes: minutesLeft, cents: run.task_cap_cents - run.task_spent_cents, spentCents: run.task_spent_cents,
    idleMinutes: run.step_timeout_minutes,
    rules: ['Change only files inside scope.', 'Push your branch yourself; Hardy never gets your keys.', 'Send a heartbeat at least every idleMinutes/2 minutes or the task is stopped.', 'Report the branch, the full head sha, the changed files and the test result. You can never merge: only your owner can, with Approve.'],
  } } }
})
