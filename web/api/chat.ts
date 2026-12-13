import { HttpError, bodyOf, route, str } from './_lib/http.js'
import { generate } from './_lib/gemini.js'
import { appendLedger } from './_lib/ledger.js'
import { getStore } from './_lib/store.js'

const hits = new Map<string, number[]>()
function limited(ip: string) { // 20 messages a minute per IP, per server instance: protects the Gemini quota
  const now = Date.now(); const w = (hits.get(ip) ?? []).filter(t => now - t < 60_000)
  w.push(now); hits.set(ip, w); if (hits.size > 500) hits.clear()
  return w.length > 20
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
  const reply = await generate(history)
  // Best effort: the chat still works if storage is down. The message text is not written to the ledger.
  try { await appendLedger(getStore(), { who: 'Hardy', what: 'Answered a chat message', allowed_by: 'You', model: 'gemini', kind: 'agents' }) } catch { /* ledger unavailable */ }
  return { body: { reply, model: 'gemini' } }
})
