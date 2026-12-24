import { HttpError, bodyOf, q1, str, type Req } from './http.js'
import type { Principal } from './auth.js'
import { askHardy } from './ask.js'
import { answerPass, answerSwap, askSwap, passJob, repeatJob, changesOf, dropDraft, editJob, goJobs, jobOf, limitJob, readJob, retryJob, stopJob, tickJobs } from './jobs.js'
import { limit } from './ratelimit.js'
import { agentNames, deliver, pdfName, reportPdf } from './reports.js'
import { changeSettings } from './settings.js'
import { branchesOf, chatSay, here, noteDrop, noteSave, projIn, projectDrop, projectSave } from './space.js'
import { appState } from './state.js'
import { getStore } from './store.js'
import { appendLedger } from './ledger.js'
import type { ReportRow, Task } from './types.js'

/**
 * Everything the job screens do, inside the one /api/handover function (Vercel's free plan allows 12 functions).
 * GET  ?action=state | changes&id= | pdf&id= | branches&project=
 * POST ?action=read | edit | go | stop | limits | retry | drop | say | swap | swap-answer | pass | pass-answer | repeat | settings | test-place | agent
 *      | project | project-drop | note | note-drop | chat | ask | here (the last two answer without the state)
 * Every POST answers with the fresh state, so the screen never has to guess what happened.
 */
export async function jobRoute(action: string, req: Req, me: Principal): Promise<{ status?: number; body: Record<string, unknown> }> {
  const store = getStore()
  if (req.method === 'GET') {
    if (action === 'state') { await tickJobs(store, me.projectId); return { body: { state: await appState(store, me, req) } } }
    if (action === 'branches') return { body: { ...(await branchesOf(store, me, q1(req.query.project))) } }
    if (action === 'changes') return { body: { ...(await changesOf(store, me, q1(req.query.id))) } }
    if (action === 'pdf') {
      const r = (await store.reports(me.projectId)).find(x => x.id === q1(req.query.id)), t = r && (await store.task(r.task_id)), p = await store.project(me.projectId)
      if (!r || !t || !p) throw new HttpError(404, 'not_found', 'That report does not exist.')
      return { body: { name: pdfName(t, r), base64: await reportPdf(p, t, r, await agentNames(store, p.id)) } }
    }
    throw new HttpError(404, 'not_found', 'Unknown job route.')
  }
  if (req.method !== 'POST') throw new HttpError(405, 'method', 'Method not allowed.')
  const b = bodyOf(req), extra: Record<string, unknown> = {}
  if (action === 'read') { limit(req, 'read', 12); extra.id = (await readJob(store, me, b)).task_id }
  else if (action === 'edit') await editJob(store, me, b)
  else if (action === 'go') await goJobs(store, me, b.ids)
  else if (action === 'stop') await stopJob(store, me, b.id)
  else if (action === 'limits') await limitJob(store, me, b)
  else if (action === 'retry') await retryJob(store, me, b.id)
  else if (action === 'drop') await dropDraft(store, me, b.id)
  else if (action === 'here') { limit(req, 'here', 90); return { body: { ...(await here(store, me, b)) } } }
  else if (action === 'ask') {
    limit(req, 'chat', 20)
    const text = str(b.text, 2000); if (!text) throw new HttpError(400, 'bad_message', 'Write a question of up to 2000 characters.')
    const past = (Array.isArray(b.past) ? b.past : []).slice(-8).map(x => x as Record<string, unknown>).filter(x => typeof x?.text === 'string').map(x => ({ role: x.me === true ? 'user' as const : 'model' as const, text: String(x.text).slice(0, 2000) }))
    return { body: { reply: (await askHardy(me, text, past)).reply } }
  }
  else if (action === 'project') extra.id = await projectSave(store, me, b)
  else if (action === 'project-drop') await projectDrop(store, me, b.id)
  else if (action === 'note') extra.id = await noteSave(store, me, b)
  else if (action === 'note-drop') await noteDrop(store, me, b.id)
  else if (action === 'chat') {
    limit(req, 'chat', 20)
    const text = str(b.text, 2000), p = await projIn(store, me.projectId, b.project); if (!text) throw new HttpError(400, 'bad_message', 'Write a message of up to 2000 characters.')
    await chatSay(store, me, p.id, text)
    // Hardy only speaks up when he is called, so people can talk to each other.
    if (/(^|\s)@?hardy\b/i.test(text)) await chatSay(store, me, p.id, (await askHardy(me, text.replace(/@hardy\b/gi, 'Hardy'), [])).reply, 'hardy')
  }
  else if (action === 'pass') await passJob(store, me, b)
  else if (action === 'pass-answer') await answerPass(store, me, b)
  else if (action === 'repeat') await repeatJob(store, me, b)
  else if (action === 'swap') Object.assign(extra, await askSwap(store, me, b))
  else if (action === 'swap-answer') await answerSwap(store, me, b)
  else if (action === 'settings') await changeSettings(store, me, b)
  else if (action === 'say') {
    limit(req, 'chat', 20)
    const t = await jobOf(store, me, b.id, false), text = str(b.text, 2000); if (!text) throw new HttpError(400, 'bad_message', 'Write a message of up to 2000 characters.')
    const before = (await store.messages(me.projectId)).filter(m => m.task_id === t.task_id).slice(-8)
    await store.insertMessage({ id: crypto.randomUUID(), project_id: me.projectId, task_id: t.task_id, who: me.owner, body: text, created_at: new Date().toISOString() })
    const a = await askHardy(me, text, [{ role: 'user', text: `We are talking about the job "${t.title}". What it should bring: ${t.card.outcome}` }, ...before.map(m => ({ role: m.who === 'hardy' ? 'model' as const : 'user' as const, text: m.body }))])
    await store.insertMessage({ id: crypto.randomUUID(), project_id: me.projectId, task_id: t.task_id, who: 'hardy', body: a.reply, created_at: new Date(Date.now() + 1).toISOString() })
  }
  else if (action === 'agent') {
    const a = typeof b.id === 'string' ? await store.agent(b.id) : null
    if (!a || a.project_id !== me.projectId) throw new HttpError(404, 'not_found', 'That agent is not connected.')
    if (a.member_id !== me.memberId) throw new HttpError(403, 'not_owner', 'Only its owner can change this agent.')
    const what = a.tool === 'claude' ? 'Claude Code' : 'Codex'
    if (b.remove === true) await store.deleteAgent(a.id)
    else if (typeof b.shared === 'boolean') await store.patchAgent(a.id, { shared: b.shared })
    else if (typeof b.live === 'boolean') await store.patchAgent(a.id, { live: b.live })
    else throw new HttpError(400, 'bad_request', 'Nothing to change.')
    await appendLedger(store, { who: me.name, what: b.remove === true ? `Disconnected ${what}` : typeof b.live === 'boolean' ? `${b.live ? 'Switched on' : 'Switched off'} the live code view for ${what}` : `${b.shared ? 'Shared' : 'Stopped sharing'} ${what} with the team`, allowed_by: me.name, model: 'none', kind: 'manual', project_id: me.projectId })
  }
  else if (action === 'test-place') {
    limit(req, 'test-place', 3)
    if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only the admin can send a test.')
    const id = ['gmail', 'discord', 'slack'].find(x => x === b.id), p = await store.project(me.projectId); if (!id || !p) throw new HttpError(400, 'bad_request', 'Pick a place to test.')
    const t = { task_id: 'test', project_id: p.id, owner: me.owner, title: 'Test report' } as Task
    const r: ReportRow = { id: 'test', project_id: p.id, task_id: 'test', title: 'Aurora can reach you here', step: 'Test', lines: ['This is a test. Real reports will look like this one.'], sent: {}, created_at: new Date().toISOString() }
    const out = (await deliver(store, p, t, r, id))[id] ?? 'it is not connected'
    if (out !== 'sent') throw new HttpError(409, 'not_sent', `The test was not sent: ${out}.`)
  }
  else throw new HttpError(404, 'not_found', 'Unknown job route.')
  return { body: { ...extra, state: await appState(store, me, req) } }
}
