import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { HttpError } from './http.js'
import { deriveKey } from './auth.js'
import type { Store } from './store.js'
import type { OtpPurpose, OtpRow } from './types.js'

/**
 * One-time codes.
 *  - 6 digits from crypto random; only an HMAC of the code (keyed from AUTH_SECRET) is stored.
 *  - Lives 10 minutes, 5 wrong tries, single use. Bound to purpose + team + member (the HMAC covers all three plus the row id).
 *  - Sends are counted in the database: at most 3 per hour per member and per address.
 *  - Every refusal says the same thing, so a wrong code, an old code and a used code cannot be told apart.
 */
export const OTP_TTL_MS = 10 * 60_000, OTP_TRIES = 5, OTP_SENDS_PER_HOUR = 3
export const BAD_CODE = new HttpError(400, 'bad_code', 'That code is not right or has expired.')

const mac = (o: { id: string; purpose: string; team: string; subject: string }, code: string) =>
  createHmac('sha256', deriveKey('aurora-otp-v1')).update(`${o.id}|${o.purpose}|${o.team}|${o.subject}|${code}`).digest()

/** Refuses when 3 codes were already made in the last hour for this member or this address. */
export async function checkSendLimit(store: Store, subject: string, email: string, now = Date.now()) {
  const since = new Date(now - 3_600_000).toISOString()
  if ((await store.otpCount({ subject }, since)) >= OTP_SENDS_PER_HOUR || (await store.otpCount({ email: email.toLowerCase() }, since)) >= OTP_SENDS_PER_HOUR)
    throw new HttpError(429, 'slow_down', 'Too many codes were requested. Try again in an hour.')
}

/** Makes and stores a code. Returns the plain code ONCE, for the email, and the row id the browser keeps. */
export async function createOtp(store: Store, o: { purpose: OtpPurpose; subject: string; team: string; email: string; meta?: Record<string, unknown> }, now = Date.now()): Promise<{ id: string; code: string }> {
  await checkSendLimit(store, o.subject, o.email, now)
  const id = crypto.randomUUID(), code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  const row: OtpRow = { id, purpose: o.purpose, subject: o.subject, team: o.team, email: o.email.toLowerCase(), code_hash: mac({ id, ...o }, code).toString('hex'), attempts: 0, expires_at: new Date(now + OTP_TTL_MS).toISOString(), consumed_at: null, created_at: new Date(now).toISOString(), meta: o.meta ?? null }
  await store.insertOtp(row)
  return { id, code }
}

/** Checks a code and uses it up. Returns the row (with its meta) or throws the one generic error. */
export async function consumeOtp(store: Store, id: unknown, code: unknown, want: { purpose: OtpPurpose; subject?: string; team?: string }, now = Date.now()): Promise<OtpRow> {
  if (typeof id !== 'string' || typeof code !== 'string' || !/^\d{6}$/.test(code)) throw BAD_CODE
  const row = await store.otp(id)
  if (!row || row.purpose !== want.purpose || row.consumed_at || Date.parse(row.expires_at) <= now || row.attempts >= OTP_TRIES) throw BAD_CODE
  if ((want.subject && row.subject !== want.subject) || (want.team && row.team !== want.team)) throw BAD_CODE
  // Count the try first (compare-and-set), so parallel guesses cannot get past 5.
  if (!(await store.patchOtp(id, { attempts: row.attempts + 1 }, { attempts: row.attempts, consumed_at: null }))) throw BAD_CODE
  const a = mac(row, code), b = Buffer.from(row.code_hash, 'hex')
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw BAD_CODE
  if (!(await store.patchOtp(id, { consumed_at: new Date(now).toISOString() }, { consumed_at: null }))) throw BAD_CODE
  return row
}
