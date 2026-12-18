import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const sent: any[] = []
vi.mock('nodemailer', () => ({ default: { createTransport: (o: any) => ({ sendMail: async (m: any) => { if (o.host === 'fail.example') throw new Error('boom secret-host'); sent.push({ o, m }) } }) } }))
import { emailProvider, emailStatus, mailReady, sendMail, setMailTransportForTests } from '../api/_lib/mailer'

const ENV = ['RESEND_API_KEY', 'EMAIL_FROM', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_TEST_OUTBOX']
beforeEach(() => { for (const k of ENV) delete process.env[k]; sent.length = 0; setMailTransportForTests(null) })
afterEach(() => { vi.unstubAllGlobals() })
const MAIL = { to: 'a@b.co', subject: 'Hi', text: 'Your Aurora code is 123456' }

describe('mailer adapters', () => {
  it('neither provider set: not ready, sending is refused with a plain code, and health lists setting names only', async () => {
    expect(emailProvider()).toBeNull(); expect(mailReady()).toBe(false)
    await expect(sendMail(MAIL)).rejects.toMatchObject({ status: 409, code: 'email_not_configured' })
    expect(emailStatus()).toEqual({ configured: false, provider: null, missing: ['EMAIL_FROM', 'RESEND_API_KEY (or the SMTP_* settings)'] })
  })
  it('Resend: one POST with the key in the header, the message in the body', async () => {
    process.env.RESEND_API_KEY = 're_secret'; process.env.EMAIL_FROM = 'Aurora <hi@x.co>'
    const f = vi.fn(async () => new Response('{}', { status: 200 })); vi.stubGlobal('fetch', f)
    await sendMail(MAIL)
    const [url, init] = f.mock.calls[0] as any
    expect(url).toBe('https://api.resend.com/emails'); expect(init.headers.Authorization).toBe('Bearer re_secret')
    expect(JSON.parse(init.body)).toMatchObject({ from: 'Aurora <hi@x.co>', to: ['a@b.co'], subject: 'Hi' })
    expect(emailStatus()).toMatchObject({ configured: true, provider: 'resend' })
  })
  it('Resend failing says only "could not be sent", with no key, address or provider text', async () => {
    process.env.RESEND_API_KEY = 're_secret'; process.env.EMAIL_FROM = 'hi@x.co'
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"message":"bad key re_secret to a@b.co"}', { status: 403 })))
    const e: any = await sendMail(MAIL).catch(x => x)
    expect(e.status).toBe(502); expect(e.code).toBe('email_failed'); expect(JSON.stringify([e.message, e.extra])).not.toMatch(/re_secret|a@b\.co/)
  })
  it('SMTP: needs all five settings; port 465 is implicit TLS; a failure leaks nothing', async () => {
    process.env.SMTP_HOST = 'smtp.example'; process.env.SMTP_PORT = '465'; process.env.SMTP_USER = 'u'; process.env.SMTP_PASS = 'p'
    expect(emailProvider()).toBeNull() // EMAIL_FROM is still missing
    process.env.EMAIL_FROM = 'hi@x.co'
    expect(emailProvider()).toBe('smtp')
    await sendMail(MAIL)
    expect(sent[0].o).toMatchObject({ host: 'smtp.example', port: 465, secure: true, auth: { user: 'u', pass: 'p' } })
    expect(sent[0].m).toMatchObject({ from: 'hi@x.co', to: 'a@b.co' })
    process.env.SMTP_HOST = 'fail.example'
    const e: any = await sendMail(MAIL).catch(x => x)
    expect(e.code).toBe('email_failed'); expect(e.message).not.toMatch(/boom|secret-host/)
  })
  it('the test outbox is refused in production', async () => {
    process.env.MAIL_TEST_OUTBOX = '/tmp/should-not-be-used'; process.env.VERCEL_ENV = 'production'
    expect(mailReady()).toBe(false); delete process.env.VERCEL_ENV
  })
  it('a code in a message is never written to the console', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(k => vi.spyOn(console, k).mockImplementation(() => {}))
    setMailTransportForTests(async () => { /* captured elsewhere */ })
    await sendMail(MAIL)
    for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toContain('123456')
    vi.restoreAllMocks()
  })
})
