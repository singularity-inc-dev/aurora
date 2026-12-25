import { HttpError, type Req } from './http.js'

/**
 * Basic rate limiting: a sliding window per bucket and caller, kept in memory.
 * Honest limit: Vercel runs several instances and restarts them, so each instance counts on its own. That stops a
 * script hammering one instance (PIN guessing, quota burning); it is not a global quota. A shared counter would need storage.
 */
const hits = new Map<string, number[]>()
const MAX_KEYS = 5000

/** The caller's address. Vercel sets these headers itself; locally there is none, so everyone shares one key. */
export function clientIp(req: Req): string {
  const h = (k: string) => { const v = req.headers[k]; return (Array.isArray(v) ? v[0] : v)?.split(',')[0].trim() }
  return h('x-vercel-forwarded-for') || h('x-forwarded-for') || h('x-real-ip') || 'local'
}

/** Counts one call. Returns 0 when allowed, else the seconds to wait. */
export function hit(bucket: string, who: string, limit: number, windowMs: number, now = Date.now()): number {
  const key = `${bucket}|${who}`
  const w = (hits.get(key) ?? []).filter(t => now - t < windowMs)
  if (w.length >= limit) { hits.set(key, w); return Math.max(1, Math.ceil((w[0] + windowMs - now) / 1000)) }
  w.push(now); hits.set(key, w)
  if (hits.size > MAX_KEYS) for (const [k, v] of hits) { if (!v.length || now - v[v.length - 1] >= windowMs) hits.delete(k); if (hits.size <= MAX_KEYS / 2) break }
  return 0
}

/** Throws a 429 the screens show as a plain message. */
/** `who` = the signed-in person. Without it the caller's address counts, and a whole office behind one address shares the limit. */
export function limit(req: Req, bucket: string, max: number, windowMs = 60_000, who?: string): void {
  const wait = hit(bucket, who ?? clientIp(req), max, windowMs)
  if (wait) throw new HttpError(429, 'slow_down', `Too many requests. Try again in ${wait} s.`, { retryAfterSeconds: wait })
}
export function resetRateLimits() { hits.clear() }
