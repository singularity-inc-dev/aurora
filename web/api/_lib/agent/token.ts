import { HttpError, bodyOf, route } from '../http.js'
import { issueAgentToken, requireMember } from '../auth.js'
import { appendLedger } from '../ledger.js'
import { getStore } from '../store.js'
import { projIn, repoIdOf } from '../space.js'

/** A signed-in owner mints a 7-day token for their own agent. It works only on /api/agent/*. It is shown once and never stored. */
export default route(['POST'], async req => {
  const me = await requireMember(req), tool = bodyOf(req).tool
  if (tool !== undefined) {
    // Connecting Claude Code or Codex: the token names one agent row, so it can be seen, shared and disconnected.
    if (tool !== 'claude' && tool !== 'codex') throw new HttpError(400, 'bad_tool', 'Pick Claude Code or Codex.')
    const store = getStore(), again = bodyOf(req).agentId, old = typeof again === 'string' ? await store.agent(again) : null
    if (old && old.member_id !== me.memberId) throw new HttpError(403, 'not_owner', 'That agent belongs to someone else.')
    if (!old && (await store.agents(me.projectId)).filter(a => a.member_id === me.memberId).length >= 10) throw new HttpError(409, 'too_many', 'You already have 10 agents. Disconnect one first.')
    const a = old ?? { id: crypto.randomUUID(), project_id: me.projectId, member_id: me.memberId, tool: tool as 'claude' | 'codex', shared: false, last_seen_at: null, created_at: new Date().toISOString() }
    // The key works in the project it was made for. The first project needs no mark, so this also works before migration 014.
    const home = old ? null : repoIdOf(await projIn(store, me.projectId, bodyOf(req).project))
    if (!old) await store.insertAgent({ ...a, ...(home ? { repo_id: home } : {}) })
    const t = issueAgentToken(me, Date.now(), a.id)
    await appendLedger(store, { who: me.name, what: `${old ? 'Made a new key for' : 'Connected'} ${tool === 'claude' ? 'Claude Code' : 'Codex'}`, allowed_by: me.name, model: 'none', kind: 'manual', project_id: me.projectId })
    return { status: 201, body: { token: t.token, expiresAt: t.expiresAt, agentId: a.id } }
  }
  const t = issueAgentToken(me)
  try { await appendLedger(getStore(), { who: me.name, what: 'Created an agent token', allowed_by: me.name, model: 'none', kind: 'manual', project_id: me.projectId }) } catch { /* best effort */ }
  return { body: { token: t.token, expiresAt: t.expiresAt, owner: me.owner } }
})
