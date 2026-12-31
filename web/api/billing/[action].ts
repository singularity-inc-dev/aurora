import { q1, route, type Req } from '../_lib/http.js'
import { HttpError } from '../_lib/http.js'
import { checkout, portal, status } from '../_lib/billing/actions.js'
import { refundAsk, refundList } from '../_lib/billing/refunds.js'
import { webhook } from '../_lib/billing/webhook.js'

// ONE function for all billing: /api/billing/checkout, /portal, /status, /refund, /webhook.
// (Vercel Hobby allows 12 functions per deployment; do not add another file under api/.)
// Body parsing is off so the webhook can check Stripe's signature over the exact raw bytes.
export const config = { api: { bodyParser: false } }

const handlers: Record<string, ReturnType<typeof route>> = {
  checkout: route(['POST'], checkout),
  portal: route(['POST'], portal),
  status: route(['GET'], status),
  refund: route(['GET', 'POST'], req => (req.method === 'GET' ? refundList(req) : refundAsk(req))),
  webhook: route(['POST'], webhook),
}
export default async (req: Req, res: any) => {
  const h = handlers[q1(req.query.action) ?? '']
  if (!h) { res.setHeader('Cache-Control', 'no-store'); res.status(404).json({ ok: false, code: 'not_found', message: 'Unknown billing route.' }); return }
  return h(req, res)
}
void HttpError
