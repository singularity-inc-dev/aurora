import { createVerify, generateKeyPairSync } from 'node:crypto'
import { vi } from 'vitest'

/** A pretend GitHub that speaks only the App calls Aurora makes. Keys are generated per run; nothing here is a real credential. */
export const APP = { id: '4242', slug: 'aurora-test-app', installation: '99', token: 'ghs_FAKEINSTALLATIONTOKEN' }
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
export const setAppEnv = () => {
  process.env.GITHUB_APP_ID = APP.id; process.env.GITHUB_APP_SLUG = APP.slug
  process.env.GITHUB_APP_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().replace(/\n/g, '\\n') // as hosts store it: one line
}
export const clearAppEnv = () => { for (const k of ['GITHUB_APP_ID', 'GITHUB_APP_SLUG', 'GITHUB_APP_PRIVATE_KEY', 'GITHUB_TOKEN', 'GITHUB_REPO', 'GITHUB_BASE']) delete process.env[k] }

export function jwtOk(auth: string): { ok: boolean; claims?: { iss: string; iat: number; exp: number } } {
  const [h, p, s] = auth.replace('Bearer ', '').split('.')
  if (!h || !p || !s) return { ok: false }
  const v = createVerify('RSA-SHA256').update(`${h}.${p}`)
  if (!v.verify(publicKey, Buffer.from(s, 'base64url'))) return { ok: false }
  return { ok: true, claims: JSON.parse(Buffer.from(p, 'base64url').toString()) }
}

export interface Seen { method: string; url: string; auth: string; body: string }
/** covers: the repo slug the installation covers. refSha: what the branch on GitHub points at. */
/** override: answer a call yourself (return null to let the normal fake answer). Used to play GitHub's edge cases. */
export function fakeGithub(opts: { covers?: string; refSha?: string; mergeStatus?: number; override?: (u: string, method: string, auth: string) => Response | null } = {}) {
  const seen: Seen[] = []
  const f = vi.fn(async (url: string, init: any = {}) => {
    const u = String(url).replace('https://api.github.com', ''), method = init.method ?? 'GET', auth = init.headers?.authorization ?? ''
    seen.push({ method, url: u, auth, body: init.body ?? '' })
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })
    const o = opts.override?.(u, method, auth); if (o) return o
    let m
    if ((m = /^\/repos\/([^/]+\/[^/]+)\/installation$/.exec(u))) { if (!jwtOk(auth).ok) return json({}, 401); return opts.covers && m[1].toLowerCase() === opts.covers.toLowerCase() ? json({ id: Number(APP.installation) }) : json({ message: 'Not Found' }, 404) }
    if (u === `/app/installations/${APP.installation}/access_tokens` && method === 'POST') { if (!jwtOk(auth).ok) return json({}, 401); return json({ token: APP.token }, 201) }
    if (auth !== `Bearer ${APP.token}`) return json({ message: 'Bad credentials' }, 401)
    if (/^\/repos\/[^/]+\/[^/?]+$/.test(u)) return json({ default_branch: 'trunk' })
    if (u.includes('/git/ref/')) return json({ object: { sha: opts.refSha ?? '' } })
    if (u.includes('/pulls?')) return json([])
    if (u.endsWith('/pulls')) return json({ number: 7 }, 201)
    if (u.includes('/merge')) return opts.mergeStatus && opts.mergeStatus !== 200 ? json({ message: 'blocked' }, opts.mergeStatus) : json({ merged: true, sha: 'c'.repeat(40) })
    return json({}, 404)
  })
  return { f, seen }
}
