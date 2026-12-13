import { HttpError, bodyOf, route, str } from './_lib/http.js'
import { viewer } from './_lib/auth.js'
import { HARDY_SYSTEM, generate } from './_lib/gemini.js'
import { appendLedger, ensureSeed } from './_lib/ledger.js'
import { getStore } from './_lib/store.js'
import { toLike } from './_lib/rules.js'
import { AREAS } from './_lib/seed.js'
import { DEMO, projectOf } from './_lib/types.js'
import { AGENT_LABEL, actionAsked, buildContext, claimsAction, modelFacts, redact, refuseAction, stripLinks, templateAnswer, type HardyContext } from './_lib/core/index.js'

const hits = new Map<string, number[]>()
function limited(ip: string) { // 20 messages a minute per IP, per server instance: protects the Gemini quota
  const now = Date.now(); const w = (hits.get(ip) ?? []).filter(t => now - t < 60_000)
  w.push(now); hits.set(ip, w); if (hits.size > 500) hits.clear()
  return w.length > 20
}

/** Every secret value on this server, so none can reach the model or the reply. Names only decide what counts as a secret. */
const serverSecrets = () => Object.entries(process.env).filter(([k, v]) => /KEY|SECRET|TOKEN|PASSWORD|PASS|PIN/i.test(k) && typeof v === 'string' && v.trim().length >= 6).map(([, v]) => v!.trim())

/** Builds the facts from the real store for the signed-in owner (no token = the read-only demo project). Hardy-core decides; nothing here is invented. */
async function contextFor(req: Parameters<typeof viewer>[0]): Promise<HardyContext> {
  const me = viewer(req), project = me?.projectId ?? DEMO
  const store = getStore(); await ensureSeed(store)
  const tasks = await store.tasks(project)
  const owners = [...new Set(tasks.map(t => t.owner))]
  const caps = (await Promise.all(owners.map(o => store.cap(project, o)))).filter((c): c is NonNullable<typeof c> => !!c)
  const ledger = (await store.allLedger()).filter(r => projectOf(r) === project)
  const runs = (await store.runs()).filter(r => projectOf(r) === project)
  return buildContext({
    viewer: me?.owner ?? null, now: Date.now(),
    tasks: tasks.map(t => ({ ...toLike(t), est_cents: t.est_cents, agent: t.agent })), runs, caps, ledger,
    areas: project === DEMO ? AREAS : [], secrets: serverSecrets(),
  })
}

export default route(['POST'], async req => {
  const ip = String(req.headers['x-forwarded-for'] ?? 'local').split(',')[0].trim()
  if (limited(ip)) throw new HttpError(429, 'slow_down', 'Too many messages. Wait a moment.')
  const b = bodyOf(req)
  const message = str(b.message, 2000)
  if (!message) throw new HttpError(400, 'bad_message', 'Write a message of up to 2000 characters.')
  const past = Array.isArray(b.history) ? b.history.slice(-10) : []
  const history: Array<{ role: 'user' | 'model'; text: string }> = []
  for (const h of past) {
    const m = h as { from?: unknown; text?: unknown }
    const text = str(m.text, 2000)
    if (text && (m.from === 'u' || m.from === 'h')) history.push({ role: m.from === 'u' ? 'user' : 'model', text })
  }
  history.push({ role: 'user', text: message })

  const ctx = await contextFor(req)
  const secrets = serverSecrets()
  const store = getStore()
  const log = async (what: string, kind: 'agents' | 'blocked', model: string) => {
    // Best effort: the chat still works if storage is down. The message text is never written to the ledger.
    try { await appendLedger(store, { who: 'Hardy', what, allowed_by: kind === 'blocked' ? 'Team rule' : 'You', model, kind, project_id: viewer(req)?.projectId ?? DEMO }) } catch { /* ledger unavailable */ }
  }

  // An action request is answered by the rule, not by the model: chat has no merge, approve, decline or handover.
  const ask = actionAsked(message)
  if (ask) {
    await log(`Refused a chat request to ${ask === 'merge' ? 'merge or approve' : ask === 'decline' ? 'decline' : 'start work'}`, 'blocked', 'none')
    return { body: { reply: refuseAction(ask, ctx), source: 'rule', label: null, model: 'none' } }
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
    return { body: { reply: text, source: 'gemini', label: AGENT_LABEL, model: 'gemini' } }
  }
  await log('Answered a chat message from the ledger and state (model unavailable)', 'agents', 'none')
  return { body: { reply: templateAnswer(ctx, message), source: 'template', label: null, model: 'none' } }
})
