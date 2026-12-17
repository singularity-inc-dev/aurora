import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import health from '../api/health'
import { resetStoreForTests } from '../api/_lib/store'

async function call(h: unknown, method: string) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, query: {}, headers: {} }, res)
  return { status, json }
}
const URL_ = 'https://secret-project-ref.supabase.co', KEY = 'SERVICE-KEY-VALUE-123456'
beforeEach(() => { process.env.SUPABASE_URL = URL_; process.env.SUPABASE_SERVICE_KEY = KEY; resetStoreForTests() })
afterEach(() => { vi.unstubAllGlobals(); delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY; resetStoreForTests() })

describe('/api/health storage reason', () => {
  const cases: Array<[string, () => Promise<Response>, string]> = [
    ['rejected key', async () => new Response('{"message":"Invalid API key SERVICE-KEY-VALUE-123456"}', { status: 401 }), 'auth_rejected'],
    ['missing table', async () => new Response('{}', { status: 404 }), 'schema_missing'],
    ['upstream down', async () => new Response('oops', { status: 503 }), 'upstream_error'],
    ['network failure', async () => { throw new TypeError(`fetch failed ${URL_} ${KEY}`) }, 'unreachable'],
    ['timeout', async () => { const e = new Error('t'); e.name = 'TimeoutError'; throw e }, 'timeout'],
  ]
  for (const [name, f, code] of cases) {
    it(`${name} -> ${code}, and the answer holds no key or address`, async () => {
      vi.stubGlobal('fetch', vi.fn(f))
      const r = await call(health, 'GET')
      expect(r.status).toBe(503)
      expect(r.json.green).toBe(false)
      expect(r.json.storageReason).toBe(code)
      const text = JSON.stringify(r.json)
      expect(text).not.toContain(KEY); expect(text).not.toContain('secret-project-ref'); expect(text).not.toContain('supabase.co')
    })
  }
  it('no reason is reported when storage is fine', async () => {
    delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY; resetStoreForTests()
    const r = await call(health, 'GET')
    expect(r.status).toBe(200); expect(r.json.storageReason).toBeUndefined()
  })
})
