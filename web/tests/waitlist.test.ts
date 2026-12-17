import { describe, it, expect, beforeEach } from 'vitest'
import handler from '../api/team'
import { getStore } from '../api/_lib/store'

const post = async (body: unknown, ip = '1.1.1.1') => {
  const res: any = { code: 200, body: null, setHeader() {}, status(n: number) { this.code = n; return this }, json(b: unknown) { this.body = b }, end() {} }
  await handler({ method: 'POST', body, query: { action: 'waitlist' }, headers: { 'x-forwarded-for': ip } } as any, res)
  return res
}
describe('landing page list (/api/waitlist)', () => {
  beforeEach(() => { delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY })
  it('adds an email once; the same email again is a duplicate (any letter case)', async () => {
    const a = await post({ email: 'Ana@Example.com', teamSize: '2-4', answer: 'tests' })
    expect(a.code).toBe(200); expect(a.body).toMatchObject({ ok: true, status: 'created' })
    const b = await post({ email: 'ana@example.com', teamSize: 'solo' })
    expect(b.body).toMatchObject({ ok: true, status: 'duplicate' })
    expect((getStore() as any).wl.filter((x: any) => x.email === 'ana@example.com').length).toBe(1)
  })
  it('rejects a bad email, a bad team size and a long answer, naming the fields', async () => {
    const r = await post({ email: 'nope', teamSize: '3', answer: 'x'.repeat(301) }, '2.2.2.2')
    expect(r.code).toBe(400); expect(Object.keys(r.body.fields).sort()).toEqual(['answer', 'email', 'teamSize'])
  })
  it('a filled honeypot looks like success and stores nothing', async () => {
    const r = await post({ email: 'bot@example.com', teamSize: 'solo', website: 'http://spam' }, '3.3.3.3')
    expect(r.body).toMatchObject({ ok: true })
    expect((getStore() as any).wl.some((x: any) => x.email === 'bot@example.com')).toBe(false)
  })
  it('is rate limited (5 a minute per address)', async () => {
    let last: any
    for (let i = 0; i < 7; i++) last = await post({ email: `u${i}@example.com`, teamSize: 'solo' }, '4.4.4.4')
    expect(last.code).toBe(429)
  })
})
