import { createHmac, createSign, randomBytes, timingSafeEqual } from 'node:crypto'
import { HttpError } from './http.js'
import { deriveKey } from './auth.js'

/**
 * Real merges go through a GitHub App, one installation per team. There is no server-wide token anywhere in this app: a token
 * that could write to any repo a team names would let one team merge into another's. Installation tokens are minted per merge,
 * limited to the one repo and to contents:write + pull_requests:write, kept in memory only, never logged and never stored.
 */
const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url')
const appId = () => process.env.GITHUB_APP_ID?.trim() ?? ''
const privateKey = () => (process.env.GITHUB_APP_PRIVATE_KEY ?? '').replace(/\\n/g, '\n').trim()
export const appSlug = () => { const s = process.env.GITHUB_APP_SLUG?.trim() ?? ''; return /^[A-Za-z0-9-]{1,60}$/.test(s) ? s : '' }
/** All three settings present. If not, the Connect button is hidden and Approve stays ledger-only. */
export const appConfigured = () => /^\d{1,15}$/.test(appId()) && privateKey().includes('PRIVATE KEY') && !!appSlug()

/** The App's own login: RS256, valid for under 10 minutes. */
export function appJwt(now = Date.now()): string {
  const iat = Math.floor(now / 1000) - 30
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' })), body = b64u(JSON.stringify({ iat, exp: iat + 570, iss: appId() }))
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(privateKey())
  return `${head}.${body}.${b64u(sig)}`
}

async function call<T>(token: string, path: string, init: RequestInit = {}): Promise<{ status: number; body: T }> {
  const r = await fetch(`https://api.github.com${path}`, {
    ...init, signal: AbortSignal.timeout(9000),
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'content-type': 'application/json', 'user-agent': 'aurora-hardy' },
  })
  let body: unknown = null
  try { body = await r.json() } catch { /* empty body */ }
  return { status: r.status, body: body as T }
}
/** Errors name the step and the HTTP status only: never a response body, never a token. */
export const fail = (step: string, status: number): never => { throw new HttpError(502, 'github', `GitHub refused the ${step} (HTTP ${status}). Nothing was merged.`) }
export const asApp = <T>(path: string, init?: RequestInit) => call<T>(appJwt(), path, init)
export const asInstallation = <T>(token: string, path: string, init?: RequestInit) => call<T>(token, path, init)

/** Does this installation exist and cover this repo? Asked of GitHub with the App's own key. */
export async function installationCoversRepo(installationId: string, slug: string): Promise<boolean> {
  const r = await asApp<{ id?: number }>(`/repos/${slug}/installation`)
  if (r.status === 404) return false
  if (r.status !== 200) fail('installation check', r.status)
  return String(r.body?.id ?? '') === installationId
}

/** A short-lived token for one repo with the two permissions a merge needs. Returned to the caller only; nothing keeps it. */
export async function installationToken(installationId: string, repoName: string): Promise<string> {
  const r = await asApp<{ token?: string }>(`/app/installations/${encodeURIComponent(installationId)}/access_tokens`, { method: 'POST', body: JSON.stringify({ repositories: [repoName], permissions: { contents: 'write', pull_requests: 'write' } }) })
  if (r.status !== 201 || !r.body?.token) fail('access token', r.status)
  return r.body.token!
}

// ---- the signed "Connect GitHub" state: team, 10-minute expiry, single use ----
const stateKey = () => deriveKey('aurora-github-state-v1')
export const STATE_TTL_MS = 10 * 60_000
export function signState(team: string, nonce: string, now = Date.now()): string {
  const body = b64u(JSON.stringify({ t: team, n: nonce, e: now + STATE_TTL_MS }))
  return `${body}.${b64u(createHmac('sha256', stateKey()).update(body).digest())}`
}
export const newNonce = () => randomBytes(18).toString('base64url')
/** The team and nonce inside a state, or null if it is forged, altered or expired. Single use is enforced by the store (takeGithubNonce). */
export function readState(state: unknown, now = Date.now()): { team: string; nonce: string } | null {
  if (typeof state !== 'string' || state.length > 600) return null
  const [body, sig] = state.split('.')
  if (!body || !sig) return null
  const want = createHmac('sha256', stateKey()).update(body).digest(), got = Buffer.from(sig, 'base64url')
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    if (typeof p.t !== 'string' || typeof p.n !== 'string' || typeof p.e !== 'number' || p.e < now) return null
    return { team: p.t, nonce: p.n }
  } catch { return null }
}

/** Which of the three App settings are missing, by name only. For /api/health and the docs, never for the screen. */
export function appStatus() {
  const missing: string[] = []
  if (!/^\d{1,15}$/.test(appId())) missing.push('GITHUB_APP_ID')
  if (!privateKey().includes('PRIVATE KEY')) missing.push('GITHUB_APP_PRIVATE_KEY')
  if (!appSlug()) missing.push('GITHUB_APP_SLUG')
  return { configured: missing.length === 0, missing }
}
