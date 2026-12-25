import nodemailer from 'nodemailer'
import { appendFileSync } from 'node:fs'
import { HttpError } from './http.js'

/**
 * One module, two adapters chosen by settings:
 *   Resend  RESEND_API_KEY + EMAIL_FROM
 *   SMTP    SMTP_HOST + SMTP_PORT + SMTP_USER + SMTP_PASS + EMAIL_FROM
 * Neither set: sending is refused with a plain message and nothing is sent. Message text (it carries codes and links) is never logged.
 * Failures are turned into a fixed plain reason; the provider's own error text is dropped, because it can echo the address or the settings.
 */
export type EmailProvider = 'resend' | 'smtp' | null
export interface Mail { to: string; subject: string; text: string; /** content is base64 */ attachments?: Array<{ filename: string; content: string }> }
const has = (k: string) => !!process.env[k]?.trim()
export function emailProvider(): EmailProvider {
  if (has('RESEND_API_KEY') && has('EMAIL_FROM')) return 'resend'
  if (has('SMTP_HOST') && has('SMTP_PORT') && has('SMTP_USER') && has('SMTP_PASS') && has('EMAIL_FROM')) return 'smtp'
  return null
}
/** For /api/health: booleans and setting names only. */
export function emailStatus() {
  const provider = emailProvider()
  const missing: string[] = []
  if (!provider) {
    if (!has('EMAIL_FROM')) missing.push('EMAIL_FROM')
    if (!has('RESEND_API_KEY')) missing.push('RESEND_API_KEY (or the SMTP_* settings)')
  }
  return { configured: provider !== null, provider, missing }
}

// Tests replace the transport; local runs may write to a file with MAIL_TEST_OUTBOX. Both are refused in production.
let transport: ((m: Mail) => Promise<void>) | null = null
export const setMailTransportForTests = (t: ((m: Mail) => Promise<void>) | null) => { transport = t }
const testOutbox = () => (process.env.VERCEL_ENV !== 'production' && process.env.MAIL_TEST_OUTBOX?.trim()) || null
/** True when a message can really be sent right now. */
export const mailReady = () => !!transport || !!testOutbox() || emailProvider() !== null

/** 409, not 5xx: a missing setting is not a server outage, and the page must show this message as it is. */
export const NOT_CONFIGURED = new HttpError(409, 'email_not_configured', 'Email is not switched on for this Aurora server yet, so no message can be sent.')

export type FailReason = 'bad_login' | 'cannot_connect' | 'sender_refused' | 'unknown'
export const REASON_TEXT: Record<FailReason, string> = {
  bad_login: 'the mail provider refused the login (wrong user name, password or key)',
  cannot_connect: 'Aurora could not connect to the mail server (check the host and port)',
  sender_refused: 'the sender address was refused (EMAIL_FROM must be an address the provider lets you send from)',
  unknown: 'the mail provider refused the message',
}
/** Reads only error codes and status numbers, never error text. */
export function reasonOf(e: unknown): FailReason {
  const x = e as { code?: unknown; responseCode?: unknown; command?: unknown; resendStatus?: unknown }
  const code = typeof x?.code === 'string' ? x.code : '', rc = typeof x?.responseCode === 'number' ? x.responseCode : 0, rs = typeof x?.resendStatus === 'number' ? x.resendStatus : 0
  if (code === 'EAUTH' || rc === 535 || rc === 534 || rc === 530 || rs === 401) return 'bad_login'
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'ECONNREFUSED', 'ENOTFOUND', 'EDNS', 'ECONNRESET', 'EHOSTUNREACH', 'ETLS', 'ABORT_ERR', 'TimeoutError'].includes(code) || (e as { name?: string })?.name === 'TimeoutError') return 'cannot_connect'
  if (code === 'EENVELOPE' || [550, 551, 553, 554].includes(rc) || rs === 403 || rs === 422) return 'sender_refused'
  return 'unknown'
}
export class MailFailure extends HttpError {
  constructor(public reason: FailReason) { super(502, 'email_failed', `The email could not be sent: ${REASON_TEXT[reason]}.`) }
}

/** What the last real send or check on THIS server instance showed. Instances do not share it; the test button always makes a fresh one. */
let last: { ok: true; at: number } | { ok: false; at: number; reason: FailReason } | null = null
export const lastMailResult = () => last
export const resetMailResultForTests = () => { last = null }

/** Google shows app passwords in groups of four with spaces; the spaces are not part of the password. Only for smtp.gmail.com. */
export function smtpPass(): string {
  const raw = process.env.SMTP_PASS ?? ''
  return process.env.SMTP_HOST?.trim().toLowerCase() === 'smtp.gmail.com' ? raw.replace(/\s+/g, '') : raw
}
function smtpTransport() {
  const port = parseInt(process.env.SMTP_PORT!, 10)
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST!.trim(), port, secure: port === 465,
    auth: { user: process.env.SMTP_USER!.trim(), pass: smtpPass() },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
  })
}

export async function sendMail(m: Mail): Promise<void> {
  if (transport) return transport(m)
  const file = testOutbox()
  if (file) { appendFileSync(file, JSON.stringify(m) + '\n'); return }
  const provider = emailProvider()
  if (!provider) throw NOT_CONFIGURED
  const from = process.env.EMAIL_FROM!.trim()
  try {
    if (provider === 'resend') {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text, ...(m.attachments ? { attachments: m.attachments } : {}) }),
      })
      if (!r.ok) throw Object.assign(new Error('resend'), { resendStatus: r.status })
    } else {
      await smtpTransport().sendMail({ from, to: m.to, subject: m.subject, text: m.text, attachments: m.attachments?.map(a => ({ filename: a.filename, content: a.content, encoding: 'base64' })) })
    }
    last = { ok: true, at: Date.now() }
  } catch (e) {
    const reason = reasonOf(e)
    last = { ok: false, at: Date.now(), reason }
    throw new MailFailure(reason)
  }
}

export type MailState = { state: 'off' } | { state: 'working' } | { state: 'untested' } | { state: 'failing'; reason: FailReason; text: string }
/**
 * For the admin's Email row. SMTP is checked for real (connect and log in, nothing is sent). Resend cannot be checked without sending,
 * so it shows what the last send on this instance did, or "untested".
 */
export async function mailState(): Promise<MailState & { provider: EmailProvider }> {
  if (transport || testOutbox()) return { state: 'working', provider: null }
  const provider = emailProvider()
  if (!provider) return { state: 'off', provider }
  if (provider === 'smtp') {
    try { await smtpTransport().verify(); last = { ok: true, at: Date.now() }; return { state: 'working', provider } }
    catch (e) { const reason = reasonOf(e); last = { ok: false, at: Date.now(), reason }; return { state: 'failing', reason, text: REASON_TEXT[reason], provider } }
  }
  if (last?.ok === false) return { state: 'failing', reason: last.reason, text: REASON_TEXT[last.reason], provider }
  return { state: last?.ok ? 'working' : 'untested', provider }
}
