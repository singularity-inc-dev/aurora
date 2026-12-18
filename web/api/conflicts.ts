import { route } from './_lib/http.js'
import { requireMember } from './_lib/auth.js'
import { findConflicts } from './_lib/conflict.js'
import { getStore } from './_lib/store.js'

/** Two Ready heads that write the same files: the evidence matrix and Hardy's recommendation (never an action). */
export default route(['GET'], async req => {
  const project = (await requireMember(req)).projectId
  const store = getStore()
  return { body: { conflicts: findConflicts(await store.tasks(project)) } }
})
