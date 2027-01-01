import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { deriveKey } from './auth.js'

/** Secrets other people trust Aurora with (keys, webhook links) are stored encrypted with a key made from AUTH_SECRET and never sent back. */
const key = () => deriveKey('aurora-channel-secrets-v1')
export function seal(text: string): string {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv), body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url')
}
export function unseal(sealed: string | null | undefined): string | null {
  if (!sealed) return null
  try {
    const b = Buffer.from(sealed, 'base64url'), d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12))
    d.setAuthTag(b.subarray(12, 28))
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')
  } catch { return null } // AUTH_SECRET changed: it has to be saved again
}
