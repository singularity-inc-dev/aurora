import { route } from './_lib/http.js'
import { ensureSeed } from './_lib/ledger.js'
import { getStore } from './_lib/store.js'
import { taskView } from './_lib/view.js'

export default route(['GET'], async () => {
  const store = getStore(); await ensureSeed(store)
  const tasks = (await store.tasks()).filter(t => t.status === 'handed_back' && t.outcome === null)
  return { body: { handbacks: tasks.map(taskView) } }
})
