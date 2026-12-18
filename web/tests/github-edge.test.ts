import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import team from '../api/team'
import handover from '../api/handover'
import approve from '../api/approve'
import ledger from '../api/ledger'
import tick from '../api/tick'
import report from '../api/_lib/agent/report'
import agentToken from '../api/_lib/agent/token'
import { getStore } from '../api/_lib/store'
import { APP, clearAppEnv, fakeGithub, setAppEnv } from './githubFake'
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
const J = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers })
beforeEach(async () => { clearAppEnv(); delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY; process.env.AUTH_SECRET = 'test-secret-0123456789abcdef'; await reseed() })
afterEach(() => { vi.unstubAllGlobals(); clearAppEnv() })

/** A team with a linked repo, the App connected, and one finished task waiting for Approve. */
async function ready(connected = true) {
  setAppEnv()
  const maya = (await act('create', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: 'maya-pin-1' })).json
  await act('repo', { url: 'acme/app' }, maya.token)
  if (connected) await getStore().setGithubInstallation(maya.me.projectId, APP.installation)
  const t = (await call(handover, 'PUT', { title: 'Invoice PDF', claims: 'src/invoices', estCents: 200 }, bearer(maya.token))).json.task
  await call(handover, 'POST', { taskIds: [t.id], capCents: 500, worker: 'agent' }, bearer(maya.token))
  const at = (await call(agentToken, 'POST', {}, bearer(maya.token))).json.token
  await call(report, 'POST', { taskId: t.id, branch: t.branch, headSha: SHA, changedFiles: ['src/invoices/pdf.js'], changedLines: 5, testResult: 'passed' }, bearer(at))
  await call(tick, 'POST', {}, bearer(maya.token))
  return { maya, t, id: maya.me.projectId as string }
}
const approveWith = async (s: Awaited<ReturnType<typeof ready>>, g: ReturnType<typeof fakeGithub>) => { vi.stubGlobal('fetch', g.f); return call(approve, 'POST', { taskId: s.t.id, headSha: SHA }, bearer(s.maya.token)) }
const rows = async (s: Awaited<ReturnType<typeof ready>>) => (await call(ledger, 'GET', undefined, bearer(s.maya.token))).json.rows.map((r: any) => r.what).join('\n')
const open = async (s: Awaited<ReturnType<typeof ready>>) => (await getStore().task(s.t.id))!.outcome === null

describe('the App was uninstalled, suspended, or lost the repo', () => {
  it('uninstalled: nothing merges, the team shows as not connected, the ledger says so, and the task stays open', async () => {
    const s = await ready()
    const g = fakeGithub({ covers: 'acme/app', refSha: SHA, override: u => (u.endsWith('/access_tokens') ? J({ message: 'Not Found' }, 404) : null) })
    const r = await approveWith(s, g)
    expect(r.status).toBe(409); expect(r.json.code).toBe('github_disconnected'); expect(r.json.message).toContain('no longer installed')
    expect(g.seen.some(x => x.url.includes('/merge'))).toBe(false)
    expect((await getStore().project(s.id))!.github_installation_id ?? null).toBeNull()
    expect((await call(team, 'GET', undefined, bearer(s.maya.token))).json.github).toEqual({ appOn: true, connected: false })
    expect(await rows(s)).toContain('GitHub disconnected'); expect(await open(s)).toBe(true)
    // the next Approve is honest: ledger only, and GitHub is not called again
    const f = vi.fn(async () => J({})); vi.stubGlobal('fetch', f)
    expect((await call(approve, 'POST', { taskId: s.t.id, headSha: SHA }, bearer(s.maya.token))).json.message).toContain('GitHub not connected'); expect(f).not.toHaveBeenCalled()
  })
  it('suspended: says suspended, and asks the admin to un-suspend and connect again', async () => {
    const s = await ready()
    const r = await approveWith(s, fakeGithub({ covers: 'acme/app', override: u => (u.endsWith('/access_tokens') ? J({ message: 'This GitHub App installation has been suspended.' }, 403) : null) }))
    expect(r.json.code).toBe('github_disconnected'); expect(r.json.message).toContain('suspended'); expect((await getStore().project(s.id))!.github_installation_id ?? null).toBeNull()
  })
  it('repo removed from the installation: the token request is refused (422) or the repo cannot be seen (404): disconnected both ways', async () => {
    let s = await ready()
    let r = await approveWith(s, fakeGithub({ covers: 'acme/app', override: u => (u.endsWith('/access_tokens') ? J({ message: 'repository not accessible' }, 422) : null) }))
    expect(r.json.code).toBe('github_repo_removed'); expect((await getStore().project(s.id))!.github_installation_id ?? null).toBeNull()
    await reseed(); s = await ready()
    r = await approveWith(s, fakeGithub({ covers: 'acme/app', override: (u, m) => (m === 'GET' && /^\/repos\/acme\/app$/.test(u) ? J({ message: 'Not Found' }, 404) : null) }))
    expect(r.json.code).toBe('github_repo_removed'); expect((await getStore().project(s.id))!.github_installation_id ?? null).toBeNull(); expect(await open(s)).toBe(true)
  })
})

describe('GitHub refuses the merge', () => {
  it('branch protection: GitHub\'s own reason is shown, nothing is forced, one merge call only, the connection stays', async () => {
    const s = await ready()
    const g = fakeGithub({ covers: 'acme/app', refSha: SHA, override: u => (u.includes('/merge') ? J({ message: 'At least 1 approving review is required by reviewers with write access.', documentation_url: 'https://x' }, 405) : null) })
    const r = await approveWith(s, g)
    expect(r.status).toBe(409); expect(r.json.code).toBe('merge_blocked')
    expect(r.json.message).toContain('At least 1 approving review is required'); expect(r.json.message).toContain('does not bypass branch protection'); expect(r.json.message).not.toContain('documentation_url')
    expect(g.seen.filter(x => x.url.includes('/merge')).length).toBe(1)
    expect(g.seen.some(x => /bypass|admin|force/i.test(x.body))).toBe(false)
    expect(await open(s)).toBe(true); expect((await getStore().project(s.id))!.github_installation_id).toBe(APP.installation)
    expect(await rows(s)).toContain('Refused to merge "Invoice PDF": merge blocked')
  })
  it('a merge conflict is called a conflict, with the branch to fix', async () => {
    const s = await ready()
    const r = await approveWith(s, fakeGithub({ covers: 'acme/app', refSha: SHA, override: u => (u.includes('/merge') ? J({ message: 'Pull Request is not mergeable' }, 405) : null) }))
    expect(r.json.code).toBe('merge_conflict'); expect(r.json.message).toContain('conflicts with trunk'); expect(await open(s)).toBe(true)
  })
  it('a pull request that was already merged is not merged twice: Approve finishes honestly with no new merge call', async () => {
    const s = await ready()
    const g = fakeGithub({ covers: 'acme/app', refSha: SHA, override: u => (u.includes('/pulls?') ? J([{ number: 5, state: 'closed', merged_at: '2026-01-01T00:00:00Z', merge_commit_sha: 'd'.repeat(40), head: { sha: SHA } }]) : null) })
    const r = await approveWith(s, g)
    expect(r.status).toBe(200); expect(r.json.message).toContain('PR #5 was already merged on GitHub'); expect(r.json.ledgerOnly).toBe(false)
    expect(g.seen.some(x => x.method === 'PUT' || (x.method === 'POST' && x.url.endsWith('/pulls')))).toBe(false)
  })
  it('a branch that is already inside the base has nothing to merge, and says so', async () => {
    const s = await ready()
    const r = await approveWith(s, fakeGithub({ covers: 'acme/app', refSha: SHA, override: (u, m) => (m === 'POST' && u.endsWith('/pulls') ? J({ message: 'Validation Failed', errors: [{ message: 'No commits between trunk and feat/x' }] }, 422) : null) }))
    expect(r.json.code).toBe('nothing_to_merge'); expect(await open(s)).toBe(true)
  })
  it('a deleted branch is named as deleted', async () => {
    const s = await ready()
    const r = await approveWith(s, fakeGithub({ covers: 'acme/app', override: u => (u.includes('/git/ref/') ? J({ message: 'Not Found' }, 404) : null) }))
    expect(r.json.code).toBe('branch_gone'); expect(await open(s)).toBe(true)
  })
})

describe('GitHub rate limit', () => {
  it('a limited answer becomes "try again in N", releases the task, and keeps the connection', async () => {
    const s = await ready()
    const reset = Math.floor(Date.now() / 1000) + 120
    const r = await approveWith(s, fakeGithub({ covers: 'acme/app', refSha: SHA, override: u => (u.includes('/pulls?') ? J({ message: 'API rate limit exceeded' }, 403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) }) : null) }))
    expect(r.status).toBe(429); expect(r.json.code).toBe('github_rate_limited'); expect(r.json.retryAfterSeconds).toBeGreaterThan(100); expect(r.json.message).toContain('Try again in')
    expect(await open(s)).toBe(true); expect((await getStore().project(s.id))!.github_installation_id).toBe(APP.installation)
  })
  it('429 with retry-after on the merge itself', async () => {
    const s = await ready()
    const r = await approveWith(s, fakeGithub({ covers: 'acme/app', refSha: SHA, override: u => (u.includes('/merge') ? J({ message: 'Slow down' }, 429, { 'retry-after': '30' }) : null) }))
    expect(r.json.code).toBe('github_rate_limited'); expect(r.json.retryAfterSeconds).toBe(30); expect(r.json.message).toContain('30 seconds')
  })
})

describe('what GitHub says is never trusted blindly', () => {
  it('a plain failure names the step and status only: no body, no token', async () => {
    const s = await ready()
    const r = await approveWith(s, fakeGithub({ covers: 'acme/app', refSha: SHA, override: u => (u.includes('/merge') ? J({ message: 'boom', token: 'ghs_LEAKED' }, 500) : null) }))
    expect(r.status).toBe(502); expect(JSON.stringify(r.json)).not.toMatch(/ghs_|boom/); expect(await open(s)).toBe(true)
  })
  it('GitHub\'s reason is cut to one clean line of at most 240 characters', async () => {
    const s = await ready()
    const r = await approveWith(s, fakeGithub({ covers: 'acme/app', refSha: SHA, override: u => (u.includes('/merge') ? J({ message: 'Required status check\n\u0007 "ci" is expected. ' + 'x'.repeat(500) }, 405) : null) }))
    const why = /GitHub did not allow the merge: (.*)\. Aurora does not bypass/.exec(r.json.message)![1]
    expect(why.length).toBeLessThanOrEqual(240); expect(why).not.toMatch(/[\u0000-\u001f]/); expect(why).toContain('Required status check')
  })
})

describe('the whole real path, step by step, against a pretend GitHub', () => {
  it('connect -> signed return -> installation checked -> short-lived token -> pull request -> squash merge', async () => {
    const s = await ready(false)
    const g = fakeGithub({ covers: 'acme/app', refSha: SHA }); vi.stubGlobal('fetch', g.f)
    // before connecting: ledger only, GitHub untouched
    const none = vi.fn(async () => J({})); vi.stubGlobal('fetch', none)
    expect((await call(approve, 'POST', { taskId: 'nope', headSha: SHA }, bearer(s.maya.token))).status).toBeGreaterThanOrEqual(400); expect(none).not.toHaveBeenCalled()
    vi.stubGlobal('fetch', g.f)
    const url = (await act('github-connect', {}, s.maya.token)).json.url as string
    expect(url).toMatch(new RegExp(`^https://github.com/apps/${APP.slug}/installations/new\\?state=`))
    const state = new URL(url).searchParams.get('state')!
    expect((await act('github-return', { installationId: APP.installation, state }, s.maya.token)).json).toMatchObject({ connected: true, slug: 'acme/app' })
    expect(g.seen.some(x => x.url === '/repos/acme/app/installation')).toBe(true)
    const r = await call(approve, 'POST', { taskId: s.t.id, headSha: SHA }, bearer(s.maya.token))
    expect(r.status).toBe(200); expect(r.json.ledgerOnly).toBe(false); expect(r.json.message).toContain('Merged as PR #7')
    const order = g.seen.map(x => x.method + ' ' + x.url.split('?')[0].replace('/repos/acme/app', ''))
    expect(order.indexOf('POST /app/installations/99/access_tokens')).toBeLessThan(order.findIndex(x => x.startsWith('PUT /pulls/7/merge')))
    expect(await rows(s)).toContain('Approved and merged "Invoice PDF" as PR #7 on GitHub')
    expect((await call(approve, 'POST', { taskId: s.t.id, headSha: SHA }, bearer(s.maya.token))).json.code).toBe('already_decided')
  })
})
