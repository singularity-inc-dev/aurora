import { route } from './_lib/http.js'
import { requireMember } from './_lib/auth.js'
import { getStore } from './_lib/store.js'
import { taskView } from './_lib/view.js'

/** The signed-in project's handbacks waiting for a decision. */
export default route(['GET'], async req => {
  const project = (await requireMember(req)).projectId
  const store = getStore()
  const tasks = (await store.tasks(project)).filter(t => t.status === 'handed_back' && t.outcome === null)
  return { body: { handbacks: tasks.map(taskView) } }
})
