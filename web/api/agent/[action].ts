import { q1, type Req } from '../_lib/http.js'
import next from '../_lib/agent/next.js'
import report from '../_lib/agent/report.js'
import heartbeat from '../_lib/agent/heartbeat.js'
import token from '../_lib/agent/token.js'

// One function for the whole agent API: /api/agent/next, /report, /heartbeat, /token.
// (Vercel's free plan allows 12 functions per deployment, so these four share one.)
const handlers: Record<string, (req: Req, res: any) => Promise<void>> = { next, report, heartbeat, token }
export default async (req: Req, res: any) => {
  const h = handlers[q1(req.query.action) ?? '']
  if (!h) { res.setHeader('Cache-Control', 'no-store'); res.status(404).json({ ok: false, code: 'not_found', message: 'Unknown agent route.' }); return }
  return h(req, res)
}
