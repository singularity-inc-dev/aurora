import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import team from '../api/team'
import handover from '../api/handover'
import approve from '../api/approve'
import reject from '../api/reject'
import tick from '../api/tick'
import ledger from '../api/ledger'
import handbacks from '../api/handbacks'
import report from '../api/_lib/agent/report'
import next from '../api/_lib/agent/next'
import agentToken from '../api/_lib/agent/token'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { verifyChain } from '../api/_lib/ledger'

async function call(h: unknown, method: string, body?: unknown, headers: Record<string, string> = {}, query: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers }, res)
  return { status, json }
}
const act = (action: string, body: unknown, tok?: string) => call(team, 'POST', body, tok ? { authorization: 'Bearer ' + tok } : {}, { action })
const bearer = (t: string) => ({ authorization: 'Bearer ' + t })
const SHA = 'a'.repeat(40)
const seen: string[] = [] // every response body, to prove no PIN or hash ever leaves

const mkTeam = async (project = 'Acme', name = 'Maya', pin = 'maya-pin-1') => (await act('create', { project, name, pin })).json
beforeEach(() => { for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY']) delete process.env[k]; process.env.GEMINI_KEY_1 = 'SECRET-ONE'; resetStoreForTests(); seen.length = 0 })
afterEach(() => { vi.unstubAllGlobals(); delete process.env.GEMINI_KEY_1 })

describe('accounts', () => {
  it('creating a team makes the admin and signs them in; the ledger records it', async () => {
    const r = await act('create', { project: 'Acme', name: 'Maya', pin: 'maya-pin-1' })
    expect(r.status).toBe(201); expect(r.json.me).toMatchObject({ name: 'Maya', role: 'admin', demo: false }); expect(r.json.token).toBeTruthy()
    const l = await call(ledger, 'GET', undefined, bearer(r.json.token))
    expect(l.json.rows.some((x: any) => x.what.includes('Created the team "Acme"'))).toBe(true)
    expect((await act('create', { project: 'acme', name: 'Other', pin: 'other-pin-1' })).status).toBe(409) // team names are unique, any case
    expect((await act('create', { project: 'Demo', name: 'Zed', pin: 'zed-pin-123' })).status).toBe(400) // reserved
  })
  it('PIN rules: at least 6 characters; stored as scrypt with a per-member salt', async () => {
    expect((await act('create', { project: 'Acme', name: 'Maya', pin: '12345' })).status).toBe(400)
    const t = await mkTeam(); await act('member', { name: 'Ben', pin: 'same-pin-99', role: 'member' }, t.token); await act('member', { name: 'Cy', pin: 'same-pin-99', role: 'member' }, t.token)
    const ms = await getStore().members((await getStore().projectByName('Acme'))!.id)
    expect(ms.length).toBe(3)
    const [ben, cy] = ms.filter(m => m.name !== 'Maya')
    expect(ben.pin_hash).not.toBe(cy.pin_hash); expect(ben.pin_salt).not.toBe(cy.pin_salt) // same PIN, different salt, different hash
    expect(ms.every(m => m.pin_hash.length === 128 && !m.pin_hash.includes('pin'))).toBe(true)
  })
  it('wrong PIN is refused; the right one signs in; unknown names look the same', async () => {
    await mkTeam()
    const bad = await act('signin', { project: 'Acme', name: 'Maya', pin: 'wrong-pin-1' }), none = await act('signin', { project: 'Acme', name: 'Nobody', pin: 'wrong-pin-1' }), nop = await act('signin', { project: 'Nope', name: 'Maya', pin: 'maya-pin-1' })
    expect([bad.status, none.status, nop.status]).toEqual([401, 401, 401]); expect(none.json).toEqual(bad.json); expect(nop.json).toEqual(bad.json)
    const ok = await act('signin', { project: 'acme', name: 'maya', pin: 'maya-pin-1' })
    expect(ok.status).toBe(200); expect(ok.json.me.name).toBe('Maya')
  })
  it('5 wrong PINs lock the member for 10 minutes, even for the right PIN; the ledger says so', async () => {
    const t = await mkTeam()
    for (let i = 0; i < 5; i++) expect((await act('signin', { project: 'Acme', name: 'Maya', pin: 'wrong-pin-' + i })).status).toBe(401)
    const locked = await act('signin', { project: 'Acme', name: 'Maya', pin: 'maya-pin-1' })
    expect(locked.status).toBe(429); expect(locked.json.code).toBe('locked')
    const l = await call(ledger, 'GET', undefined, bearer(t.token))
    expect(l.json.rows.some((x: any) => x.what.includes('Locked Maya'))).toBe(true)
    vi.useFakeTimers(); vi.setSystemTime(Date.now() + 11 * 60_000)
    expect((await act('signin', { project: 'Acme', name: 'Maya', pin: 'maya-pin-1' })).status).toBe(200) // after 10 minutes
    vi.useRealTimers()
    expect(verifyChain(await getStore().allLedger()).ok).toBe(true)
  })
  it('only an admin can add members; names are unique inside a team', async () => {
    const a = await mkTeam()
    expect((await act('member', { name: 'Ben', pin: 'ben-pin-123', role: 'member' }, a.token)).status).toBe(201)
    const ben = (await act('signin', { project: 'Acme', name: 'Ben', pin: 'ben-pin-123' })).json
    expect((await act('member', { name: 'Cy', pin: 'cy-pin-1234', role: 'member' }, ben.token)).json.code).toBe('not_admin')
    expect((await act('member', { name: 'ben', pin: 'ben-pin-999', role: 'member' }, a.token)).status).toBe(409)
    expect((await act('member', { name: 'Cy', pin: 'cy-pin-1234', role: 'member' })).status).toBe(401) // no token
    expect((await call(team, 'GET', undefined, bearer(a.token))).json.members).toEqual([{ name: 'Maya', role: 'admin' }, { name: 'Ben', role: 'member' }])
    const l = await call(ledger, 'GET', undefined, bearer(a.token)); expect(l.json.rows.some((x: any) => x.what.includes('Added Ben'))).toBe(true)
  })
  it('a member of project A cannot act in project B, and sees none of its data', async () => {
    const a = await mkTeam('Alpha', 'Ann', 'ann-pin-123'), b = await mkTeam('Beta', 'Bob', 'bob-pin-123')
    const task = (await call(handover, 'PUT', { title: 'Alpha work', claims: ['src/a'], estCents: 100 }, bearer(a.token))).json.task
    expect((await call(handover, 'POST', { taskIds: [task.id], capCents: 500 }, bearer(b.token))).status).toBe(409) // not Bob's, not his project
    expect((await call(handover, 'GET', undefined, bearer(b.token))).json.tasks).toEqual([])
    // hand over in A, report, then B tries to approve and reject it
    await call(handover, 'POST', { taskIds: [task.id], capCents: 500, worker: 'agent' }, bearer(a.token))
    const at = (await call(agentToken, 'POST', {}, bearer(a.token))).json.token
    await call(next, 'GET', undefined, bearer(at))
    await call(report, 'POST', { taskId: task.id, branch: task.branch, headSha: SHA, changedFiles: ['src/a/x.ts'], changedLines: 3, testResult: 'passed' }, bearer(at))
    expect((await call(report, 'POST', { taskId: task.id, branch: task.branch, headSha: SHA, changedFiles: ['src/a/x.ts'], testResult: 'passed' }, bearer((await call(agentToken, 'POST', {}, bearer(b.token))).json.token))).status).toBe(404)
    expect((await call(approve, 'POST', { taskId: task.id, headSha: SHA }, bearer(b.token))).status).toBeGreaterThanOrEqual(400)
    expect((await call(reject, 'POST', { taskId: task.id }, bearer(b.token))).status).toBe(404)
    expect((await call(handbacks, 'GET', undefined, bearer(b.token))).json.handbacks).toEqual([])
    expect((await call(ledger, 'GET', undefined, bearer(b.token))).json.rows.some((x: any) => x.what.includes('Alpha'))).toBe(false)
    expect((await getStore().task(task.id))!.outcome).toBeNull()
  })
  it('a PIN, hash or salt is never in any response', async () => {
    const pins = ['maya-pin-1', 'ben-pin-123']
    const rs: any[] = []
    const t = await act('create', { project: 'Acme', name: 'Maya', pin: pins[0] }); rs.push(t)
    rs.push(await act('member', { name: 'Ben', pin: pins[1], role: 'member' }, t.json.token))
    rs.push(await act('signin', { project: 'Acme', name: 'Ben', pin: pins[1] }), await act('signin', { project: 'Acme', name: 'Ben', pin: 'nope-nope' }))
    rs.push(await call(team, 'GET', undefined, bearer(t.json.token)), await call(ledger, 'GET', undefined, bearer(t.json.token)), await call(tick, 'POST', {}, bearer(t.json.token)))
    const all = JSON.stringify(rs); const m = (await getStore().members((await getStore().projectByName('Acme'))!.id))[0]
    for (const bad of [...pins, 'nope-nope', m.pin_hash, m.pin_salt, 'pin_hash', 'pin_salt']) expect(all).not.toContain(bad)
  })
  it('the demo needs no PIN, is labelled, and never touches real projects', async () => {
    const real = await mkTeam()
    const d = await act('demo', { name: 'tom' }); expect(d.json.me).toMatchObject({ name: 'Tom', demo: true, project: 'Demo' })
    expect((await act('member', { name: 'Zed', pin: 'zed-pin-123', role: 'member' }, d.json.token)).status).toBe(403) // demo is fixed
    expect((await call(handover, 'GET', undefined, bearer(d.json.token))).json.tasks).toEqual([]) // Tom has no proposed demo tasks; real team's tasks are not shown
    expect((await call(ledger, 'GET', undefined, bearer(real.token))).json.rows.some((x: any) => x.what.includes('refund API'))).toBe(false)
    expect((await call(ledger, 'GET')).json.rows.some((x: any) => x.what.includes('refund API'))).toBe(true) // demo ledger without a token
    expect((await getStore().projectByName('Demo'))).toBeNull()
  })
  it('end to end: create a team, add two people, hand over a task, only the right owner can approve it', async () => {
    const maya = await mkTeam()
    await act('member', { name: 'Ben', pin: 'ben-pin-123', role: 'member' }, maya.token); await act('member', { name: 'Cy', pin: 'cy-pin-1234', role: 'member' }, maya.token)
    const ben = (await act('signin', { project: 'Acme', name: 'Ben', pin: 'ben-pin-123' })).json, cy = (await act('signin', { project: 'Acme', name: 'Cy', pin: 'cy-pin-1234' })).json
    const task = (await call(handover, 'PUT', { title: 'Invoice PDF', claims: 'src/invoices', estCents: 200 }, bearer(ben.token))).json.task
    expect(task.id).toBeTruthy()
    // Cy cannot hand over Ben's task
    expect((await call(handover, 'POST', { taskIds: [task.id], capCents: 500, worker: 'agent' }, bearer(cy.token))).status).toBe(409)
    const h = await call(handover, 'POST', { taskIds: [task.id], capCents: 500, worker: 'agent' }, bearer(ben.token)); expect(h.status).toBe(201)
    const at = (await call(agentToken, 'POST', {}, bearer(ben.token))).json.token
    expect((await call(next, 'GET', undefined, bearer(at))).json.task.taskId).toBe(task.id)
    expect((await call(next, 'GET', undefined, bearer((await call(agentToken, 'POST', {}, bearer(cy.token))).json.token))).json.task).toBeNull()
    expect((await call(report, 'POST', { taskId: task.id, branch: task.branch, headSha: SHA, changedFiles: ['src/invoices/pdf.ts'], changedLines: 12, testResult: 'passed' }, bearer(at))).json.verdict).toBe('ready')
    await call(tick, 'POST', {}, bearer(ben.token))
    for (const other of [cy, maya]) { const r = await call(approve, 'POST', { taskId: task.id, headSha: SHA }, bearer(other.token)); expect(r.status).toBe(403); expect(r.json.code).toBe('not_owner') }
    expect((await call(reject, 'POST', { taskId: task.id }, bearer(maya.token))).status).toBe(403) // even the admin is not the owner
    expect((await call(approve, 'POST', { taskId: task.id, headSha: SHA }, bearer(ben.token))).status).toBe(200)
    expect((await call(approve, 'POST', { taskId: task.id, headSha: SHA }, bearer(ben.token))).status).toBe(409)
    expect(verifyChain(await getStore().allLedger()).ok).toBe(true)
  })
})
