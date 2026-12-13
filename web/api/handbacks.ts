import { route } from './_lib/http.js'
import { viewerProject } from './_lib/auth.js'
import { ensureSeed } from './_lib/ledger.js'
import { getStore } from './_lib/store.js'
import { taskView } from './_lib/view.js'

/** The signed-in project's handbacks waiting for a decision. No token = the demo project. */
export default route(['GET'], async req => {
  const project = viewerProject(req)
  const store = getStore(); await ensureSeed(store)
  const tasks = (await store.tasks(project)).filter(t => t.status === 'handed_back' && t.outcome === null)
  return { body: { handbacks: tasks.map(taskView) } }
})
