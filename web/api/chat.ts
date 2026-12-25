import { HttpError, bodyOf, route, str } from './_lib/http.js'
import { requireMember } from './_lib/auth.js'
import { askHardy } from './_lib/ask.js'
import { limit } from './_lib/ratelimit.js'

export default route(['POST'], async req => {
  limit(req, 'chat', 20) // 20 messages a minute per caller address: protects the Gemini quota
  const me = await requireMember(req)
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

  return { body: { ...(await askHardy(me, message, history)) } }
})
