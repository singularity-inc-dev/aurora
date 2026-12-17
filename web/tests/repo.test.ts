import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import team from '../api/team'
import handover from '../api/handover'
import approve from '../api/approve'
import ledger from '../api/ledger'
import tick from '../api/tick'
import report from '../api/_lib/agent/report'
import agentToken from '../api/_lib/agent/token'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { githubOn } from '../api/_lib/github'
import { parseRepoUrl } from '../api/_lib/repo'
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

beforeEach(async () => { for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'GITHUB_TOKEN', 'GITHUB_REPO']) delete process.env[k]; process.env.GEMINI_KEY_1 = 'SECRET-ONE'; await reseed() })
afterEach(() => { vi.unstubAllGlobals(); delete process.env.GEMINI_KEY_1 })

describe('repo URL validation', () => {
  it('accepts exactly https://github.com/<owner>/<repo>', () => {
    for (const ok of [REPO, 'https://github.com/a/b', 'https://github.com/hemanphadvas/operon-ai-procurement', 'https://github.com/A-b_c.d/E.f-g_h']) expect(parseRepoUrl(ok)).toBe(ok)
  })
  it('rejects other hosts', () => {
    for (const bad of ['https://gitlab.com/a/b', 'https://evil.com/a/b', 'https://github.com.evil.com/a/b', 'https://www.github.com/a/b', 'https://evilgithub.com/a/b', 'http://github.com/a/b', 'ftp://github.com/a/b', 'HTTPS://github.com/a/b', '//github.com/a/b', 'github.com/a/b']) expect(parseRepoUrl(bad), bad).toBeNull()
  })
  it('rejects bad paths, query strings, fragments and credentials', () => {
    for (const bad of ['https://github.com', 'https://github.com/', 'https://github.com/a', 'https://github.com/a/', 'https://github.com/a/b/', 'https://github.com/a/b/c', 'https://github.com/a/b/tree/main', 'https://github.com//b', 'https://github.com/a//b',
      'https://github.com/a/b?x=1', 'https://github.com/a/b?', 'https://github.com/a/b#readme', 'https://github.com/a/b%2Fc', 'https://github.com/a b/c', 'https://github.com/a/b;c', 'https://github.com/../b', 'https://github.com/a/..', 'https://github.com/./.',
      'https://user@github.com/a/b', 'https://user:pass@github.com/a/b', 'https://github.com@evil.com/a/b', 'https://github.com:443/a/b', 'https://github.com:evil@evil.com/a/b']) expect(parseRepoUrl(bad), bad).toBeNull()
  })
  it('rejects javascript:, data: and other schemes', () => {
    for (const bad of ['javascript:alert(1)', 'javascript://github.com/a/b%0Aalert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:x', 'file:///etc/passwd']) expect(parseRepoUrl(bad), bad).toBeNull()
  })
  it('rejects whitespace of every kind (it is not trimmed)', () => {
    for (const bad of [' ' + REPO, REPO + ' ', REPO + '\n', '\n' + REPO, REPO + '\t', ' ' + REPO, 'https://github.com/a/b c', 'https://github.com/a/\nb', 'https://github.com/a/b\r\nHost: evil', '', ' ', '\n']) expect(parseRepoUrl(bad), JSON.stringify(bad)).toBeNull()
  })
  it('rejects non-strings and very long values', () => {
    for (const bad of [null, undefined, 1, {}, [REPO], true]) expect(parseRepoUrl(bad)).toBeNull()
    expect(parseRepoUrl('https://github.com/' + 'a'.repeat(101) + '/b')).toBeNull()
  })
})

describe('setting the repo link', () => {
  const mk = async () => {
    const maya = (await act('create', { project: 'Acme', name: 'Maya', pin: 'maya-pin-1' })).json
    await act('member', { name: 'Ben', pin: 'ben-pin-123', role: 'member' }, maya.token)
    const ben = (await act('signin', { project: 'Acme', name: 'Ben', pin: 'ben-pin-123' })).json
    return { maya, ben }
  }
  it('an admin links it: shown on GET /team, written to the ledger as "repo linked", chain still verifies', async () => {
    const { maya, ben } = await mk()
    expect((await call(team, 'GET', undefined, bearer(maya.token))).json.repoUrl).toBeNull()
    const r = await act('repo', { url: REPO }, maya.token)
    expect(r.status).toBe(200); expect(r.json.repoUrl).toBe(REPO)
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
  it('a bad URL is refused with 400 and nothing changes (also for an admin)', async () => {
    const { maya } = await mk()
    await act('repo', { url: REPO }, maya.token)
    const before = (await getStore().allLedger()).length
    for (const bad of ['https://evil.com/a/b', 'https://github.com/a', 'https://github.com/a/b?x=1', 'https://user:pw@github.com/a/b', 'javascript:alert(1)', ' ' + REPO, REPO + ' ', '', undefined]) {
      const r = await act('repo', { url: bad }, maya.token)
      expect(r.status, String(bad)).toBe(400); expect(r.json.code).toBe('bad_repo_url')
    }
    expect((await call(team, 'GET', undefined, bearer(maya.token))).json.repoUrl).toBe(REPO) // the earlier good link is untouched
    expect((await getStore().allLedger()).length).toBe(before)
  })
  it('one team cannot read or change another team\'s link', async () => {
    const { maya } = await mk()
    const zed = (await act('create', { project: 'Other', name: 'Zed', pin: 'zed-pin-123' })).json
    await act('repo', { url: REPO }, maya.token)
    expect((await call(team, 'GET', undefined, bearer(zed.token))).json.repoUrl).toBeNull()
    await act('repo', { url: 'https://github.com/zed/z' }, zed.token)
    expect((await call(team, 'GET', undefined, bearer(maya.token))).json.repoUrl).toBe(REPO)
  })
  it('without migration 006 (Supabase says the column is missing) it answers 503, not a crash', async () => {
    process.env.SUPABASE_URL = 'https://x.supabase.co'; process.env.SUPABASE_SERVICE_KEY = 'k'; resetStoreForTests()
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: any = {}) => {
      if (init.method === 'PATCH' && String(url).includes('/projects?')) return new Response('{"code":"PGRST204"}', { status: 400 })
      return new Response('[]', { status: 200 })
    }))
    const tok = issuePrincipalToken({ memberId: 'm1', projectId: 'p1', name: 'Maya', owner: 'maya', role: 'admin', agent: false })
    const r = await act('repo', { url: REPO }, tok)
    expect(r.status).toBe(503); expect(r.json.code).toBe('repo_unavailable')
    // reading never breaks: no repo_url in the row just reads as no link
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[{"id":"p1","name":"Acme","created_at":"2026-01-01T00:00:00Z"}]', { status: 200 })))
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
  it('a team with a linked repo but no GITHUB_TOKEN: githubOn() is false and Approve is ledger-only with no network call', async () => {
    const maya = (await act('create', { project: 'Acme', name: 'Maya', pin: 'maya-pin-1' })).json
    expect((await act('repo', { url: REPO }, maya.token)).status).toBe(200)
    // Even a GITHUB_REPO naming the very same repo is not enough without a token.
    process.env.GITHUB_REPO = 'acme-co/app_1.x'
    expect(githubOn()).toBe(false)
    const task = (await call(handover, 'PUT', { title: 'Invoice PDF', claims: 'src/invoices', estCents: 200 }, bearer(maya.token))).json.task
    expect((await call(handover, 'POST', { taskIds: [task.id], capCents: 500, worker: 'agent' }, bearer(maya.token))).status).toBe(201)
    const at = (await call(agentToken, 'POST', {}, bearer(maya.token))).json.token
    expect((await call(report, 'POST', { taskId: task.id, branch: task.branch, headSha: SHA, changedFiles: ['src/invoices/pdf.ts'], changedLines: 12, testResult: 'passed' }, bearer(at))).json.verdict).toBe('ready')
    await call(tick, 'POST', {}, bearer(maya.token))
    expect((await getStore().task(task.id))!.external).toBe(true) // the kind of task that WOULD merge for real if GitHub were on
    const f = vi.fn(async () => new Response('{}', { status: 200 })); vi.stubGlobal('fetch', f)
    const r = await call(approve, 'POST', { taskId: task.id, headSha: SHA }, bearer(maya.token))
    expect(r.status).toBe(200); expect(r.json.message).toContain('Recorded in ledger only, GitHub not linked'); expect(r.json.message).not.toContain('PR #')
    expect(f).not.toHaveBeenCalled()
    expect((await call(team, 'GET', undefined, bearer(maya.token))).json.repoUrl).toBe(REPO)
  })
  const shipOne = async (linked: string | null) => {
    const maya = (await act('create', { project: 'Acme', name: 'Maya', pin: 'maya-pin-1' })).json
    if (linked) await act('repo', { url: linked }, maya.token)
    process.env.GITHUB_TOKEN = 'ghp_TESTTOKEN'; process.env.GITHUB_REPO = 'acme/app'
    const task = (await call(handover, 'PUT', { title: 'Invoice PDF', claims: 'src/invoices', estCents: 200 }, bearer(maya.token))).json.task
    await call(handover, 'POST', { taskIds: [task.id], capCents: 500, worker: 'agent' }, bearer(maya.token))
    const at = (await call(agentToken, 'POST', {}, bearer(maya.token))).json.token
    await call(report, 'POST', { taskId: task.id, branch: task.branch, headSha: SHA, changedFiles: ['src/invoices/pdf.ts'], changedLines: 12, testResult: 'passed' }, bearer(at))
    await call(tick, 'POST', {}, bearer(maya.token))
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      urls.push(String(url))
      if (url.includes('/git/ref/')) return new Response(JSON.stringify({ object: { sha: SHA } }), { status: 200 })
      if (url.includes('/pulls?')) return new Response('[]', { status: 200 })
      if (url.endsWith('/pulls')) return new Response(JSON.stringify({ number: 7 }), { status: 201 })
      return new Response(JSON.stringify({ merged: true, sha: 'c'.repeat(40) }), { status: 200 })
    }))
    const r = await call(approve, 'POST', { taskId: task.id, headSha: SHA }, bearer(maya.token))
    return { r, urls }
  }
  it('a team whose linked repo is the server\'s GITHUB_REPO merges for real, and only there', async () => {
    const { r, urls } = await shipOne('https://github.com/acme/app')
    expect(r.status).toBe(200); expect(r.json.ledgerOnly).toBe(false); expect(r.json.message).toContain('Merged as PR #7')
    expect(urls.length).toBeGreaterThan(0); expect(urls.every(u => u.startsWith('https://api.github.com/repos/acme/app/'))).toBe(true)
  })
  it('a team that linked some OTHER repo never gets the server\'s token used on it: ledger-only, no GitHub call', async () => {
    const { r, urls } = await shipOne('https://github.com/linked-owner/linked-repo')
    expect(r.status).toBe(200); expect(r.json.ledgerOnly).toBe(true); expect(r.json.message).toContain('Recorded in ledger only')
    expect(urls).toEqual([])
  })
  it('a team with no linked repo is ledger-only even when the server has a token', async () => {
    const { r, urls } = await shipOne(null)
    expect(r.json.message).toContain('Recorded in ledger only, GitHub not linked'); expect(urls).toEqual([])
  })
})
