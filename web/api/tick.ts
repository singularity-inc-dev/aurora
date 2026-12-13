import { route } from './_lib/http.js'
import { requireOwner } from './_lib/auth.js'
import { ensureSeed } from './_lib/ledger.js'
import { getStore } from './_lib/store.js'
import { runTick } from './_lib/tickrun.js'

/** Advances every open run by Hardy's rules. Any signed-in member may call it; the UI calls it every 30 seconds. The answer only names the caller's own project. */
export default route(['GET', 'POST'], async req => {
  const me = requireOwner(req)
  const store = getStore(); await ensureSeed(store)
  const r = await runTick(store)
  return { body: { report: { checked: r.checked, workerCalls: r.workerCalls, actions: r.actions.filter(a => a.project === me.projectId) } } }
})
