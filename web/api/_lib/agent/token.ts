import { route } from '../http.js'
import { issueAgentToken, requireOwner } from '../auth.js'
import { appendLedger } from '../ledger.js'
import { getStore } from '../store.js'

/** A signed-in owner mints a 7-day token for their own agent. It works only on /api/agent/*. It is shown once and never stored. */
export default route(['POST'], async req => {
  const owner = requireOwner(req)
  const t = issueAgentToken(owner)
  try { await appendLedger(getStore(), { who: owner[0].toUpperCase() + owner.slice(1), what: 'Created an agent token', allowed_by: owner[0].toUpperCase() + owner.slice(1), model: 'none', kind: 'manual' }) } catch { /* best effort */ }
  return { body: { token: t.token, expiresAt: t.expiresAt, owner } }
})
