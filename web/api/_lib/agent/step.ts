import { bodyOf, route } from '../http.js'
import { requireMemberOrAgent } from '../auth.js'
import { stepDone } from '../jobs.js'
import { getStore } from '../store.js'

/** A connected agent finished one step of a job. The answer says: done, again (with the reason), stuck, or finished. */
export default route(['POST'], async req => ({ body: await stepDone(getStore(), await requireMemberOrAgent(req), bodyOf(req)) }))
