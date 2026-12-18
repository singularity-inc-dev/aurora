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

export interface GhResult<T> { status: number; body: T; /** seconds to wait, when GitHub said so (rate limit) */ retryAfter: number | null; rateLimited: boolean }
async function call<T>(token: string, path: string, init: RequestInit = {}): Promise<GhResult<T>> {
  const r = await fetch(`https://api.github.com${path}`, {
    ...init, signal: AbortSignal.timeout(9000),
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'content-type': 'application/json', 'user-agent': 'aurora-hardy' },
  })
  let body: unknown = null
  try { body = await r.json() } catch { /* empty body */ }
  // Rate limits: 429, or 403 with no calls left / a retry-after / the words "rate limit" in GitHub's message.
  const msg = typeof (body as { message?: unknown } | null)?.message === 'string' ? (body as { message: string }).message : ''
  const remaining = r.headers.get('x-ratelimit-remaining'), reset = Number(r.headers.get('x-ratelimit-reset')), ra = Number(r.headers.get('retry-after'))
  const rateLimited = r.status === 429 || (r.status === 403 && (remaining === '0' || Number.isFinite(ra) && ra > 0 && r.headers.has('retry-after') || /rate limit/i.test(msg)))
  const retryAfter = rateLimited ? (r.headers.has('retry-after') && Number.isFinite(ra) ? Math.max(1, Math.ceil(ra)) : Number.isFinite(reset) && reset > 0 ? Math.max(1, Math.ceil(reset - Date.now() / 1000)) : 60) : null
  return { status: r.status, body: body as T, retryAfter, rateLimited }
}
/** GitHub's own one-line reason, made safe to show: plain text, no control characters, at most 240 characters. Nothing else from the body is ever shown. */
export const reasonOf = (body: unknown): string => {
  const m = typeof (body as { message?: unknown } | null)?.message === 'string' ? (body as { message: string }).message : ''
  return m.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240)
}
/** Errors name the step and the HTTP status only: never a response body, never a token. */
export const fail = (step: string, status: number, r?: { rateLimited: boolean; retryAfter: number | null }): never => {
  if (r?.rateLimited) throw new HttpError(429, 'github_rate_limited', `GitHub is limiting how often Aurora can call it. Nothing was merged. Try again in ${r.retryAfter && r.retryAfter > 90 ? Math.ceil(r.retryAfter / 60) + ' minutes' : (r.retryAfter ?? 60) + ' seconds'}.`, { retryAfterSeconds: r.retryAfter ?? 60 })
  throw new HttpError(502, 'github', `GitHub refused the ${step} (HTTP ${status}). Nothing was merged.`)
}
export const asApp = <T>(path: string, init?: RequestInit) => call<T>(appJwt(), path, init)
export const asInstallation = <T>(token: string, path: string, init?: RequestInit) => call<T>(token, path, init)

/** Does this installation exist and cover this repo? Asked of GitHub with the App's own key. */
export async function installationCoversRepo(installationId: string, slug: string): Promise<boolean> {
  const r = await asApp<{ id?: number }>(`/repos/${slug}/installation`)
  if (r.status === 404) return false
  if (r.status !== 200) fail('installation check', r.status, r)
  return String(r.body?.id ?? '') === installationId
}

/** A short-lived token for one repo with the two permissions a merge needs. Returned to the caller only; nothing keeps it. */
export async function installationToken(installationId: string, repoName: string): Promise<string> {
  const r = await asApp<{ token?: string; message?: string }>(`/app/installations/${encodeURIComponent(installationId)}/access_tokens`, { method: 'POST', body: JSON.stringify({ repositories: [repoName], permissions: { contents: 'write', pull_requests: 'write' } }) })
  if (r.status === 404 || (r.status === 403 && /suspend/i.test(r.body?.message ?? ''))) throw new HttpError(409, 'github_disconnected', r.status === 404 ? 'The Aurora GitHub App is no longer installed on this repo, so nothing was merged. An admin must connect GitHub again on the Team page.' : 'The Aurora GitHub App is suspended on this account, so nothing was merged. Un-suspend it on GitHub, then connect again on the Team page.', { disconnect: true })
  if (r.status === 422) throw new HttpError(409, 'github_repo_removed', 'The Aurora GitHub App no longer has access to this repo, so nothing was merged. An admin must connect GitHub again on the Team page and pick the repo.', { disconnect: true })
  if (r.status !== 201 || !r.body?.token) fail('access token', r.status, r)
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
