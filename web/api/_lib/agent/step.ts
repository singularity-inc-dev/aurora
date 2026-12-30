import { bodyOf, route } from '../http.js'
import { requireMemberOrAgent } from '../auth.js'
import { stepDone, togetherDone } from '../jobs.js'
import { getStore } from '../store.js'

/** A connected agent finished one step of a job. The answer says: done, again (with the reason), stuck, or finished. */
export default route(['POST'], async req => {
  const me = await requireMemberOrAgent(req), b = bodyOf(req), both = b.together
  return { body: both && typeof both === 'object' ? await togetherDone(getStore(), me, both as Record<string, unknown>) : await stepDone(getStore(), me, b) }
})
