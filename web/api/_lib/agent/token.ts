import { route } from '../http.js'
import { issueAgentToken, requireMember } from '../auth.js'
import { appendLedger } from '../ledger.js'
import { getStore } from '../store.js'

/** A signed-in owner mints a 7-day token for their own agent. It works only on /api/agent/*. It is shown once and never stored. */
export default route(['POST'], async req => {
  const me = await requireMember(req)
  const t = issueAgentToken(me)
  try { await appendLedger(getStore(), { who: me.name, what: 'Created an agent token', allowed_by: me.name, model: 'none', kind: 'manual', project_id: me.projectId }) } catch { /* best effort */ }
  return { body: { token: t.token, expiresAt: t.expiresAt, owner: me.owner } }
})
