export interface Req { method?: string; body?: unknown; query: Record<string, string | string[] | undefined>; headers: Record<string, string | string[] | undefined> }
export interface Res { status(n: number): Res; json(b: unknown): void; setHeader(k: string, v: string): void; end(): void }

let told = 0
/** One mail in 30 minutes to ALERT_EMAIL when Aurora itself breaks: which address and what kind of error, nothing a person typed. */
async function tellOwner(kind: string, req: Req) {
  const to = process.env.ALERT_EMAIL?.trim(); if (!to || Date.now() - told < 30 * 60_000) return; told = Date.now()
  try { const { sendMail } = await import('./mailer.js'), a = q1(req.query.action); await sendMail({ to, subject: 'Aurora has a problem', text: `The server stopped with an error (${kind}) while answering${typeof a === 'string' && /^[a-z-]{1,30}$/.test(a) ? ` "${a}"` : ' a request'} at ${new Date().toISOString()}.\n\nLook at the logs in Vercel, and open /api/health. You get at most one of these mails in 30 minutes.` }) } catch { /* the mail is extra */ }
}

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public extra?: Record<string, unknown>) { super(message) }
}

export function bodyOf(req: Req): Record<string, unknown> {
  const b = req.body
  if (typeof b === 'string') { try { const p = JSON.parse(b); return p && typeof p === 'object' && !Array.isArray(p) ? p : {} } catch { throw new HttpError(400, 'bad_json', 'Body is not valid JSON.') } }
  return b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {}
}
export const str = (v: unknown, max = 200) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null)
export const q1 = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

type Result = { status?: number; body: Record<string, unknown> }

/** Wraps a handler: method check, JSON out, no caching, no secrets or internals in errors or logs. */
export function route(methods: string[], fn: (req: Req) => Promise<Result>) {
  return async (req: Req, res: Res) => {
    res.setHeader('Cache-Control', 'no-store')
    const origin = process.env.ALLOWED_ORIGIN
    if (origin) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Access-Control-Allow-Headers', 'content-type'); res.setHeader('Access-Control-Allow-Methods', [...methods, 'OPTIONS'].join(', ')) }
    if (req.method === 'OPTIONS') { res.status(204).end(); return }
    if (!methods.includes(req.method ?? '')) { res.setHeader('Allow', methods.join(', ')); res.status(405).json({ ok: false, code: 'method', message: 'Method not allowed.' }); return }
    try {
      const r = await fn(req)
      res.status(r.status ?? 200).json({ ok: true, ...r.body })
    } catch (e) {
      if (e instanceof HttpError && e.code === 'storage') { res.status(503).json({ ok: false, code: 'storage_unavailable', message: 'Storage is not connected. Nothing you enter can be saved.' }); return }
      if (e instanceof HttpError) { res.status(e.status).json({ ok: false, code: e.code, message: e.message, ...e.extra }); return }
      console.error('api error:', e instanceof Error ? e.name : 'unknown') // name only, never the message
      await tellOwner(e instanceof Error ? e.name : 'unknown', req)
      res.status(500).json({ ok: false, code: 'server', message: 'Something went wrong on the server.' })
    }
  }
}
