import { q1, type Req } from '../_lib/http.js'
import next from '../_lib/agent/next.js'
import report from '../_lib/agent/report.js'
import heartbeat from '../_lib/agent/heartbeat.js'
import token from '../_lib/agent/token.js'
import step from '../_lib/agent/step.js'
import tool from '../_lib/agent/tool.js'
import { clientIp, hit } from '../_lib/ratelimit.js'

// One function for the whole agent API: /api/agent/next, /report, /heartbeat, /token, /step, /tool.
// (Vercel's free plan allows 12 functions per deployment, so these share one.)
const handlers: Record<string, (req: Req, res: any) => Promise<void>> = { next, report, heartbeat, token, step, tool }
export default async (req: Req, res: any) => {
  const h = handlers[q1(req.query.action) ?? '']
  if (!h) { res.setHeader('Cache-Control', 'no-store'); res.status(404).json({ ok: false, code: 'not_found', message: 'Unknown agent route.' }); return }
  // Rate limit per caller address (an agent polls and sends heartbeats every few minutes, so this is generous).
  const wait = hit('agent', clientIp(req), 240, 60_000)
  if (wait) { res.setHeader('Cache-Control', 'no-store'); res.setHeader('Retry-After', String(wait)); res.status(429).json({ ok: false, code: 'slow_down', message: `Too many requests. Try again in ${wait} s.`, retryAfterSeconds: wait }); return }
  return h(req, res)
}
