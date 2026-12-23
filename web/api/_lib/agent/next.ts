import { HttpError, route } from '../http.js'
import { JOB_NOTE, nextStep } from '../jobs.js'
import { requireMemberOrAgent } from '../auth.js'
import { appendLedger } from '../ledger.js'
import { getStore } from '../store.js'
import { projectOf } from '../types.js'

/** The owner's queued note for their own agent: the oldest running task whose worker is "agent". */
export default route(['GET'], async req => {
  const me = await requireMemberOrAgent(req), owner = me.owner
  const store = getStore()
  if (me.agentId) await store.patchAgent(me.agentId, { last_seen_at: new Date().toISOString() })
  // A connected agent only ever takes job steps. An older token (no agent id) gets a step if there is one, else its note.
  let step = null
  try { step = await nextStep(store, me) } catch (e) { if (!(e instanceof HttpError && e.code === 'jobs_unavailable')) throw e }
  if (step || me.agentId) return { body: { task: step } }
  const runs = (await store.runs(me.projectId)).filter(r => r.owner === owner && r.worker === 'agent' && r.state === 'running' && !r.note_id.startsWith(JOB_NOTE)).sort((a, b) => a.started_at.localeCompare(b.started_at))
  const run = runs[0]
  if (!run) return { body: { task: null } }
  const task = await store.task(run.task_id)
  if (!task || task.status !== 'handed_over') return { body: { task: null } }
  const nowIso = new Date().toISOString()
  // First fetch claims the note and starts the idle clock. Fetching again (agent restarted) returns the same note.
  if (run.step_count === 0 && await store.patchRun(run.task_id, { step_count: 1, last_step_at: nowIso }, { state: 'running', step_count: 0 }))
    await appendLedger(store, { who: `${me.name}'s agent`, what: `Picked up "${task.title}"`, allowed_by: me.name, model: 'own agent', kind: 'agents', project_id: me.projectId })
  const minutesLeft = Math.max(0, Math.floor(run.task_minutes - (Date.now() - Date.parse(run.started_at)) / 60_000))
  return { body: { task: {
    taskId: task.task_id, title: task.title, branch: task.branch,
    scope: task.claims, acceptance: task.acceptance, doneWhen: task.done_when ?? null,
    minutes: minutesLeft, cents: run.task_cap_cents - run.task_spent_cents, spentCents: run.task_spent_cents,
    idleMinutes: run.step_timeout_minutes,
    rules: ['Change only files inside scope.', 'Push your branch yourself; Hardy never gets your keys.', 'Send a heartbeat at least every idleMinutes/2 minutes or the task is stopped.', 'Report the branch, the full head sha, the changed files and the test result. You can never merge: only your owner can, with Approve.'],
  } } }
})
