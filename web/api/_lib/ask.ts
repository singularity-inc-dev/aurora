import { HttpError } from './http.js'
import type { Principal } from './auth.js'
import { HARDY_SYSTEM, generate } from './gemini.js'
import { appendLedger } from './ledger.js'
import { getStore } from './store.js'
import { toLike } from './rules.js'
import { AGENT_LABEL, actionAsked, buildContext, claimsAction, modelFacts, redact, refuseAction, stripLinks, templateAnswer, type HardyContext } from './core/index.js'

/** Every secret value on this server, so none can reach the model or the reply. Names only decide what counts as a secret. */
const serverSecrets = () => Object.entries(process.env).filter(([k, v]) => /KEY|SECRET|TOKEN|PASSWORD|PASS|PIN/i.test(k) && typeof v === 'string' && v.trim().length >= 6).map(([, v]) => v!.trim())

/** Builds the facts from the real store for the signed-in owner . Hardy-core decides; nothing here is invented. */
async function contextFor(me: Principal): Promise<HardyContext> {
  const project = me.projectId
  const store = getStore()
  const tasks = await store.tasks(project)
  const owners = [...new Set(tasks.map(t => t.owner))]
  const caps = (await Promise.all(owners.map(o => store.cap(project, o)))).filter((c): c is NonNullable<typeof c> => !!c)
  const ledger = (await store.ledgerTail(project, 500)).reverse()
  const runs = await store.runs(project)
  return buildContext({
    viewer: me.owner, now: Date.now(),
    tasks: tasks.map(t => ({ ...toLike(t), est_cents: t.est_cents, agent: t.agent })), runs, caps, ledger,
    areas: [], secrets: serverSecrets(),
  })
}

/** One answer from Hardy, for /api/chat and for the chat on a job. */
export async function askHardy(me: Principal, message: string, past: Array<{ role: 'user' | 'model'; text: string }>): Promise<{ reply: string; source: 'rule' | 'gemini' | 'template'; label: string | null; model: string }> {
  const history = [...past, { role: 'user' as const, text: message }]
  const ctx = await contextFor(me)
  const secrets = serverSecrets()
  const store = getStore()
  const log = async (what: string, kind: 'agents' | 'blocked', model: string) => {
    // Best effort: the chat still works if storage is down. The message text is never written to the ledger.
    try { await appendLedger(store, { who: 'Hardy', what, allowed_by: kind === 'blocked' ? 'Team rule' : 'You', model, kind, project_id: me.projectId }) } catch { /* ledger unavailable */ }
  }

  // An action request is answered by the rule, not by the model: chat has no merge, approve, decline or handover.
  const ask = actionAsked(message)
  if (ask) {
    await log(`Refused a chat request to ${ask === 'merge' ? 'merge or approve' : ask === 'decline' ? 'decline' : 'start work'}`, 'blocked', 'none')
    return { reply: refuseAction(ask, ctx), source: 'rule', label: null, model: 'none' }
  }

  // The model only phrases the facts. Any failure, or a claim that something was done, falls back to the plain template.
  let text: string | null = null
  try {
    const out = await generate(history, { system: `${HARDY_SYSTEM}\n\n${modelFacts(ctx)}` })
    const cleaned = stripLinks(redact(out, secrets)).trim()
    if (cleaned && !claimsAction(cleaned)) text = cleaned
  } catch (e) { if (!(e instanceof HttpError)) throw e }
  if (text) {
    await log('Answered a chat message', 'agents', 'gemini')
    return { reply: text, source: 'gemini', label: AGENT_LABEL, model: 'gemini' }
  }
  await log('Answered a chat message from the ledger and state (model unavailable)', 'agents', 'none')
  return { reply: templateAnswer(ctx, message), source: 'template', label: null, model: 'none' }
}
