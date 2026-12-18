import nodemailer from 'nodemailer'
import { appendFileSync } from 'node:fs'
import { HttpError } from './http.js'

/**
 * One module, two adapters chosen by settings:
 *   Resend  RESEND_API_KEY + EMAIL_FROM
 *   SMTP    SMTP_HOST + SMTP_PORT + SMTP_USER + SMTP_PASS + EMAIL_FROM
 * Neither set: sending is refused with a plain message and nothing is sent. Message text (it carries codes and links) is never logged.
 */
export type EmailProvider = 'resend' | 'smtp' | null
export interface Mail { to: string; subject: string; text: string }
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

export const NOT_CONFIGURED = new HttpError(503, 'email_not_configured', 'Email is not set up on this Aurora server yet, so no message can be sent.')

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
        body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text }),
      })
      if (!r.ok) throw new Error('resend ' + r.status)
      return
    }
    const port = parseInt(process.env.SMTP_PORT!, 10)
    const t = nodemailer.createTransport({
      host: process.env.SMTP_HOST!.trim(), port, secure: port === 465,
      auth: { user: process.env.SMTP_USER!.trim(), pass: process.env.SMTP_PASS! },
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
    })
    await t.sendMail({ from, to: m.to, subject: m.subject, text: m.text })
  } catch {
    // The reason is dropped on purpose: provider errors can echo the address or the settings.
    throw new HttpError(502, 'email_failed', 'The email could not be sent. Try again in a moment.')
  }
}
