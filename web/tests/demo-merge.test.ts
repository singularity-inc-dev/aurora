import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import handover from '../api/handover'
import approve from '../api/approve'
import tick from '../api/tick'
import report from '../api/_lib/agent/report'
import agentToken from '../api/_lib/agent/token'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { issueToken } from '../api/_lib/auth'
import { githubOn, mergeBranch } from '../api/_lib/github'

async function call(h: unknown, method: string, body?: unknown, headers: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query: {}, headers }, res)
  return { status, json }
}
const SHA = 'a'.repeat(40)
beforeEach(() => { for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY']) delete process.env[k]; process.env.GEMINI_KEY_1 = 'SECRET-ONE'; process.env.GITHUB_TOKEN = 'ghp_TESTTOKEN'; process.env.GITHUB_REPO = 'acme/app'; resetStoreForTests() })
afterEach(() => { vi.unstubAllGlobals(); for (const k of ['GEMINI_KEY_1', 'GITHUB_TOKEN', 'GITHUB_REPO']) delete process.env[k] })

describe('the demo team never reaches the real GitHub merge path', () => {
  it('demo session + demo agent token: Approve is ledger-only and GitHub is never called, even with GITHUB_TOKEN set', async () => {
    expect(githubOn()).toBe(true) // the server really is configured for real merges
    const f = vi.fn(async () => { throw new Error('GitHub must not be called for the demo') }); vi.stubGlobal('fetch', f)
    const me = { authorization: 'Bearer ' + issueToken('asha') } // a demo token
    expect((await call(handover, 'POST', { taskIds: ['t-invoice-pdf'], capCents: 600, worker: 'agent' }, me)).status).toBe(201)
    const at = (await call(agentToken, 'POST', {}, me)).json.token // a demo agent token
    const r = await call(report, 'POST', { taskId: 't-invoice-pdf', branch: 'feat/invoice-pdf', headSha: SHA, changedFiles: ['src/invoices/pdf.js'], changedLines: 5, testResult: 'passed' }, { authorization: 'Bearer ' + at })
    expect(r.status).toBe(201)
    expect((await getStore().task('t-invoice-pdf'))!.external).toBe(true) // it IS an own-machine task: the guard is what stops it
    await call(tick, 'POST', {}, me)
    const a = await call(approve, 'POST', { taskId: 't-invoice-pdf', headSha: SHA }, me)
    expect(a.status).toBe(200)
    expect(a.json.message).toContain('ledger only'); expect(a.json.message).toContain('demo')
    expect(a.json.message).not.toContain('PR #')
    expect(f).not.toHaveBeenCalled()
    expect((await getStore().task('t-invoice-pdf'))!.outcome).toBe('accepted')
  })
  it('mergeBranch itself refuses the demo project, with no network call', async () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f)
    await expect(mergeBranch('demo', 'feat/x', SHA, 'x')).rejects.toMatchObject({ code: 'demo_no_merge' })
    expect(f).not.toHaveBeenCalled()
  })
})
