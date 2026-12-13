import { route } from './_lib/http.js'
import { viewerProject } from './_lib/auth.js'
import { findConflicts } from './_lib/conflict.js'
import { ensureSeed } from './_lib/ledger.js'
import { getStore } from './_lib/store.js'

/** Two Ready heads that write the same files: the evidence matrix and Hardy's recommendation (never an action). */
export default route(['GET'], async req => {
  const project = viewerProject(req)
  const store = getStore(); await ensureSeed(store)
  return { body: { conflicts: findConflicts(await store.tasks(project), project) } }
})
