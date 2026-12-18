import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import team from '../api/team'
import health from '../api/health'
import ledger from '../api/ledger'
import handover from '../api/handover'
import { resetStoreForTests } from '../api/_lib/store'
import { clearAppEnv } from './githubFake'
import { issueToken } from '../api/_lib/auth'

async function call(h: unknown, method: string, body?: unknown, headers: Record<string, string> = {}, query: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers }, res)
  return { status, json }
}
const ENV = ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'VERCEL_ENV', 'RESEND_API_KEY', 'EMAIL_FROM', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS']
beforeEach(() => { for (const k of ENV) delete process.env[k]; clearAppEnv(); process.env.AUTH_SECRET = 'test-secret-0123456789abcdef'; resetStoreForTests() })
afterEach(() => { vi.unstubAllGlobals(); for (const k of ENV) delete process.env[k]; resetStoreForTests() })

describe('production never falls back to memory', () => {
  it('in memory mode (local and tests) a team is created as before', async () => {
    const r = await call(team, 'POST', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: 'maya-pin-1' }, {}, { action: 'create' })
    expect(r.status).toBe(201)
  })
  it('VERCEL_ENV=production without Supabase settings: every route answers 503 storage_unavailable and nothing is created', async () => {
    process.env.VERCEL_ENV = 'production'
    for (const [h, m, q] of [[team, 'POST', { action: 'create' }], [team, 'POST', { action: 'signin' }], [team, 'POST', { action: 'waitlist' }], [ledger, 'GET', {}], [handover, 'GET', {}]] as const) {
      const r = await call(h, m, { project: 'Acme', name: 'Maya', pin: 'maya-pin-1', email: 'a@b.co', team_size: '2-4' }, { authorization: 'Bearer ' + issueToken({ memberId: 'm', projectId: 'p', name: 'Maya', owner: 'maya', role: 'admin', agent: false }) }, q as any)
      expect(r.status, JSON.stringify(q)).toBe(503); expect(r.json.code).toBe('storage_unavailable'); expect(r.json.message).toBe('Storage is not connected. Nothing you enter can be saved.')
    }
  })
  it('Supabase set but unreachable / rejecting: 503 storage_unavailable, with no address or key in the answer', async () => {
    process.env.SUPABASE_URL = 'https://secret-project.supabase.co'; process.env.SUPABASE_SERVICE_KEY = 'service-key-VALUE'
    for (const failing of [async () => { throw new Error('connect ECONNREFUSED secret-project.supabase.co') }, async () => new Response('{}', { status: 401 }), async () => new Response('{}', { status: 502 })]) {
      resetStoreForTests(); vi.stubGlobal('fetch', vi.fn(failing))
      const r = await call(team, 'POST', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: 'maya-pin-1' }, {}, { action: 'create' })
      expect(r.status).toBe(503); expect(r.json.code).toBe('storage_unavailable')
      expect(JSON.stringify(r.json)).not.toMatch(/secret-project|service-key/)
    }
  })
})

describe('/api/health', () => {
  it('production without storage: not green, storage "missing", no crash', async () => {
    process.env.VERCEL_ENV = 'production'
    const r = await call(health, 'GET')
    expect(r.status).toBe(503); expect(r.json).toMatchObject({ green: false, storage: 'missing', storageOk: false, authSecret: true })
    expect(r.json.githubApp).toEqual({ configured: false, missing: ['GITHUB_APP_ID', 'GITHUB_APP_PRIVATE_KEY', 'GITHUB_APP_SLUG'] })
    expect(r.json.email).toMatchObject({ configured: false, provider: null })
  })
  it('reports each table and column the code needs, naming the migration that adds it', async () => {
    process.env.SUPABASE_URL = 'https://x.supabase.co'; process.env.SUPABASE_SERVICE_KEY = 'k'
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const u = String(url)
      if (/select=(email|email_verified_at|code_hash|token_hash|status)\b/.test(u) || u.includes('github_installation_id') || u.includes('ledger_erased')) return new Response('{"code":"42703"}', { status: 400 })
      return new Response('[]', { status: 200 })
    }))
    const r = await call(health, 'GET')
    expect(r.json.schema.ok).toBe(false)
    expect(r.json.schema.missingMigrations).toEqual(['008', '010', '011'])
    expect(r.json.schema.checks['otp_codes.code_hash']).toMatchObject({ migration: '011', state: 'missing' })
    expect(r.json.schema.checks['projects.repo_url']).toMatchObject({ migration: '006', state: 'ok' })
    expect(JSON.stringify(r.json)).not.toMatch(/x\.supabase\.co/)
  })
  it('everything present and configured: green, with the provider and App settings reported as booleans', async () => {
    process.env.SUPABASE_URL = 'https://x.supabase.co'; process.env.SUPABASE_SERVICE_KEY = 'k'; process.env.RESEND_API_KEY = 're_x'; process.env.EMAIL_FROM = 'a@b.co'
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[]', { status: 200 })))
    const r = await call(health, 'GET')
    expect(r.status).toBe(200); expect(r.json).toMatchObject({ green: true, storage: 'supabase', email: { configured: true, provider: 'resend', missing: [] } })
    expect(JSON.stringify(r.json)).not.toContain('re_x')
  })
})
