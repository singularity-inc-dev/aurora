import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const sentVia: any[] = []
vi.mock('nodemailer', () => ({ default: { createTransport: (o: any) => ({
  sendMail: async (m: any) => { if (o.host === 'badlogin.example') throw Object.assign(new Error('Invalid login: 535 secret-pass'), { code: 'EAUTH', responseCode: 535 }); if (o.host === 'down.example') throw Object.assign(new Error('connect ECONNREFUSED 10.0.0.1'), { code: 'ECONNREFUSED' }); if (o.host === 'sender.example') throw Object.assign(new Error('550 5.7.1 not allowed'), { code: 'EENVELOPE', responseCode: 550 }); sentVia.push({ o, m }) },
  verify: async () => { if (o.host === 'badlogin.example') throw Object.assign(new Error('x'), { code: 'EAUTH' }); sentVia.push({ o, verify: true }) },
}) } }))
import team from '../api/team'
import handover from '../api/handover'
import { resetStoreForTests } from '../api/_lib/store'
import { MailFailure, REASON_TEXT, mailState, reasonOf, resetMailResultForTests, setMailTransportForTests, smtpPass, type Mail } from '../api/_lib/mailer'
import { api } from '../src/api'
import { setStorageDown, isStorageDown } from '../src/storage'

async function call(h: unknown, method: string, body?: unknown, headers: Record<string, string> = {}, query: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers }, res)
  return { status, json }
}
const bearer = (t: string) => ({ authorization: 'Bearer ' + t })
const act = (action: string, body: unknown, tok?: string) => call(team, 'POST', body, tok ? bearer(tok) : {}, { action })
const get = (action: string, tok?: string, query: Record<string, string> = {}) => call(team, 'GET', undefined, tok ? bearer(tok) : {}, { action, ...query })
const ENV = ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'RESEND_API_KEY', 'EMAIL_FROM', 'APP_URL', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_TEST_OUTBOX']
let outbox: Mail[] = []
beforeEach(() => { for (const k of ENV) delete process.env[k]; process.env.AUTH_SECRET = 'test-secret-0123456789abcdef'; resetStoreForTests(); resetMailResultForTests(); sentVia.length = 0; outbox = []; setMailTransportForTests(async m => { outbox.push(m) }) })
afterEach(() => { setMailTransportForTests(null); vi.unstubAllGlobals(); setStorageDown(false) })
const mk = async () => (await act('create', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: 'maya-pin-1' })).json
const smtpEnv = (host: string, pass = 'p') => { Object.assign(process.env, { SMTP_HOST: host, SMTP_PORT: '465', SMTP_USER: 'me@gmail.com', SMTP_PASS: pass, EMAIL_FROM: 'me@gmail.com' }); setMailTransportForTests(null) }

describe('B: a missing email setting is not "server down"', () => {
  it('the server answers 409 with its own code and message', async () => {
    setMailTransportForTests(null)
    const m = await mk()
    const r = await act('email-send', {}, m.token)
    expect(r.status).toBe(409); expect(r.json).toMatchObject({ ok: false, code: 'email_not_configured' }); expect(r.json.message).toContain('not switched on')
  })
  const stub = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })))
  it('the client shows a coded JSON answer as a normal error, whatever the status', async () => {
    for (const status of [409, 502, 503]) {
      stub(status, { ok: false, code: 'email_not_configured', message: 'Email is not switched on for this Aurora server yet, so no message can be sent.' })
      const r: any = await api('/team/email-send', { method: 'POST', body: {} })
      expect(r).toMatchObject({ ok: false, down: false, code: 'email_not_configured' }); expect(r.message).toContain('not switched on')
    }
  })
  it('only a missing or non-JSON answer counts as down', async () => {
    stub(502, '<html>Bad gateway</html>'); expect(await api('/x')).toMatchObject({ ok: false, down: true })
    stub(500, { ok: false, message: 'no code' }); expect(await api('/x')).toMatchObject({ ok: false, down: true })
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network') })); expect(await api('/x')).toMatchObject({ ok: false, down: true })
  })
  it('a 503 storage_unavailable still raises the storage banner, and also carries its message', async () => {
    stub(503, { ok: false, code: 'storage_unavailable', message: 'Storage is not connected.' })
    const r: any = await api('/team'); expect(isStorageDown()).toBe(true); expect(r).toMatchObject({ down: false, code: 'storage_unavailable' })
  })
})

describe('D: invites', () => {
  it('with email on: mailed, and the same link is in the reply and in the open list', async () => {
    const m = await mk(); outbox = []
    const r = await act('invite-create', { name: 'Ben', email: 'ben@example.test', role: 'member' }, m.token)
    expect(r.status).toBe(201); expect(r.json.emailed).toBe(true); expect(r.json.link).toContain('#/join/'); expect(outbox[0].text).toContain(r.json.link)
    const list = (await get('invites', m.token)).json.invites
    expect(list).toHaveLength(1); expect(list[0].link).toBe(r.json.link)
    const token = r.json.link.split('/join/')[1]
    expect((await act('join', { token, name: 'Ben', pin: 'ben-pin-123' })).status).toBe(201)
    expect((await get('invites', m.token)).json.invites).toHaveLength(0)
  })
  it('with email off: the invite is kept, the link is returned, the reason says email is not switched on', async () => {
    setMailTransportForTests(null)
    const m = await mk()
    const r = await act('invite-create', { name: 'Ben', email: 'ben@example.test' }, m.token)
    expect(r.status).toBe(201); expect(r.json).toMatchObject({ emailed: false, reason: 'email_off' }); expect(r.json.reasonText).toContain('not switched on'); expect(r.json.link).toContain('#/join/')
    expect((await get('invites', m.token)).json.invites[0].link).toBe(r.json.link)
  })
  it.each([['badlogin.example', 'bad_login', 'login'], ['down.example', 'cannot_connect', 'connect'], ['sender.example', 'sender_refused', 'sender']])('send fails (%s): the invite is kept and the reason is plain and leaks nothing', async (host, reason, word) => {
    const m = await mk()
    smtpEnv(host, 'secret-pass')
    const r = await act('invite-create', { name: 'Ben', email: 'ben@example.test' }, m.token)
    expect(r.status).toBe(201); expect(r.json).toMatchObject({ emailed: false, reason: 'send_failed' })
    expect(r.json.reasonText).toBe(REASON_TEXT[reason as keyof typeof REASON_TEXT]); expect(r.json.reasonText).toContain(word)
    const { invite, link, ...said } = r.json; expect(invite.id && link).toBeTruthy() // random ids can hold any digits, 535 too, so only the words are checked
    expect(JSON.stringify(said)).not.toMatch(/secret-pass|me@gmail|10\.0\.0\.1|ECONN|EAUTH|535/); expect(JSON.stringify(r.json)).not.toMatch(/secret-pass|me@gmail|10\.0\.0\.1|ECONN|EAUTH/)
    expect((await get('invites', m.token)).json.invites[0].link).toBe(r.json.link)
  })
  it('an invite made by the older random-token scheme cannot show its link again (the list says null), and still works as a link', async () => {
    const m = await mk()
    const { getStore } = await import('../api/_lib/store')
    const { createHmac } = await import('node:crypto'); const { deriveKey } = await import('../api/_lib/auth')
    const tok = 'old-random-token-0123456789-abcdefghij', st = getStore()
    await st.insertInvite({ id: crypto.randomUUID(), token_hash: createHmac('sha256', deriveKey('aurora-invite-v1')).update(tok).digest('hex'), team: m.me.projectId, name: 'Old', email: 'old@example.test', role: 'member', agent_tool: 'own', emailed: false, expires_at: new Date(Date.now() + 1e6).toISOString(), used_at: null, revoked_at: null, created_by: 'x', created_at: new Date().toISOString() })
    expect((await get('invites', m.token)).json.invites[0].link).toBeNull()
    expect((await act('join', { token: tok, name: 'Old', pin: 'old-pin-1234' })).status).toBe(201)
  })
  it('only an admin sees links; the join info and the invite reply carry no agent tool', async () => {
    const m = await mk()
    const r = await act('invite-create', { name: 'Ben', email: 'ben@example.test', agentTool: 'own' }, m.token)
    expect(JSON.stringify(r.json)).not.toMatch(/agentTool|agent_tool/)
    const info = await get('join-info', undefined, { token: r.json.link.split('/join/')[1] }); expect(JSON.stringify(info.json)).not.toMatch(/agentTool/)
  })
})

describe('E: email status and test send', () => {
  it('error codes map to plain reasons and never to provider text', () => {
    expect(reasonOf({ code: 'EAUTH' })).toBe('bad_login'); expect(reasonOf({ responseCode: 535 })).toBe('bad_login'); expect(reasonOf({ resendStatus: 401 })).toBe('bad_login')
    expect(reasonOf({ code: 'ECONNREFUSED' })).toBe('cannot_connect'); expect(reasonOf({ code: 'ETIMEDOUT' })).toBe('cannot_connect'); expect(reasonOf({ name: 'TimeoutError' })).toBe('cannot_connect')
    expect(reasonOf({ code: 'EENVELOPE' })).toBe('sender_refused'); expect(reasonOf({ responseCode: 553 })).toBe('sender_refused'); expect(reasonOf({ resendStatus: 403 })).toBe('sender_refused')
    expect(reasonOf(new Error('anything'))).toBe('unknown'); expect(new MailFailure('bad_login').message).not.toMatch(/secret/)
  })
  it('Gmail only: spaces in an app password are removed; other hosts keep the password exactly', () => {
    process.env.SMTP_HOST = 'smtp.gmail.com'; process.env.SMTP_PASS = 'abcd efgh ijkl mnop'; expect(smtpPass()).toBe('abcdefghijklmnop')
    process.env.SMTP_HOST = 'smtp.example.com'; expect(smtpPass()).toBe('abcd efgh ijkl mnop')
  })
  it('Gmail host: the SMTP login really uses the cleaned password', async () => {
    const m = await mk(); smtpEnv('smtp.gmail.com', 'abcd efgh ijkl mnop')
    expect((await act('mail-test', {}, m.token)).status).toBe(200)
    expect(sentVia.find(x => x.m)!.o.auth.pass).toBe('abcdefghijklmnop')
  })
  it('status: not set up, working (SMTP login checked for real, nothing sent), failing with a plain reason', async () => {
    const m = await mk(); setMailTransportForTests(null)
    expect((await get('mail-status', m.token)).json).toMatchObject({ state: 'off' })
    smtpEnv('smtp.example.com'); expect((await get('mail-status', m.token)).json).toMatchObject({ state: 'working', provider: 'smtp' }); expect(sentVia.some(x => x.verify)).toBe(true); expect(sentVia.some(x => x.m)).toBe(false)
    smtpEnv('badlogin.example', 'secret-pass'); const f = await get('mail-status', m.token)
    expect(f.json).toMatchObject({ state: 'failing', reason: 'bad_login' }); expect(JSON.stringify(f.json)).not.toMatch(/secret-pass|me@gmail/)
  })
  it('Resend cannot be checked without sending: "untested" until a send, "failing" after a refused one', async () => {
    const m = await mk(); setMailTransportForTests(null); process.env.RESEND_API_KEY = 're_x'; process.env.EMAIL_FROM = 'a@b.co'
    expect((await get('mail-status', m.token)).json).toMatchObject({ state: 'untested', provider: 'resend' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })))
    expect((await act('mail-test', {}, m.token)).json.code).toBe('email_failed')
    expect((await get('mail-status', m.token)).json).toMatchObject({ state: 'failing', reason: 'bad_login' })
  })
  it('a test email goes to the admin only, 3 an hour counted in the database, and members cannot use it', async () => {
    const m = await mk(); outbox = []
    for (let i = 0; i < 3; i++) { const r = await act('mail-test', {}, m.token); expect(r.status).toBe(200); expect(r.json.sentTo).toMatch(/^m\*+@example\.test$/) }
    expect(outbox.map(x => x.to)).toEqual(['maya@example.test', 'maya@example.test', 'maya@example.test'])
    const r4 = await act('mail-test', {}, m.token); expect(r4.status).toBe(429); expect(r4.json.code).toBe('slow_down'); expect(outbox).toHaveLength(3)
    vi.useFakeTimers(); vi.setSystemTime(Date.now() + 61 * 60_000)
    const again = (await act('signin', { project: 'Acme', name: 'Maya', pin: 'maya-pin-1' })).json.token
    expect((await act('mail-test', {}, again)).status).toBe(200); vi.useRealTimers()
  })
  it('test send with email off is 409; members get 403 on test and on status', async () => {
    const m = await mk()
    const inv = await act('invite-create', { name: 'Ben', email: 'ben@example.test' }, m.token)
    const ben = (await act('join', { token: inv.json.link.split('/join/')[1], name: 'Ben', pin: 'ben-pin-123' })).json
    expect((await act('mail-test', {}, ben.token)).status).toBe(403); expect((await get('mail-status', ben.token)).status).toBe(403)
    setMailTransportForTests(null); expect((await act('mail-test', {}, m.token)).json.code).toBe('email_not_configured')
    expect((await get('mail-status', m.token)).json.state).toBe('off')
  })
  it('mailState with a test transport reports working', async () => { expect((await mailState()).state).toBe('working') })
})

describe('A: the agent tool is asked at handover only', () => {
  it('the handover list no longer carries a default worker; the person chooses per handover', async () => {
    const m = await mk()
    const r = await call(handover, 'GET', undefined, bearer(m.token))
    expect(r.status).toBe(200); expect(r.json.defaultWorker).toBeUndefined()
  })
})
