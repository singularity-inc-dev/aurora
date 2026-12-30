import { HttpError, bodyOf, route, str } from '../http.js'
import { requireMemberOrAgent } from '../auth.js'
import { appendLedger } from '../ledger.js'
import { getStore } from '../store.js'
import { projectOf } from '../types.js'
import { settleCommit } from '../worker.js'
import { taskView } from '../view.js'

const TESTS = ['passed', 'failed', 'not-tested'] as const
const FULL_SHA = /^[0-9a-f]{40}$/

/** The agent's handback: branch, head, changed files, test result. Hardy gates it exactly like any other commit. */
export default route(['POST'], async req => {
  const me = await requireMemberOrAgent(req), owner = me.owner
  const b = bodyOf(req)
  const id = str(b.taskId, 80), branch = str(b.branch, 200), head = typeof b.headSha === 'string' ? b.headSha.trim().toLowerCase() : ''
  const test = TESTS.find(t => t === b.testResult)
  if (!id || !branch || !test) throw new HttpError(400, 'bad_request', 'taskId, branch and testResult (passed | failed | not-tested) are required.')
  if (!FULL_SHA.test(head)) throw new HttpError(400, 'bad_sha', 'headSha must be the full 40-character commit id (git rev-parse HEAD).')
  const files = Array.isArray(b.changedFiles) ? b.changedFiles.filter((f): f is string => typeof f === 'string').slice(0, 200) : []
  const lines = typeof b.changedLines === 'number' && Number.isFinite(b.changedLines) && b.changedLines >= 0 ? Math.round(b.changedLines) : 0
  const summary = (typeof b.summary === 'string' ? b.summary : '').slice(0, 600)

  const store = getStore()
  const found = await store.task(id)
  const task = found && projectOf(found) === me.projectId ? found : null
  if (!task) throw new HttpError(404, 'no_task', 'No such task.')
  if (task.owner !== owner) throw new HttpError(403, 'not_owner', 'That task belongs to another owner.')
  if (branch !== task.branch) throw new HttpError(422, 'wrong_branch', `The note's branch is ${task.branch}, not ${branch}.`)

  if (task.status === 'handed_back') {
    // A later report: a different head means the branch moved after handback. Approve will then refuse (it names the handed-back head).
    if (!task.external) throw new HttpError(409, 'run_not_running', `This task was closed by Hardy: ${task.evidence?.[0]?.detail ?? 'stopped'}.`)
    if (task.outcome !== null) throw new HttpError(409, 'already_decided', 'This task was already decided.')
    if (task.branch_head !== head) {
      await store.patchTask(id, { branch_head: head }, { status: 'handed_back', outcome: null })
      try { await appendLedger(store, { who: 'Hardy', what: `Branch moved after handback on "${task.title}"; Approve is refused until a new handback`, allowed_by: 'Team rule', model: 'none', kind: 'blocked', project_id: me.projectId }) } catch { /* best effort */ }
    }
    return { body: { settled: false, moved: task.branch_head !== head, task: taskView((await store.task(id)) ?? task) } }
  }
  if (task.status !== 'handed_over') throw new HttpError(409, 'not_handed_over', 'This task is not handed over.')
  const run = (await store.runs(me.projectId)).find(r => r.task_id === id)
  if (!run || run.worker !== 'agent') throw new HttpError(409, 'not_agent_run', 'This task was not handed to an own-machine agent.')
  if (run.state !== 'running') throw new HttpError(409, 'run_not_running', `This run is ${run.state}: ${task.evidence?.[0]?.detail ?? 'stopped'}.`)

  const out = await settleCommit(store, task, { branch, headSha: head, summary, external: true, files: files.map(path => ({ path })), changedLines: lines, testResult: test })
  if (!out.settled) throw new HttpError(409, 'already_reported', 'This task was just settled by another request.')
  // Tell the tick this ticket is done; the tick closes the run (rule 1).
  await store.patchRun(id, { ticket_done: true }, { state: 'running' })
  return { status: 201, body: { settled: true, verdict: out.ready, task: taskView((await store.task(id)) ?? task) } }
})
