import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { invitePerson } from './people'
import team from '../api/team'
import handover from '../api/handover'
import approve from '../api/approve'
import tick from '../api/tick'
import report from '../api/_lib/agent/report'
import agentToken from '../api/_lib/agent/token'
import { getStore } from '../api/_lib/store'
import { signState, readState, newNonce, appConfigured, appJwt } from '../api/_lib/githubapp'
import { APP, clearAppEnv, fakeGithub, jwtOk, setAppEnv } from './githubFake'
import { reseed } from './fixtures'

async function call(h: unknown, method: string, body?: unknown, headers: Record<string, string> = {}, query: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers }, res)
  return { status, json }
}
const bearer = (t: string) => ({ authorization: 'Bearer ' + t })
const act = (action: string, body: unknown, tok?: string) => call(team, 'POST', body, tok ? bearer(tok) : {}, { action })
const SHA = 'a'.repeat(40)
const mk = async (repo: string | null = 'acme/app') => {
  const maya = (await act('create', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: 'maya-pin-1' })).json
  await invitePerson(act, maya.token, 'Ben', 'ben-pin-123')
  const ben = (await act('signin', { project: 'Acme', name: 'Ben', email: 'ben@example.test', pin: 'ben-pin-123' })).json
  if (repo) await act('repo', { url: repo }, maya.token)
  return { maya, ben, id: maya.me.projectId as string }
}
const stateOf = (url: string) => new URL(url).searchParams.get('state')!

beforeEach(async () => { clearAppEnv(); delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY; process.env.AUTH_SECRET = 'test-secret-0123456789abcdef'; await reseed() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); clearAppEnv() })

describe('the Connect button is off until the server has the App', () => {
  it('GET /team says whether real merges are switched on, and connecting is refused when they are not', async () => {
    const { maya } = await mk()
    expect((await call(team, 'GET', undefined, bearer(maya.token))).json.github).toEqual({ appOn: false, connected: false })
    const r = await act('github-connect', {}, maya.token)
    expect(r.status).toBe(503); expect(r.json.message).toBe('Real merges are not switched on for this Aurora server yet. Approvals are recorded in the ledger only.')
    setAppEnv()
    expect((await call(team, 'GET', undefined, bearer(maya.token))).json.github).toEqual({ appOn: true, connected: false })
  })
  it('all three settings are needed', () => {
    setAppEnv(); expect(appConfigured()).toBe(true)
    for (const k of ['GITHUB_APP_ID', 'GITHUB_APP_PRIVATE_KEY', 'GITHUB_APP_SLUG']) { setAppEnv(); delete process.env[k]; expect(appConfigured(), k).toBe(false) }
  })
})

describe('connecting GitHub', () => {
  it('sends the admin to the App install page with a signed state; nobody else can start it', async () => {
    setAppEnv(); const { maya, ben } = await mk()
    const r = await act('github-connect', {}, maya.token)
    expect(r.status).toBe(200)
    const u = new URL(r.json.url)
    expect(u.origin + u.pathname).toBe(`https://github.com/apps/${APP.slug}/installations/new`)
    expect(readState(stateOf(r.json.url))).toMatchObject({ team: maya.me.projectId })
    expect((await act('github-connect', {}, ben.token)).status).toBe(403)
    expect((await act('github-connect', {})).status).toBe(401)
  })
  it('needs a linked repo first', async () => {
    setAppEnv(); const { maya } = await mk(null)
    const r = await act('github-connect', {}, maya.token)
    expect(r.status).toBe(409); expect(r.json.code).toBe('no_repo')
  })
  it('the return is checked with GitHub (using the App key) and only then is the installation stored', async () => {
    setAppEnv(); const { maya, id } = await mk()
    const g = fakeGithub({ covers: 'acme/app' }); vi.stubGlobal('fetch', g.f)
    const url = (await act('github-connect', {}, maya.token)).json.url
    expect((await getStore().project(id))!.github_installation_id ?? null).toBeNull()
    const r = await act('github-return', { installationId: APP.installation, state: stateOf(url) }, maya.token)
    expect(r.status).toBe(200); expect(r.json).toMatchObject({ connected: true, slug: 'acme/app' })
    expect((await getStore().project(id))!.github_installation_id).toBe(APP.installation)
    expect((await call(team, 'GET', undefined, bearer(maya.token))).json.github.connected).toBe(true)
    const ask = g.seen.find(x => x.url === '/repos/acme/app/installation')!
    const j = jwtOk(ask.auth); expect(j.ok).toBe(true)                        // signed with the App's private key
    expect(j.claims!.iss).toBe(APP.id); expect(j.claims!.exp - j.claims!.iat).toBeLessThanOrEqual(600)
  })
  it('an installation that does not cover the linked repo is refused and nothing is stored', async () => {
    setAppEnv(); const { maya, id } = await mk()
    vi.stubGlobal('fetch', fakeGithub({ covers: 'someone/else' }).f)
    const url = (await act('github-connect', {}, maya.token)).json.url
    const r = await act('github-return', { installationId: APP.installation, state: stateOf(url) }, maya.token)
    expect(r.status).toBe(400); expect(r.json.code).toBe('not_covered')
    expect((await getStore().project(id))!.github_installation_id ?? null).toBeNull()
  })
  it('a made-up installation id is refused (GitHub says the repo has a different one)', async () => {
    setAppEnv(); const { maya } = await mk()
    vi.stubGlobal('fetch', fakeGithub({ covers: 'acme/app' }).f)
    const url = (await act('github-connect', {}, maya.token)).json.url
    expect((await act('github-return', { installationId: '12345', state: stateOf(url) }, maya.token)).json.code).toBe('not_covered')
    expect((await act('github-return', { installationId: '1; drop', state: stateOf(url) }, maya.token)).json.code).toBe('bad_installation')
  })
  it('the state is single use', async () => {
    setAppEnv(); const { maya } = await mk(); vi.stubGlobal('fetch', fakeGithub({ covers: 'acme/app' }).f)
    const st = stateOf((await act('github-connect', {}, maya.token)).json.url)
    expect((await act('github-return', { installationId: APP.installation, state: st }, maya.token)).status).toBe(200)
    const again = await act('github-return', { installationId: APP.installation, state: st }, maya.token)
    expect(again.status).toBe(400); expect(again.json.code).toBe('bad_state')
  })
  it('a newer connect link replaces the older one', async () => {
    setAppEnv(); const { maya } = await mk(); vi.stubGlobal('fetch', fakeGithub({ covers: 'acme/app' }).f)
    const first = stateOf((await act('github-connect', {}, maya.token)).json.url)
    const second = stateOf((await act('github-connect', {}, maya.token)).json.url)
    expect((await act('github-return', { installationId: APP.installation, state: first }, maya.token)).json.code).toBe('bad_state')
    expect((await act('github-return', { installationId: APP.installation, state: second }, maya.token)).status).toBe(200)
  })
  it('an altered state is refused; an expired state is refused', async () => {
    setAppEnv(); const { maya, id } = await mk(); vi.stubGlobal('fetch', fakeGithub({ covers: 'acme/app' }).f)
    const st = stateOf((await act('github-connect', {}, maya.token)).json.url)
    const [body, sig] = st.split('.')
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), t: 'another-team' })).toString('base64url') + '.' + sig
    expect(readState(forged)).toBeNull()
    expect(readState(body + '.' + (sig[0] === 'A' ? 'B' : 'A') + sig.slice(1))).toBeNull()
    expect(readState('garbage')).toBeNull(); expect(readState(undefined)).toBeNull(); expect(readState('a.b')).toBeNull()
    expect((await act('github-return', { installationId: APP.installation, state: forged }, maya.token)).json.code).toBe('bad_state')
    const n = newNonce(), now = Date.now()
    expect(readState(signState(id, n, now))).toEqual({ team: id, nonce: n })
    expect(readState(signState(id, n, now - 10 * 60_000 - 1))).toBeNull()      // older than 10 minutes
    expect(readState(signState(id, n, now - 9 * 60_000))).not.toBeNull()
  })
  it('a state made by one team cannot be used by another team', async () => {
    setAppEnv(); const { maya } = await mk(); vi.stubGlobal('fetch', fakeGithub({ covers: 'acme/app' }).f)
    const st = stateOf((await act('github-connect', {}, maya.token)).json.url)
    const zed = (await act('create', { project: 'Other', name: 'Zed', email: 'zed@example.test', pin: 'zed-pin-123' })).json
    await act('repo', { url: 'acme/app' }, zed.token)
    expect((await act('github-return', { installationId: APP.installation, state: st }, zed.token)).json.code).toBe('bad_state')
  })
  it('only the admin can finish it, and it needs a session', async () => {
    setAppEnv(); const { maya, ben } = await mk(); vi.stubGlobal('fetch', fakeGithub({ covers: 'acme/app' }).f)
    const st = stateOf((await act('github-connect', {}, maya.token)).json.url)
    expect((await act('github-return', { installationId: APP.installation, state: st }, ben.token)).status).toBe(403)
    expect((await act('github-return', { installationId: APP.installation, state: st })).status).toBe(401)
  })
  it('linking a different repo drops the old connection: the new repo has to be checked on its own', async () => {
    setAppEnv(); const { maya, id } = await mk(); await getStore().setGithubInstallation(id, APP.installation)
    expect((await act('repo', { url: 'acme/app' }, maya.token)).json.connected).toBe(true)   // same repo again: connection kept
    expect((await act('repo', { url: 'acme/other' }, maya.token)).json.connected).toBe(false)
    expect((await getStore().project(id))!.github_installation_id ?? null).toBeNull()
  })
})

describe('merging uses only the team\'s own installation', () => {
  const ship = async (opts: { connect: boolean; app: boolean; refSha?: string; mergeStatus?: number }) => {
    if (opts.app) setAppEnv()
    const { maya, id } = await mk()
    if (opts.connect) await getStore().setGithubInstallation(id, APP.installation)
    const t = (await call(handover, 'PUT', { title: 'Invoice PDF', claims: 'src/invoices', estCents: 200 }, bearer(maya.token))).json.task
    await call(handover, 'POST', { taskIds: [t.id], capCents: 500, worker: 'agent' }, bearer(maya.token))
    const at = (await call(agentToken, 'POST', {}, bearer(maya.token))).json.token
    await call(report, 'POST', { taskId: t.id, branch: t.branch, headSha: SHA, changedFiles: ['src/invoices/pdf.js'], changedLines: 5, testResult: 'passed' }, bearer(at))
    await call(tick, 'POST', {}, bearer(maya.token))
    const g = fakeGithub({ covers: 'acme/app', refSha: opts.refSha ?? SHA, mergeStatus: opts.mergeStatus }); vi.stubGlobal('fetch', g.f)
    const r = await call(approve, 'POST', { taskId: t.id, headSha: SHA }, bearer(maya.token))
    return { r, g, t, id }
  }
  it('mints a short-lived token for ONE repo with only contents:write and pull_requests:write, then merges with it', async () => {
    const { r, g } = await ship({ connect: true, app: true })
    expect(r.status).toBe(200); expect(r.json.ledgerOnly).toBe(false); expect(r.json.message).toContain('Merged as PR #7')
    const mint = g.seen.find(x => x.url.endsWith('/access_tokens'))!
    expect(JSON.parse(mint.body)).toEqual({ repositories: ['app'], permissions: { contents: 'write', pull_requests: 'write' } })
    const repoCalls = g.seen.filter(x => x.url.startsWith('/repos/acme/app') && !x.url.endsWith('/installation'))
    expect(repoCalls.length).toBeGreaterThan(3); expect(repoCalls.every(x => x.auth === `Bearer ${APP.token}`)).toBe(true)
    expect(g.seen.every(x => x.url.startsWith('/repos/acme/app') || x.url.startsWith('/app/installations/'))).toBe(true) // nothing outside that repo
    expect(g.seen.some(x => x.method === 'POST' && x.body.includes('"base":"trunk"'))).toBe(true)                      // the repo's own default branch
    expect(g.seen.some(x => x.url.includes('/merge') && x.body.includes(`"sha":"${SHA}"`) && x.body.includes('squash'))).toBe(true)
  })
  it('keeps the safeguards: a moved branch is refused, a protected branch (GitHub 405) is not bypassed, and the task stays open', async () => {
    const moved = await ship({ connect: true, app: true, refSha: 'b'.repeat(40) })
    expect(moved.r.status).toBe(409); expect(moved.g.seen.some(x => x.url.includes('/merge'))).toBe(false)
    expect((await getStore().task(moved.t.id))!.outcome).toBeNull()
  })
  it('branch protection is respected: when GitHub refuses the merge the claim is released and nothing is forced', async () => {
    const blocked = await ship({ connect: true, app: true, mergeStatus: 405 })
    expect(blocked.r.status).toBe(409); expect(blocked.r.json.code).toBe('merge_blocked'); expect((await getStore().task(blocked.t.id))!.outcome).toBeNull()
    expect(blocked.g.seen.filter(x => x.url.includes('/merge')).length).toBe(1)
  })
  it('no installation: ledger-only, "GitHub not connected", and GitHub is never called', async () => {
    const { r, g } = await ship({ connect: false, app: true })
    expect(r.json.message).toContain('Recorded in ledger only, GitHub not connected'); expect(r.json.ledgerOnly).toBe(true); expect(g.f).not.toHaveBeenCalled()
  })
  it('installation stored but the server lost the App settings: still ledger-only, never a crash', async () => {
    const { r, g } = await ship({ connect: true, app: false })
    expect(r.status).toBe(200); expect(r.json.message).toContain('real merges are not switched on for this Aurora server yet'); expect(g.f).not.toHaveBeenCalled()
  })
  it('the shared server token is never used for a team repo: even with GITHUB_TOKEN and GITHUB_REPO naming the team\'s repo, no call carries it', async () => {
    process.env.GITHUB_TOKEN = 'ghp_SHAREDSERVERTOKEN'; process.env.GITHUB_REPO = 'acme/app'
    const a = await ship({ connect: false, app: false })
    expect(a.r.json.ledgerOnly).toBe(true); expect(a.g.f).not.toHaveBeenCalled()
    await reseed(); process.env.GITHUB_TOKEN = 'ghp_SHAREDSERVERTOKEN'; process.env.GITHUB_REPO = 'acme/app'
    const b = await ship({ connect: true, app: true })
    expect(b.r.json.ledgerOnly).toBe(false)
    expect(b.g.seen.some(x => x.auth.includes('ghp_SHAREDSERVERTOKEN'))).toBe(false)
  })
  it('no code under api/ reads GITHUB_TOKEN, GITHUB_REPO or GITHUB_BASE any more', () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })
    const hits = walk(join(__dirname, '..', 'api')).filter(f => /\.ts$/.test(f)).filter(f => /GITHUB_(TOKEN|REPO|BASE)\b/.test(readFileSync(f, 'utf8')))
    expect(hits).toEqual([])
  })
  it('a repo another team linked gets nothing from this team\'s installation (the token is limited to the team\'s own linked repo)', async () => {
    setAppEnv(); const { id } = await mk('acme/app'); await getStore().setGithubInstallation(id, APP.installation)
    const g = fakeGithub({ covers: 'acme/app' }); vi.stubGlobal('fetch', g.f)
    const { mergeBranch } = await import('../api/_lib/github')
    await mergeBranch(APP.installation, 'acme/app', 'feat/x', SHA, 'x').catch(() => {})
    expect(JSON.parse(g.seen.find(x => x.url.endsWith('/access_tokens'))!.body).repositories).toEqual(['app'])
  })
  it('never logs or returns a key or a token', async () => {
    const out: string[] = []
    for (const k of ['log', 'error', 'warn', 'info'] as const) vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { out.push(a.map(String).join(' ')) })
    const { r } = await ship({ connect: true, app: true })
    await reseed()
    const bad = await ship({ connect: true, app: true, mergeStatus: 500 })
    expect(bad.r.status).toBe(502)
    const all = out.join('\n') + JSON.stringify(r.json) + JSON.stringify(bad.r.json)
    expect(all).not.toContain(APP.token); expect(all).not.toContain('PRIVATE KEY'); expect(all).not.toContain(process.env.GITHUB_APP_PRIVATE_KEY!.slice(40, 90))
  })
  it('the App login is RS256 and lives under ten minutes', () => {
    setAppEnv(); const j = jwtOk(appJwt()); expect(j.ok).toBe(true); expect(j.claims!.exp - j.claims!.iat).toBeLessThanOrEqual(600)
  })
})
