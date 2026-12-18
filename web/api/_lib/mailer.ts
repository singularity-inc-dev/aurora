// Filled in by the accounts work: two adapters (Resend, SMTP). This part only reports what is configured.
export type EmailProvider = 'resend' | 'smtp' | null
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
