import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { HttpError, type Req } from './http.js'
import { DEMO } from './types.js'

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>
const TTL_MS = 8 * 3_600_000
const AGENT_TTL_MS = 7 * 24 * 3_600_000
const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url')

/** Who is calling. `owner` is the member's name in lower case: unique inside a project, used as the task owner. */
export interface Principal { memberId: string; projectId: string; name: string; owner: string; role: 'admin' | 'member'; demo: boolean; agent: boolean }
export const principalOf = (m: { id: string; project_id?: string; projectId?: string; name: string; role: 'admin' | 'member' }): Principal => {
  const projectId = m.projectId ?? m.project_id!
  return { memberId: m.id, projectId, name: m.name, owner: m.name.toLowerCase(), role: m.role, demo: projectId === DEMO, agent: false }
}
/** Sample members of the demo project. They need no PIN and exist only in the demo. */
export const demoPrincipal = (name: string): Principal => principalOf({ id: 'demo-' + name.toLowerCase(), projectId: DEMO, name: name[0].toUpperCase() + name.slice(1).toLowerCase(), role: name.toLowerCase() === 'asha' ? 'admin' : 'member' })

export const AUTH_SECRET_MIN = 16
/** True when the server has a usable signing secret. Health reports this; it never reports the value. */
export const authConfigured = () => (process.env.AUTH_SECRET?.trim().length ?? 0) >= AUTH_SECRET_MIN
/**
 * Signing key: derived (HMAC) from AUTH_SECRET and from nothing else. There is no fallback to any other secret.
 * Without a usable AUTH_SECRET every call that signs or checks a token fails closed with a clear 503.
 */
function key(): Buffer {
  const own = process.env.AUTH_SECRET?.trim()
  if (!own) throw new HttpError(503, 'auth_not_configured', 'Sign-in is switched off: the server has no AUTH_SECRET. Set AUTH_SECRET (at least 16 characters) in the server settings.')
  if (own.length < AUTH_SECRET_MIN) throw new HttpError(503, 'auth_secret_weak', `Sign-in is switched off: AUTH_SECRET must be at least ${AUTH_SECRET_MIN} characters.`)
  return createHmac('sha256', own).update('aurora-session-v1').digest()
}
const sign = (body: string) => createHmac('sha256', key()).update(body).digest()
const pack = (p: Principal, exp: number, agent: boolean) => { const body = b64(JSON.stringify({ m: p.memberId, p: p.projectId, n: p.name, r: p.role, exp, ...(agent ? { k: 'agent' } : {}) })); return `${body}.${b64(sign(body))}` }

/** A session token carrying the member id and project id. A plain name means a demo member. */
export function issueToken(who: Principal | string, now = Date.now()): string { return pack(typeof who === 'string' ? demoPrincipal(who) : who, now + TTL_MS, false) }
/** A per-member agent token: works only on /api/agent/*, never on Approve, Reject, Hand over or Tick. */
export function issueAgentToken(who: Principal | string, now = Date.now()): { token: string; expiresAt: string } {
  const exp = now + AGENT_TTL_MS
  return { token: pack(typeof who === 'string' ? demoPrincipal(who) : who, exp, true), expiresAt: new Date(exp).toISOString() }
}
export function verifyToken(token: string | undefined, now = Date.now(), allowAgent = false): Principal | null {
  if (!token) return null
  const [body, mac] = token.split('.')
  if (!body || !mac) return null
  const want = sign(body), got = Buffer.from(mac, 'base64url')
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null
  try {
    const j = JSON.parse(Buffer.from(body, 'base64url').toString()) as { m?: string; p?: string; n?: string; r?: string; exp?: number; k?: string }
    if (j.k === 'agent' && !allowAgent) return null
    if (!j.m || !j.p || !j.n || (j.r !== 'admin' && j.r !== 'member') || typeof j.exp !== 'number' || j.exp <= now) return null
    return { ...principalOf({ id: j.m, projectId: j.p, name: j.n, role: j.r }), agent: j.k === 'agent' }
  } catch { return null }
}
const bearer = (req: Req) => { const h = req.headers['authorization']; const v = Array.isArray(h) ? h[0] : h; return v?.startsWith('Bearer ') ? v.slice(7) : undefined }
/** The signed-in member, or 401. Approve, Reject, Hand over, Tick and the team routes go through this. */
export function requireOwner(req: Req): Principal {
  const p = verifyToken(bearer(req))
  if (!p) throw new HttpError(401, 'sign_in', 'Sign in first.')
  return p
}
/** The member named by a session token OR an agent token. Only the agent API uses this. */
export function requireAgentOwner(req: Req): Principal {
  const p = verifyToken(bearer(req), Date.now(), true)
  if (!p) throw new HttpError(401, 'sign_in', 'Send a valid agent token or session in the Authorization header.')
  return p
}
/** For read routes: no token = the demo project; a token that fails = 401 (so the screen asks to sign in again). */
export function viewer(req: Req): Principal | null {
  if (!bearer(req)) return null
  return requireOwner(req)
}
export const viewerProject = (req: Req) => viewer(req)?.projectId ?? DEMO

// ---- PINs: scrypt with a random salt per member. The plain PIN and the hash never leave this file's callers' stores.
export const PIN_MIN = 6, PIN_MAX = 64, LOCK_AFTER = 5, LOCK_MS = 10 * 60_000
export const pinValid = (pin: unknown): pin is string => typeof pin === 'string' && pin.length >= PIN_MIN && pin.length <= PIN_MAX
export async function hashPin(pin: string): Promise<{ pin_hash: string; pin_salt: string }> {
  const salt = randomBytes(16)
  return { pin_hash: (await scrypt(pin, salt, 64)).toString('hex'), pin_salt: salt.toString('hex') }
}
export async function checkPin(pin: string, m: { pin_hash: string; pin_salt: string }): Promise<boolean> {
  const got = await scrypt(pin, Buffer.from(m.pin_salt, 'hex'), 64), want = Buffer.from(m.pin_hash, 'hex')
  return got.length === want.length && timingSafeEqual(got, want)
}
/** Burns the same time as a real check, so an unknown name cannot be told apart by speed. */
export async function fakeCheck(pin: string) { await scrypt(pin, Buffer.alloc(16), 64) }
