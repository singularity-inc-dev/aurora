import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { authConfigured, verifyToken } from '../api/_lib/auth'
import { issueToken } from './fixtures'
import health from '../api/health'
import { resetStoreForTests } from '../api/_lib/store'

const SAVED = { a: process.env.AUTH_SECRET, s: process.env.SUPABASE_SERVICE_KEY, g: process.env.GEMINI_KEY_1 }
beforeEach(() => { resetStoreForTests(); delete process.env.SUPABASE_URL })
afterEach(() => { process.env.AUTH_SECRET = SAVED.a; for (const [k, v] of [['SUPABASE_SERVICE_KEY', SAVED.s], ['GEMINI_KEY_1', SAVED.g]] as const) v === undefined ? delete process.env[k] : (process.env[k] = v) })
async function call(h: unknown) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method: 'GET', query: {}, headers: {} }, res)
  return { status, json }
}

describe('session signing key', () => {
  it('works with AUTH_SECRET', () => { expect(verifyToken(issueToken('Tom'))?.name).toBe('Tom') })
  it('without AUTH_SECRET: fails closed with a clear error, even if other secrets are set (no fallback)', () => {
    const good = issueToken('Tom')
    delete process.env.AUTH_SECRET
    process.env.SUPABASE_SERVICE_KEY = 'service-key-value-long-enough-12345'; process.env.GEMINI_KEY_1 = 'gemini-key-value-long-enough-12345'
    expect(() => issueToken('Tom')).toThrow(/AUTH_SECRET/)
    expect(() => verifyToken(good)).toThrow(/AUTH_SECRET/)
    expect(authConfigured()).toBe(false)
  })
  it('a token signed with the Supabase or Gemini key (the old fallbacks) is not accepted', () => {
    const good = issueToken('Tom')
    process.env.AUTH_SECRET = 'a-different-secret-for-the-server-1'
    expect(verifyToken(good)).toBeNull()
  })
  it('a too-short AUTH_SECRET is refused', () => {
    process.env.AUTH_SECRET = 'short'
    expect(() => issueToken('Tom')).toThrow(/at least 16/)
  })
  it('health says the secret is missing, without showing anything', async () => {
    delete process.env.AUTH_SECRET
    const r = await call(health)
    expect(r.status).toBe(503); expect(r.json.green).toBe(false); expect(r.json.authSecret).toBe(false)
  })
})
