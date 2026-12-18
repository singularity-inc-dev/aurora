import { HttpError, bodyOf, route, str } from './_lib/http.js'
import { requireMember } from './_lib/auth.js'
import { projectOf } from './_lib/types.js'
import { appendLedger } from './_lib/ledger.js'
import { getStore } from './_lib/store.js'
import { taskView } from './_lib/view.js'

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

export default route(['POST'], async req => {
  const b = bodyOf(req)
  const me = await requireMember(req) // the signed-in member; the body cannot name someone else
  const approver = me.owner
  const id = str(b.taskId, 80), reason = str(b.reason, 500) ?? 'Declined'
  if (!id) throw new HttpError(400, 'bad_request', 'taskId is required.')
  const store = getStore()
  const found = await store.task(id)
  const t = found && projectOf(found) === me.projectId ? found : null // another project's task does not exist here
  if (!t) throw new HttpError(404, 'not_found', 'That task does not exist.')
  if (t.outcome !== null) throw new HttpError(409, 'already_decided', `Already ${t.outcome}.`)
  if (t.status !== 'handed_back') throw new HttpError(409, 'not_ready', 'This task has not been handed back yet.')
  if (t.owner !== approver) throw new HttpError(403, 'not_owner', `Only ${t.owner} can decline this.`)
  const done = await store.patchTask(id, { outcome: 'rejected', reject_reason: reason }, { outcome: null })
  if (!done) throw new HttpError(409, 'already_decided', 'Already decided.')
  await appendLedger(store, { who: cap(approver), what: `Declined "${t.title}": ${reason}`, allowed_by: cap(approver), model: 'none', kind: 'approval', project_id: me.projectId })
  return { body: { task: taskView(done), message: 'Declined. Nothing was merged.' } }
})
