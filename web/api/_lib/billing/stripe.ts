import { createHmac, timingSafeEqual } from 'node:crypto'
import { HttpError } from '../http.js'

/** TEST MODE ONLY. A live key is refused outright, and no message or log ever contains a key. */
export function secretKey(): string {
  const k = process.env.STRIPE_SECRET_KEY?.trim()
  if (!k) throw new HttpError(503, 'billing_not_configured', 'Billing is not set up: STRIPE_SECRET_KEY is missing on the server.')
  if (!/^(sk|rk)_test_/.test(k)) throw new HttpError(503, 'live_key_refused', 'Billing runs in Stripe test mode only. The server key is not a test key, so it was not used.')
  return k
}

/** Stripe's form encoding: nested objects and arrays become a[b][0][c]=v. */
export function encode(o: Record<string, unknown>, prefix = '', out: [string, string][] = []): [string, string][] {
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null) continue
    const key = prefix ? `${prefix}[${k}]` : k
    if (Array.isArray(v)) v.forEach((x, i) => (x && typeof x === 'object' ? encode(x as Record<string, unknown>, `${key}[${i}]`, out) : out.push([`${key}[${i}]`, String(x)])))
    else if (typeof v === 'object') encode(v as Record<string, unknown>, key, out)
    else out.push([key, String(v)])
  }
  return out
}

export async function stripe<T = any>(method: 'GET' | 'POST', path: string, params: Record<string, unknown> = {}): Promise<T> {
  const key = secretKey()
  const qs = new URLSearchParams(encode(params)).toString()
  const url = 'https://api.stripe.com/v1' + path + (method === 'GET' && qs ? '?' + qs : '')
  let r: Response
  try {
    r = await fetch(url, { method, signal: AbortSignal.timeout(10_000), headers: { Authorization: `Bearer ${key}`, ...(method === 'POST' ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) }, body: method === 'POST' ? qs : undefined })
  } catch { throw new HttpError(502, 'stripe_unreachable', 'Could not reach Stripe.') }
  let j: any = null
  try { j = await r.json() } catch { /* not JSON */ }
  if (!r.ok) throw new HttpError(502, 'stripe_error', 'Stripe refused the request.', { stripeCode: typeof j?.error?.code === 'string' ? j.error.code : typeof j?.error?.type === 'string' ? j.error.type : 'unknown' })
  return j as T
}

/** Verifies the Stripe-Signature header over the exact raw bytes. 5-minute tolerance, constant-time compare. */
export function verifySignature(raw: string, header: string | undefined, secret: string, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300): boolean {
  if (!header || !secret) return false
  let t = 0; const sigs: string[] = []
  for (const part of header.split(',')) { const i = part.indexOf('='); if (i < 0) continue; const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim(); if (k === 't') t = parseInt(v, 10); else if (k === 'v1') sigs.push(v) }
  if (!t || !sigs.length || Math.abs(nowSec - t) > toleranceSec) return false
  const want = createHmac('sha256', secret).update(`${t}.${raw}`).digest()
  return sigs.some(s => { const got = Buffer.from(s, 'hex'); return got.length === want.length && timingSafeEqual(got, want) })
}
/** For tests: builds a valid header for a body. */
export const signForTest = (raw: string, secret: string, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`

// Prices (cents). Change them here only, and give a changed seat price a new lookup key in actions.ts: Stripe never changes a price that exists.
export const PACK_CREDITS = 500
export const PACK_CENTS = 1000
export const SEAT_CENTS = 1900
export const MAX_SEATS = 50
