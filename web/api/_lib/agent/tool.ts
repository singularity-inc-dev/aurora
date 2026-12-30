import { HttpError, bodyOf, route, str } from '../http.js'
import { requireMemberOrAgent } from '../auth.js'
import { limit } from '../ratelimit.js'
import { getStore } from '../store.js'
import { useTool } from '../tools.js'

/** One call from the helper's MCP server. */
export default route(['POST'], async req => {
  const me = await requireMemberOrAgent(req), b = bodyOf(req), name = str(b.tool, 40); if (!name) throw new HttpError(400, 'bad_request', 'Name a tool.')
  if (name === 'draft_job') limit(req, 'read', 12, 60_000, me.memberId)
  return { body: { text: await useTool(getStore(), me, name, b.args && typeof b.args === 'object' ? (b.args as Record<string, unknown>) : {}) } }
})
