import { reseed } from './fixtures'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { invitePerson } from './people'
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

const mkTeam = async (project = 'Acme', name = 'Maya', pin = 'maya-pin-1') => (await act('create', { project, name, email: `${name.toLowerCase()}@example.test`, pin })).json
beforeEach(async () => { for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY']) delete process.env[k]; process.env.GEMINI_KEY_1 = 'SECRET-ONE'; await reseed(); seen.length = 0 })
afterEach(() => { vi.unstubAllGlobals(); delete process.env.GEMINI_KEY_1 })

describe('accounts', () => {
  it('creating a team makes the admin and signs them in; the ledger records it', async () => {
    const r = await act('create', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: 'maya-pin-1' })
    expect(r.status).toBe(201); expect(r.json.me).toMatchObject({ name: 'Maya', role: 'admin' }); expect(r.json.token).toBeTruthy()
    const l = await call(ledger, 'GET', undefined, bearer(r.json.token))
    expect(l.json.rows.some((x: any) => x.what.includes('Created the team "Acme"'))).toBe(true)
    expect((await act('create', { project: 'acme', name: 'Other', email: 'other@example.test', pin: 'other-pin-1' })).status).toBe(409) // team names are unique, any case
  })
  it('PIN rules: at least 6 characters; stored as scrypt with a per-member salt', async () => {
    expect((await act('create', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: '12345' })).status).toBe(400)
    const t = await mkTeam(); await invitePerson(act, t.token, 'Ben', 'same-pin-99'); await invitePerson(act, t.token, 'Cy', 'same-pin-99')
    const ms = await getStore().members((await getStore().projectByName('Acme'))!.id)
    expect(ms.length).toBe(3)
    const [ben, cy] = ms.filter(m => m.name !== 'Maya')
    expect(ben.pin_hash).not.toBe(cy.pin_hash); expect(ben.pin_salt).not.toBe(cy.pin_salt) // same PIN, different salt, different hash
    expect(ms.every(m => m.pin_hash.length === 128 && !m.pin_hash.includes('pin'))).toBe(true)
  })
  it('wrong PIN is refused; the right one signs in; unknown names look the same', async () => {
    await mkTeam()
    const bad = await act('signin', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: 'wrong-pin-1' }), none = await act('signin', { project: 'Acme', name: 'Nobody', email: 'nobody@example.test', pin: 'wrong-pin-1' }), nop = await act('signin', { project: 'Nope', name: 'Maya', email: 'maya@example.test', pin: 'maya-pin-1' })
    expect([bad.status, none.status, nop.status]).toEqual([401, 401, 401]); expect(none.json).toEqual(bad.json); expect(nop.json).toEqual(bad.json)
    const ok = await act('signin', { project: 'acme', name: 'maya', email: 'maya@example.test', pin: 'maya-pin-1' })
    expect(ok.status).toBe(200); expect(ok.json.me.name).toBe('Maya')
  })
  it('5 wrong PINs lock the member for 10 minutes, even for the right PIN; the ledger says so', async () => {
    const t = await mkTeam()
    for (let i = 0; i < 5; i++) expect((await act('signin', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: 'wrong-pin-' + i })).status).toBe(401)
    const locked = await act('signin', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: 'maya-pin-1' })
    expect(locked.status).toBe(429); expect(locked.json.code).toBe('locked')
    const l = await call(ledger, 'GET', undefined, bearer(t.token))
    expect(l.json.rows.some((x: any) => x.what.includes('Locked Maya'))).toBe(true)
    vi.useFakeTimers(); vi.setSystemTime(Date.now() + 11 * 60_000)
    expect((await act('signin', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: 'maya-pin-1' })).status).toBe(200) // after 10 minutes
    vi.useRealTimers()
    expect(verifyChain(await getStore().allLedger()).ok).toBe(true)
  })
  it('only an admin can invite; names and addresses are unique inside a team; nobody is added without the invite link', async () => {
    const a = await mkTeam()
    expect((await invitePerson(act, a.token, 'Ben', 'ben-pin-123')).status).toBe(201)
    const ben = (await act('signin', { project: 'Acme', name: 'Ben', pin: 'ben-pin-123' })).json
    expect((await act('invite-create', { name: 'Cy', email: 'cy@example.test' }, ben.token)).json.code).toBe('not_admin')
    expect((await act('invite-create', { name: 'ben', email: 'other@example.test' }, a.token)).status).toBe(409)
    expect((await act('invite-create', { name: 'Cy', email: 'BEN@example.test' }, a.token)).json.code).toBe('email_taken')
    expect((await act('invite-create', { name: 'Cy', email: 'cy@example.test' })).status).toBe(401) // no token
    expect((await act('member', { name: 'Cy', pin: 'cy-pin-1234', role: 'member' }, a.token)).status).toBe(404) // the old add-with-a-PIN route is gone
    const list = (await call(team, 'GET', undefined, bearer(a.token))).json.members
    expect(list.map((m: any) => [m.name, m.role])).toEqual([['Maya', 'admin'], ['Ben', 'member']])
    expect((await call(team, 'GET', undefined, bearer(ben.token))).json.members[0]).toEqual({ name: 'Maya', role: 'admin', agentTool: null }) // a member sees no addresses
    const l = await call(ledger, 'GET', undefined, bearer(a.token)); expect(l.json.rows.some((x: any) => x.what.includes('Invited Ben'))).toBe(true)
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
    const t = await act('create', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: pins[0] }); rs.push(t)
    rs.push(await invitePerson(act, t.json.token, 'Ben', pins[1]))
    rs.push(await act('signin', { project: 'Acme', name: 'Ben', email: 'ben@example.test', pin: pins[1] }), await act('signin', { project: 'Acme', name: 'Ben', email: 'ben@example.test', pin: 'nope-nope' }))
    rs.push(await call(team, 'GET', undefined, bearer(t.json.token)), await call(ledger, 'GET', undefined, bearer(t.json.token)), await call(tick, 'POST', {}, bearer(t.json.token)))
    const all = JSON.stringify(rs); const m = (await getStore().members((await getStore().projectByName('Acme'))!.id))[0]
    for (const bad of [...pins, 'nope-nope', m.pin_hash, m.pin_salt, 'pin_hash', 'pin_salt']) expect(all).not.toContain(bad)
  })
  it('there is no sample team: no sample entry route, nothing is served without signing in, and a real team never sees another team\'s rows', async () => {
    const real = await mkTeam()
    expect((await act('demo', { name: 'tom' })).status).toBe(404)
    for (const [h, m] of [[ledger, 'GET'], [handbacks, 'GET'], [handover, 'GET'], [team, 'GET']] as const) expect((await call(h, m)).status).toBe(401)
    expect((await call(ledger, 'GET', undefined, bearer(real.token))).json.rows.every((x: any) => !x.what.includes('refund API'))).toBe(true) // the fixture team's rows are not here
    expect((await call(handover, 'GET', undefined, bearer(real.token))).json.tasks).toEqual([])
    expect((await getStore().projectByName('Demo'))).toBeNull()
  })
  it('end to end: create a team, add two people, hand over a task, only the right owner can approve it', async () => {
    const maya = await mkTeam()
    await invitePerson(act, maya.token, 'Ben', 'ben-pin-123'); await invitePerson(act, maya.token, 'Cy', 'cy-pin-1234')
    const ben = (await act('signin', { project: 'Acme', name: 'Ben', email: 'ben@example.test', pin: 'ben-pin-123' })).json, cy = (await act('signin', { project: 'Acme', name: 'Cy', email: 'cy@example.test', pin: 'cy-pin-1234' })).json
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
