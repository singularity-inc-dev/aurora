import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { invitePerson } from './people'
import team from '../api/team'
import handover from '../api/handover'
import approve from '../api/approve'
import ledger from '../api/ledger'
import tick from '../api/tick'
import report from '../api/_lib/agent/report'
import agentToken from '../api/_lib/agent/token'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { parseRepoInput, parseRepoUrl } from '../api/_lib/repo'
import { clearAppEnv } from './githubFake'
import { issueToken as issuePrincipalToken } from '../api/_lib/auth'
import { issueToken, reseed } from './fixtures'
import { verifyChain } from '../api/_lib/ledger'

async function call(h: unknown, method: string, body?: unknown, headers: Record<string, string> = {}, query: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers }, res)
  return { status, json }
}
const bearer = (t: string) => ({ authorization: 'Bearer ' + t })
const act = (action: string, body: unknown, tok?: string) => call(team, 'POST', body, tok ? bearer(tok) : {}, { action })
const REPO = 'https://github.com/acme-co/app_1.x'
const SHA = 'a'.repeat(40)

beforeEach(async () => { clearAppEnv(); for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY']) delete process.env[k]; process.env.GEMINI_KEY_1 = 'SECRET-ONE'; await reseed() })
afterEach(() => { vi.unstubAllGlobals(); delete process.env.GEMINI_KEY_1 })

describe('repo input: every common way of writing a GitHub repo becomes https://github.com/owner/repo', () => {
  const want = { owner: 'acme-co', repo: 'app_1.x', slug: 'acme-co/app_1.x', url: 'https://github.com/acme-co/app_1.x' }
  it('accepts every format', () => {
    for (const ok of [
      'https://github.com/acme-co/app_1.x', 'https://github.com/acme-co/app_1.x/', 'https://github.com/acme-co/app_1.x.git', 'https://github.com/acme-co/app_1.x.git/',
      'http://github.com/acme-co/app_1.x', 'https://www.github.com/acme-co/app_1.x', 'github.com/acme-co/app_1.x', 'www.github.com/acme-co/app_1.x', 'HTTPS://GitHub.com/acme-co/app_1.x',
      'git@github.com:acme-co/app_1.x.git', 'git@github.com:acme-co/app_1.x', 'ssh://git@github.com/acme-co/app_1.x.git', 'acme-co/app_1.x', '  acme-co/app_1.x  ', 'acme-co/app_1.x.git',
    ]) expect(parseRepoInput(ok), ok).toEqual({ ok: true, ...want })
  })
  it('a repo literally named like "x.github.io" or with dots is kept; only one trailing .git is dropped', () => {
    expect(parseRepoInput('me/me.github.io')).toMatchObject({ ok: true, repo: 'me.github.io' })
    expect(parseRepoInput('me/a.b.git')).toMatchObject({ ok: true, repo: 'a.b' })
  })
  it('owner is 1 to 39 letters, digits, hyphen; repo is up to 100 letters, digits, . _ -', () => {
    expect(parseRepoInput('a/b').ok).toBe(true)
    expect(parseRepoInput('a'.repeat(39) + '/b').ok).toBe(true)
    expect(parseRepoInput('a'.repeat(40) + '/b')).toMatchObject({ ok: false, message: expect.stringContaining('owner') })
    expect(parseRepoInput('a/' + 'b'.repeat(100)).ok).toBe(true)
    expect(parseRepoInput('a/' + 'b'.repeat(101))).toMatchObject({ ok: false, message: expect.stringContaining('repo name') })
    expect(parseRepoInput('a_b/c')).toMatchObject({ ok: false, message: expect.stringContaining('owner') })
    expect(parseRepoInput('a/b c').ok).toBe(false)
    expect(parseRepoInput('a/..')).toMatchObject({ ok: false })
    expect(parseRepoInput('a/.')).toMatchObject({ ok: false })
  })
  it('rejects with a plain reason, never silently', () => {
    const reasons: Record<string, string> = {
      '': 'Type the GitHub repo', '   ': 'Type the GitHub repo',
      'https://gitlab.com/a/b': 'not a GitHub address', 'https://evil.com/a/b': 'not a GitHub address', 'bitbucket.org/a/b': 'not a GitHub address', 'user@evil.com:a/b': 'not a GitHub address',
      'https://github.com/a': 'owner and the repo name', 'justaword': 'owner and the repo name', 'https://github.com/a/b/tree/main': 'extra path', 'https://github.com/a/b/c': 'owner and the repo name',
      'https://github.com/a/b?x=1': 'no ? or #', 'https://github.com/a/b#readme': 'no ? or #', 'https://github.com/a b/c': 'no spaces',
      'javascript:alert(1)': 'not a GitHub address', 'data:text/html,x': 'not a GitHub address',
    }
    for (const [bad, part] of Object.entries(reasons)) { const r = parseRepoInput(bad); expect(r.ok, bad).toBe(false); expect((r as any).message, bad).toContain(part) }
    for (const bad of [null, undefined, 5, {}, [], true]) expect(parseRepoInput(bad).ok).toBe(false)
    expect(parseRepoInput('a/' + 'b'.repeat(400)).ok).toBe(false)
  })
  it('the stored form is re-checked before it is ever used as a link: exactly the normalised form, nothing else', () => {
    expect(parseRepoUrl(want.url)).toBe(want.url)
    for (const bad of ['https://github.com/a/b.git/', 'https://github.com/a/b/', 'http://github.com/a/b', 'https://www.github.com/a/b', 'acme/app', 'javascript:alert(1)', ' https://github.com/a/b', 'https://github.com/a/b c', 'https://github.com/a_b/c', 'https://github.com/a/..', null, 5]) expect(parseRepoUrl(bad), String(bad)).toBeNull()
  })
})

describe('setting the repo link', () => {
  const mk = async () => {
    const maya = (await act('create', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: 'maya-pin-1' })).json
    await invitePerson(act, maya.token, 'Ben', 'ben-pin-123')
    const ben = (await act('signin', { project: 'Acme', name: 'Ben', email: 'ben@example.test', pin: 'ben-pin-123' })).json
    return { maya, ben }
  }
  it('an admin links it: shown on GET /team, written to the ledger as "repo linked", chain still verifies', async () => {
    const { maya, ben } = await mk()
    expect((await call(team, 'GET', undefined, bearer(maya.token))).json.repoUrl).toBeNull()
    const r = await act('repo', { url: REPO }, maya.token)
    expect(r.status).toBe(200); expect(r.json.repoUrl).toBe(REPO); expect(r.json.already).toBe(false)
    for (const tok of [maya.token, ben.token]) { const g = (await call(team, 'GET', undefined, bearer(tok))).json; expect(g.repoUrl).toBe(REPO) }
    const rows = (await call(ledger, 'GET', undefined, bearer(maya.token))).json.rows
    expect(rows.some((x: any) => x.what === 'repo linked: github.com/acme-co/app_1.x' && x.who === 'Maya')).toBe(true)
    expect(verifyChain(await getStore().allLedger()).ok).toBe(true)
  })
  it('a non-admin cannot set it; nothing is stored and nothing is ledgered', async () => {
    const { maya, ben } = await mk()
    const before = (await getStore().allLedger()).length
    const r = await act('repo', { url: REPO }, ben.token)
    expect(r.status).toBe(403); expect(r.json.code).toBe('not_admin')
    expect((await call(team, 'GET', undefined, bearer(maya.token))).json.repoUrl).toBeNull()
    expect((await getStore().allLedger()).length).toBe(before)
  })
  it('nobody signed in cannot set it; an agent-style or forged token cannot either', async () => {
    await mk()
    expect((await act('repo', { url: REPO })).status).toBe(401)
    expect((await act('repo', { url: REPO }, 'not.a.token')).status).toBe(401)
  })
  it('any format is saved as owner/repo, and the slug comes back', async () => {
    const { maya } = await mk()
    const r = await act('repo', { url: 'git@github.com:Acme-Co/app_1.x.git' }, maya.token)
    expect(r.status).toBe(200); expect(r.json.repoUrl).toBe('https://github.com/Acme-Co/app_1.x'); expect(r.json.slug).toBe('Acme-Co/app_1.x')
    expect((await call(team, 'GET', undefined, bearer(maya.token))).json.repoUrl).toBe('https://github.com/Acme-Co/app_1.x')
  })
  it('linking needs no approval and no server setting: any repo, public or private, one that may not even exist', async () => {
    const { maya } = await mk()
    const f = vi.fn(async () => new Response('{}', { status: 404 })); vi.stubGlobal('fetch', f)
    const r = await act('repo', { url: 'someone-else/private-repo-that-does-not-exist' }, maya.token)
    expect(r.status).toBe(200); expect(f).not.toHaveBeenCalled() // no existence check, so nothing can block the link
  })
  it('asking again with the same repo is a harmless success: nothing new is written', async () => {
    const { maya } = await mk()
    await act('repo', { url: REPO }, maya.token)
    const before = (await getStore().allLedger()).length
    const r = await act('repo', { url: 'acme-co/app_1.x.git' }, maya.token)
    expect(r.status).toBe(200); expect(r.json.already).toBe(true); expect(r.json.repoUrl).toBe(REPO)
    expect((await getStore().allLedger()).length).toBe(before)
  })
  it('two teams can link the very same repo', async () => {
    const { maya } = await mk()
    const zed = (await act('create', { project: 'Other', name: 'Zed', email: 'zed@example.test', pin: 'zed-pin-123' })).json
    expect((await act('repo', { url: REPO }, maya.token)).status).toBe(200)
    expect((await act('repo', { url: REPO }, zed.token)).status).toBe(200)
    expect((await call(team, 'GET', undefined, bearer(zed.token))).json.repoUrl).toBe(REPO)
  })
  it('it is remembered everywhere it is read: the team route and the setup steps', async () => {
    const { maya } = await mk()
    await act('repo', { url: REPO }, maya.token)
    const ob = (await call(team, 'GET', undefined, bearer(maya.token), { action: 'onboarding' })).json
    expect(ob.steps.find((x: any) => x.id === 'repo').done).toBe(true)
  })
  it('a bad URL is refused with 400 and nothing changes (also for an admin)', async () => {
    const { maya } = await mk()
    await act('repo', { url: REPO }, maya.token)
    const before = (await getStore().allLedger()).length
    for (const bad of ['https://evil.com/a/b', 'https://github.com/a', 'https://github.com/a/b?x=1', 'https://user:pw@github.com/a/b', 'javascript:alert(1)', 'a b/c', '', undefined]) {
      const r = await act('repo', { url: bad }, maya.token)
      expect(r.status, String(bad)).toBe(400); expect(r.json.code).toBe('bad_repo_url'); expect(r.json.message.length).toBeGreaterThan(10)
    }
    expect((await call(team, 'GET', undefined, bearer(maya.token))).json.repoUrl).toBe(REPO) // the earlier good link is untouched
    expect((await getStore().allLedger()).length).toBe(before)
  })
  it('one team cannot read or change another team\'s link', async () => {
    const { maya } = await mk()
    const zed = (await act('create', { project: 'Other', name: 'Zed', email: 'zed@example.test', pin: 'zed-pin-123' })).json
    await act('repo', { url: REPO }, maya.token)
    expect((await call(team, 'GET', undefined, bearer(zed.token))).json.repoUrl).toBeNull()
    await act('repo', { url: 'https://github.com/zed/z' }, zed.token)
    expect((await call(team, 'GET', undefined, bearer(maya.token))).json.repoUrl).toBe(REPO)
  })
  it('without migration 006 (Supabase says the column is missing) it answers 503, not a crash', async () => {
    process.env.SUPABASE_URL = 'https://x.supabase.co'; process.env.SUPABASE_SERVICE_KEY = 'k'; resetStoreForTests()
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: any = {}) => {
      if (String(url).includes('/members?')) return new Response('[{"id":"m1","project_id":"p1","name":"Maya","role":"admin"}]', { status: 200 })
      if (init.method === 'PATCH' && String(url).includes('/projects?')) return new Response('{"code":"PGRST204"}', { status: 400 })
      if (String(url).includes('/projects?')) return new Response('[{"id":"p1","name":"Acme","created_at":"2026-01-01T00:00:00Z"}]', { status: 200 })
      return new Response('[]', { status: 200 })
    }))
    const tok = issuePrincipalToken({ memberId: 'm1', projectId: 'p1', name: 'Maya', owner: 'maya', role: 'admin', agent: false })
    const r = await act('repo', { url: REPO }, tok)
    expect(r.status).toBe(503); expect(r.json.code).toBe('repo_unavailable')
    // reading never breaks: no repo_url in the row just reads as no link
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(String(url).includes('/members?') ? '[{"id":"m1","project_id":"p1","name":"Maya","role":"admin"}]' : '[{"id":"p1","name":"Acme","created_at":"2026-01-01T00:00:00Z"}]', { status: 200 })))
    const g = await call(team, 'GET', undefined, bearer(tok))
    expect(g.status).toBe(200); expect(g.json.repoUrl).toBeNull()
  })
})

describe('signed-out callers get nothing', () => {
  it('the team route answers 401 without a session, and nobody can link a repo without one', async () => {
    expect((await call(team, 'GET')).status).toBe(401)
    expect((await act('repo', { url: REPO })).status).toBe(401)
  })
  it('Approve with no repo linked and no GITHUB_TOKEN says so, honestly, and never calls GitHub', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 200 })); vi.stubGlobal('fetch', f)
    const r = await call(approve, 'POST', { taskId: 't-rounding', headSha: 'c3e7b10' }, bearer(issueToken('asha')))
    expect(r.status).toBe(200); expect(r.json.message).toContain('Recorded in ledger only, GitHub not linked'); expect(r.json.ledgerOnly).toBe(true)
    expect(f).not.toHaveBeenCalled()
  })
})

describe('the repo link alone never enables a merge', () => {
  it('linked repo, no GitHub App connected: Approve is ledger-only (server has no App settings) with no network call, even if old token settings exist', async () => {
    const maya = (await act('create', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: 'maya-pin-1' })).json
    expect((await act('repo', { url: REPO }, maya.token)).status).toBe(200)
    process.env.GITHUB_TOKEN = 'ghp_OLDSHAREDTOKEN'; process.env.GITHUB_REPO = 'acme-co/app_1.x' // the old server-wide path: must be dead
    const task = (await call(handover, 'PUT', { title: 'Invoice PDF', claims: 'src/invoices', estCents: 200 }, bearer(maya.token))).json.task
    expect((await call(handover, 'POST', { taskIds: [task.id], capCents: 500, worker: 'agent' }, bearer(maya.token))).status).toBe(201)
    const at = (await call(agentToken, 'POST', {}, bearer(maya.token))).json.token
    expect((await call(report, 'POST', { taskId: task.id, branch: task.branch, headSha: SHA, changedFiles: ['src/invoices/pdf.ts'], changedLines: 12, testResult: 'passed' }, bearer(at))).json.verdict).toBe('ready')
    await call(tick, 'POST', {}, bearer(maya.token))
    expect((await getStore().task(task.id))!.external).toBe(true) // the kind of task that WOULD merge for real if GitHub were connected
    const f = vi.fn(async () => new Response('{}', { status: 200 })); vi.stubGlobal('fetch', f)
    const r = await call(approve, 'POST', { taskId: task.id, headSha: SHA }, bearer(maya.token))
    expect(r.status).toBe(200); expect(r.json.message).toContain('Recorded in ledger only, real merges are not switched on for this Aurora server yet'); expect(r.json.message).not.toContain('PR #'); expect(r.json.ledgerOnly).toBe(true)
    expect(f).not.toHaveBeenCalled()
    expect((await call(team, 'GET', undefined, bearer(maya.token))).json.repoUrl).toBe(REPO)
  })
})
