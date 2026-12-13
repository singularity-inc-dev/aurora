import type { Req } from '../http.js'
import { HttpError } from '../http.js'

/** The request body as the exact text that was sent (bodyParser is off for this function). */
export async function rawBody(req: Req, allowParsed = true): Promise<string> {
  const b = req.body as unknown
  if (typeof b === 'string') return b
  if (b instanceof Uint8Array) return Buffer.from(b).toString('utf8')
  if (b && typeof b === 'object') { if (!allowParsed) return ''; return JSON.stringify(b) } // a body something else already parsed: fine for checkout/portal, never trusted for the webhook signature
  const s = req as unknown as AsyncIterable<Buffer | string>
  if (typeof (s as any)?.[Symbol.asyncIterator] !== 'function') return ''
  let n = 0; const parts: Buffer[] = []
  for await (const c of s) { const buf = Buffer.isBuffer(c) ? c : Buffer.from(c); n += buf.length; if (n > 1_000_000) throw new HttpError(413, 'too_big', 'Request body too large.'); parts.push(buf) }
  return Buffer.concat(parts).toString('utf8')
}
export async function jsonBody(req: Req): Promise<Record<string, unknown>> {
  const t = await rawBody(req)
  if (!t.trim()) return {}
  try { const p = JSON.parse(t); return p && typeof p === 'object' && !Array.isArray(p) ? p : {} } catch { throw new HttpError(400, 'bad_json', 'Body is not valid JSON.') }
}
