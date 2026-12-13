import { createHmac, timingSafeEqual } from 'node:crypto'
import { HttpError, type Req } from './http.js'

export const OWNERS = ['asha', 'tom', 'rui'] as const
const TTL_MS = 8 * 3_600_000
const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url')

let fallback: Buffer | null = null
/**
 * Signing key: AUTH_SECRET, else derived (HMAC) from a secret already set on the server, so no new variable is needed.
 * With none of them set (local dev), a random per-process key: tokens die on restart, which is fine for dev.
 */
function key(): Buffer {
  const own = process.env.AUTH_SECRET?.trim()
  const parent = own || process.env.SUPABASE_SERVICE_KEY?.trim() || process.env.GEMINI_KEY_1?.trim()
  if (parent) return createHmac('sha256', parent).update('aurora-session-v1').digest()
  fallback ??= Buffer.from(Array.from({ length: 32 }, () => Math.floor(Math.random() * 256)))
  return Buffer.from(fallback)
}
const sign = (body: string) => createHmac('sha256', key()).update(body).digest()

export function issueToken(owner: string, now = Date.now()): string {
  const body = b64(JSON.stringify({ o: owner, exp: now + TTL_MS }))
  return `${body}.${b64(sign(body))}`
}
export function verifyToken(token: string | undefined, now = Date.now()): string | null {
  if (!token) return null
  const [body, mac] = token.split('.')
  if (!body || !mac) return null
  const want = sign(body), got = Buffer.from(mac, 'base64url')
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null
  try { const j = JSON.parse(Buffer.from(body, 'base64url').toString()) as { o?: string; exp?: number }; return j.o && (OWNERS as readonly string[]).includes(j.o) && typeof j.exp === 'number' && j.exp > now ? j.o : null } catch { return null }
}
/** The owner named by the Bearer token, or 401. Approve, Reject, Hand over and Tick all go through this. */
export function requireOwner(req: Req): string {
  const h = req.headers['authorization']; const v = Array.isArray(h) ? h[0] : h
  const o = verifyToken(v?.startsWith('Bearer ') ? v.slice(7) : undefined)
  if (!o) throw new HttpError(401, 'sign_in', 'Sign in as an owner first.')
  return o
}
/** PIN for an owner: OWNER_PIN_<NAME>, else DEMO_PIN. null = no PIN configured (open demo mode). */
export const pinFor = (owner: string) => process.env[`OWNER_PIN_${owner.toUpperCase()}`]?.trim() || process.env.DEMO_PIN?.trim() || null
export const authMode = () => (OWNERS.some(o => pinFor(o)) ? 'pin' : 'open-demo')
export function pinOk(owner: string, given: unknown): boolean {
  const want = pinFor(owner)
  if (!want) return true
  if (typeof given !== 'string') return false
  const a = Buffer.from(given), b = Buffer.from(want)
  return a.length === b.length && timingSafeEqual(a, b)
}
