import { route } from './_lib/http.js'
import { requireMember } from './_lib/auth.js'
import { getStore } from './_lib/store.js'
import { tickJobs } from './_lib/jobs.js'
import { HttpError } from './_lib/http.js'
import { runTick } from './_lib/tickrun.js'

/** Advances every open run by Hardy's rules. Any signed-in member may call it; the UI calls it every 30 seconds. The answer only names the caller's own project. */
export default route(['GET', 'POST'], async req => {
  const me = await requireMember(req)
  const store = getStore()
  const r = await runTick(store)
  try { await tickJobs(store, me.projectId) } catch (e) { if (!(e instanceof HttpError && e.code === 'jobs_unavailable')) throw e }
  return { body: { report: { checked: r.checked, workerCalls: r.workerCalls, actions: r.actions.filter(a => a.project === me.projectId) } } }
})
