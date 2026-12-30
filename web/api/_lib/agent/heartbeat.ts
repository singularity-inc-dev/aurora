import { HttpError, bodyOf, route, str } from '../http.js'
import { requireMemberOrAgent } from '../auth.js'
import { beat, mirror } from '../jobs.js'
import { getStore } from '../store.js'
import { saveMap } from '../codemap.js'
import { BRANCH } from '../space.js'
import { projectOf } from '../types.js'

/** "Still working." Resets the idle clock. May carry the cents the agent has spent so far; the tick enforces the task cap. */
export default route(['POST'], async req => {
  const me = await requireMemberOrAgent(req), owner = me.owner
  const b = bodyOf(req)
  if (b.mirror && typeof b.mirror === 'object') return { body: await mirror(getStore(), me, b.mirror as Record<string, unknown>) }
  // The helper says once which branches it sees, so a person can pick one in Aurora without GitHub being connected.
  if (b.hello && typeof b.hello === 'object' && me.agentId) {
    const h = b.hello as Record<string, unknown>, names = (Array.isArray(h.branches) ? h.branches : []).filter((x): x is string => typeof x === 'string' && BRANCH.test(x) && !x.startsWith('aurora/')).slice(0, 100), base = typeof h.base === 'string' && BRANCH.test(h.base) ? h.base : undefined
    try { await getStore().patchAgent(me.agentId, { info: { branches: names, base, at: new Date().toISOString() } }) } catch { /* before migration 014 */ }
    return { body: { ok: true } }
  }
  // The files of the project and who changed them, read from git in the helper's folder. Names only, never the code.
  if (b.map && typeof b.map === 'object') { await saveMap(getStore(), me, b.map as Record<string, unknown>); return { body: { ok: true } } }
  const id = str(b.taskId, 80)
  if (!id) throw new HttpError(400, 'bad_request', 'taskId is required.')
  const store = getStore()
  if (me.agentId) await store.patchAgent(me.agentId, { last_seen_at: new Date().toISOString() })
  const task = await store.task(id)
  if (task?.card && projectOf(task) === me.projectId) {
    const cents = Number(b.spentCents)
    const r = await beat(store, me, task, b.spentCents === undefined || !Number.isFinite(cents) || cents < 0 ? null : Math.round(cents), str(b.note, 400), b.live)
    return { body: { ok: true, state: 'running', live: r.live } }
  }
  const run = (await store.runs(me.projectId)).find(r => r.task_id === id)
  if (!run || run.worker !== 'agent' || projectOf(run) !== me.projectId) throw new HttpError(404, 'no_run', 'No agent run for that task.')
  if (run.owner !== owner) throw new HttpError(403, 'not_owner', 'That task belongs to another owner.')
  if (run.state !== 'running') throw new HttpError(409, 'run_not_running', `This run is ${run.state}. Stop work.`)
  const spent = typeof b.spentCents === 'number' && Number.isFinite(b.spentCents) && b.spentCents >= 0 ? Math.round(b.spentCents) : null
  const patch = { last_step_at: new Date().toISOString(), ...(spent !== null && spent > run.task_spent_cents ? { task_spent_cents: spent } : {}) }
  const ok = await store.patchRun(id, patch, { state: 'running' })
  if (!ok) throw new HttpError(409, 'run_not_running', 'This run just stopped. Stop work.')
  return { body: { ok: true, state: ok.state, spentCents: ok.task_spent_cents, capCents: ok.task_cap_cents } }
})
