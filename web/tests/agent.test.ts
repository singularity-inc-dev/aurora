import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import handover from '../api/handover'
import team from '../api/team'
import approve from '../api/approve'
import tick from '../api/tick'
import next from '../api/_lib/agent/next'
import report from '../api/_lib/agent/report'
import heartbeat from '../api/_lib/agent/heartbeat'
import agentToken from '../api/_lib/agent/token'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { issueToken, issueAgentToken, reseed, TEAM } from './fixtures'
import { runTick } from '../api/_lib/tickrun'
import { verifyChain } from '../api/_lib/ledger'

async function call(h: unknown, method: string, body?: unknown, headers: Record<string, string> = {}, query: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers }, res)
  return { status, json }
}
const session = (o: string) => ({ authorization: 'Bearer ' + issueToken(o) })
const agent = (o: string) => ({ authorization: 'Bearer ' + issueAgentToken(o).token })
const SHA_A = 'a'.repeat(40), SHA_B = 'b'.repeat(40)

beforeEach(async () => { for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'GITHUB_TOKEN', 'GITHUB_REPO', 'DEFAULT_WORKER']) delete process.env[k]; process.env.GEMINI_KEY_1 = 'SECRET-ONE'; await reseed() })
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); delete process.env.GEMINI_KEY_1 })

const handOver = (o: string, taskIds: string[], extra: Record<string, unknown> = {}) => call(handover, 'POST', { taskIds, capCents: 600, worker: 'agent', ...extra }, session(o))

describe('agent API', () => {
  it('two owners on two machines each report a real branch; Approve merges once; chain verifies', async () => {
    // Tom and Rui have no proposed tasks in the seed: give each one.
    const store = getStore()
    const mk = (id: string, owner: string, claims: string[]) => (store as any).t.push({ project_id: TEAM, task_id: id, owner, agent: 'own', task_kind: 'feature', title: id, branch: `feat/${id}`, claims, est_cents: 100, status: 'proposed', proposed_at: new Date().toISOString(), approved_at: null, started_at: null, finished_at: null, checks_result: null, outcome: null, reject_reason: null, handed_off_to: null, head_sha: null, branch_head: null, pr_ref: null, merged_at: null, ready_state: null, evidence: null, agent_note: null, acceptance: [] })
    mk('t-own-asha', 'asha', ['src/invoices']); mk('t-own-tom', 'tom', ['src/charge/limits'])
    expect((await handOver('asha', ['t-own-asha'])).status).toBe(201)
    expect((await handOver('tom', ['t-own-tom'])).status).toBe(201)

    for (const [o, id, file] of [['asha', 't-own-asha', 'src/invoices/pdf.js'], ['tom', 't-own-tom', 'src/charge/limits/a.js']] as const) {
      const n = await call(next, 'GET', undefined, agent(o))
      expect(n.json.task.taskId).toBe(id); expect(n.json.task.scope.length).toBeGreaterThan(0)
      const other = await call(next, 'GET', undefined, agent(o === 'asha' ? 'tom' : 'asha'))
      expect(other.json.task?.taskId).not.toBe(id) // a note is only ever served to its owner
      const r = await call(report, 'POST', { taskId: id, branch: `feat/${id}`, headSha: o === 'asha' ? SHA_A : SHA_B, changedFiles: [file], changedLines: 20, testResult: 'passed', summary: 'ok' }, agent(o))
      expect(r.status).toBe(201); expect(r.json.verdict).toBe('ready')
    }
    await runTick(getStore())
    expect((await getStore().runs()).filter(r => r.worker === 'agent').every(r => r.state === 'handed_back')).toBe(true)

    // Approve: the agent token can never do it, the owner's session can, exactly once, for exactly that head.
    expect((await call(approve, 'POST', { taskId: 't-own-asha', headSha: SHA_A }, agent('asha'))).status).toBe(401)
    expect((await call(approve, 'POST', { taskId: 't-own-asha', headSha: SHA_B }, session('asha'))).status).toBeGreaterThanOrEqual(400)
    expect((await call(approve, 'POST', { taskId: 't-own-asha', headSha: SHA_A }, session('asha'))).status).toBe(200)
    expect((await call(approve, 'POST', { taskId: 't-own-asha', headSha: SHA_A }, session('asha'))).status).toBe(409)
    expect(verifyChain(await getStore().allLedger()).ok).toBe(true)
  })

  it('the agent gate: outside files fail, no tests = NOT TESTED, wrong branch refused, forged sha refused', async () => {
    const store = getStore() as any
    await call(tick, 'POST', {}, session('asha'))
    await handOver('asha', ['t-invoice-pdf'])
    const base = { taskId: 't-invoice-pdf', branch: 'feat/invoice-pdf', headSha: SHA_A, changedFiles: ['src/invoices/pdf.js'], changedLines: 5, testResult: 'passed' }
    expect((await call(report, 'POST', { ...base, branch: 'main' }, agent('asha'))).status).toBe(422)
    expect((await call(report, 'POST', { ...base, headSha: 'abc123' }, agent('asha'))).status).toBe(400)
    expect((await call(report, 'POST', base, agent('tom'))).status).toBe(403)
    const bad = await call(report, 'POST', { ...base, changedFiles: ['src/invoices/pdf.js', 'infra/prod.tf'] }, agent('asha'))
    expect(bad.json.verdict).toBe('failed')
    expect(store.t.find((t: any) => t.task_id === 't-invoice-pdf').ready_state).toBe('failed')
    // a failed task cannot be approved
    expect((await call(approve, 'POST', { taskId: 't-invoice-pdf', headSha: SHA_A }, session('asha'))).status).toBeGreaterThanOrEqual(400)
  })

  it('no tests is NOT TESTED and never Ready; no changes is never Ready', async () => {
    await handOver('asha', ['t-invoice-pdf'])
    const r = await call(report, 'POST', { taskId: 't-invoice-pdf', branch: 'feat/invoice-pdf', headSha: SHA_A, changedFiles: ['src/invoices/pdf.js'], changedLines: 5, testResult: 'not-tested' }, agent('asha'))
    expect(r.json.verdict).toBe('blocked'); expect(r.json.task.checks).toBe('not-tested')
    await reseed()
    await handOver('asha', ['t-invoice-pdf'])
    expect((await call(report, 'POST', { taskId: 't-invoice-pdf', branch: 'feat/invoice-pdf', headSha: SHA_A, changedFiles: [], testResult: 'passed' }, agent('asha'))).json.verdict).toBe('failed')
  })

  it('an overlapping claim is refused and names the keeper', async () => {
    const r = await handOver('asha', ['t-schema-tweak'])
    expect(r.status).toBe(422); expect(JSON.stringify(r.json)).toMatch(/tom/i)
  })

  it('idle agent: no heartbeat past the step timeout -> "stopped: agent idle" in the ledger; heartbeats keep it alive', async () => {
    await handOver('asha', ['t-invoice-pdf'], { idleMinutes: 5 })
    await call(next, 'GET', undefined, agent('asha'))
    const t0 = Date.now()
    await runTick(getStore(), t0 + 3 * 60_000)
    expect((await getStore().runs()).find(r => r.task_id === 't-invoice-pdf')!.state).toBe('running')
    vi.useFakeTimers(); vi.setSystemTime(t0 + 4 * 60_000)
    expect((await call(heartbeat, 'POST', { taskId: 't-invoice-pdf' }, agent('asha'))).status).toBe(200)
    vi.useRealTimers()
    await runTick(getStore(), t0 + 8 * 60_000) // 4 minutes since the heartbeat: still fine
    expect((await getStore().runs()).find(r => r.task_id === 't-invoice-pdf')!.state).toBe('running')
    await runTick(getStore(), t0 + 4 * 60_000 + 6 * 60_000) // silent for 6 minutes
    const run = (await getStore().runs()).find(r => r.task_id === 't-invoice-pdf')!
    expect(run.state).toBe('stopped')
    const t = await getStore().task('t-invoice-pdf')
    expect(t!.evidence![0].detail).toContain('stopped: agent idle')
    expect((await getStore().allLedger()).some(l => l.what.includes('agent idle'))).toBe(true)
    // after being stopped, a report and a heartbeat are refused
    expect((await call(heartbeat, 'POST', { taskId: 't-invoice-pdf' }, agent('asha'))).status).toBe(409)
    expect((await call(report, 'POST', { taskId: 't-invoice-pdf', branch: 'feat/invoice-pdf', headSha: SHA_A, changedFiles: ['src/invoices/x.js'], testResult: 'passed' }, agent('asha'))).status).toBe(409)
    expect(verifyChain(await getStore().allLedger()).ok).toBe(true)
  })

  it('spend reported over the task cap stops the run', async () => {
    await handOver('asha', ['t-invoice-pdf'])
    await call(next, 'GET', undefined, agent('asha'))
    await call(heartbeat, 'POST', { taskId: 't-invoice-pdf', spentCents: 250 }, agent('asha')) // cap is 200
    await runTick(getStore())
    expect((await getStore().runs()).find(r => r.task_id === 't-invoice-pdf')!.state).toBe('blocked')
  })

  it('agent tokens: minted by a signed-in owner, work only on the agent API', async () => {
    expect((await call(agentToken, 'POST', {})).status).toBe(401)
    expect((await call(agentToken, 'POST', {}, agent('asha'))).status).toBe(401) // an agent token cannot mint more
    const m = await call(agentToken, 'POST', {}, session('asha'))
    expect(m.status).toBe(200)
    expect((await call(next, 'GET', undefined, { authorization: 'Bearer ' + m.json.token })).status).toBe(200)
    expect((await call(next, 'GET')).status).toBe(401)
    expect((await call(tick, 'POST', {}, { authorization: 'Bearer ' + m.json.token })).status).toBe(401)
  })
})

describe('real Approve (GitHub)', () => {
  // Real merges are for real teams only (a team that linked the server's repo), so these use a real team.
  let who: Record<string, string>, taskId: string, branch: string
  const setup = async () => {
    process.env.GITHUB_TOKEN = 'ghp_TESTTOKEN'; process.env.GITHUB_REPO = 'acme/app'
    const made = (await call(team, 'POST', { project: 'Acme', name: 'Maya', pin: 'maya-pin-1' }, {}, { action: 'create' })).json
    who = { authorization: 'Bearer ' + made.token }
    expect((await call(team, 'POST', { url: 'https://github.com/acme/app' }, who, { action: 'repo' })).status).toBe(200) // the merge goes only to a repo the team linked
    const t = (await call(handover, 'PUT', { title: 'Invoice PDF', claims: 'src/invoices', estCents: 200 }, who)).json.task
    taskId = t.id; branch = t.branch
    await call(handover, 'POST', { taskIds: [taskId], capCents: 500, worker: 'agent' }, who)
    const at = (await call(agentToken, 'POST', {}, who)).json.token
    await call(report, 'POST', { taskId, branch, headSha: SHA_A, changedFiles: ['src/invoices/pdf.js'], changedLines: 5, testResult: 'passed' }, { authorization: 'Bearer ' + at })
    await call(tick, 'POST', {}, who)
  }
  const fake = (refSha: string, calls: string[]) => vi.fn(async (url: string, init: any = {}) => {
    calls.push(`${init.method ?? 'GET'} ${url.replace('https://api.github.com/repos/acme/app', '')}${init.body ? ' ' + init.body : ''}`)
    expect(init.headers.authorization).toBe('Bearer ghp_TESTTOKEN')
    if (url.includes('/git/ref/')) return new Response(JSON.stringify({ object: { sha: refSha } }), { status: 200 })
    if (url.includes('/pulls?')) return new Response('[]', { status: 200 })
    if (url.endsWith('/pulls')) return new Response(JSON.stringify({ number: 7 }), { status: 201 })
    return new Response(JSON.stringify({ merged: true, sha: 'c'.repeat(40) }), { status: 200 })
  })
  it('opens a PR and squash-merges with the sha, once', async () => {
    await setup(); const calls: string[] = []; vi.stubGlobal('fetch', fake(SHA_A, calls))
    const r = await call(approve, 'POST', { taskId, headSha: SHA_A }, who)
    expect(r.status).toBe(200); expect(r.json.message).toContain('PR #7')
    expect(calls.some(c => c.startsWith('PUT /pulls/7/merge') && c.includes('"merge_method":"squash"') && c.includes(`"sha":"${SHA_A}"`))).toBe(true)
    const n = calls.length
    expect((await call(approve, 'POST', { taskId, headSha: SHA_A }, who)).status).toBe(409)
    expect(calls.length).toBe(n) // the second tap never reached GitHub
    expect(verifyChain(await getStore().allLedger()).ok).toBe(true)
  })
  it('refuses when the branch on GitHub moved, and leaves the task open', async () => {
    await setup(); const calls: string[] = []; vi.stubGlobal('fetch', fake(SHA_B, calls))
    const r = await call(approve, 'POST', { taskId, headSha: SHA_A }, who)
    expect(r.status).toBe(409); expect(r.json.code).toBe('branch_moved')
    expect(calls.some(c => c.startsWith('PUT'))).toBe(false)
    expect((await getStore().task(taskId))!.outcome).toBeNull()
  })
  it('a GitHub error releases the claim and never leaks the token', async () => {
    await setup(); vi.stubGlobal('fetch', vi.fn(async () => new Response('{"message":"ghp_TESTTOKEN"}', { status: 500 })))
    const r = await call(approve, 'POST', { taskId, headSha: SHA_A }, who)
    expect(r.status).toBe(502); expect(JSON.stringify(r.json)).not.toContain('ghp_')
    expect((await getStore().task(taskId))!.outcome).toBeNull()
  })
  it('without the variables, Approve is ledger-only and never calls GitHub', async () => {
    await handOver('asha', ['t-invoice-pdf'])
    await call(report, 'POST', { taskId: 't-invoice-pdf', branch: 'feat/invoice-pdf', headSha: SHA_A, changedFiles: ['src/invoices/pdf.js'], changedLines: 5, testResult: 'passed' }, agent('asha'))
    const f = vi.fn(); vi.stubGlobal('fetch', f)
    const r = await call(approve, 'POST', { taskId: 't-invoice-pdf', headSha: SHA_A }, session('asha'))
    expect(r.status).toBe(200); expect(r.json.message).toContain('Recorded in ledger only, GitHub not linked'); expect(f).not.toHaveBeenCalled()
  })
})
