import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import team from '../api/team'
import handover from '../api/handover'
import tick from '../api/tick'
import agentApi from '../api/agent/[action]'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { setMailTransportForTests, type Mail } from '../api/_lib/mailer'
import { loadApp } from '../api/_lib/app'
import { fromModel } from '../api/_lib/jobs'
import { HELLO, WELCOME, stepsIn, welcomeIn } from '../api/_lib/tour'
import type { AppState } from '../api/_lib/state'

async function call(h: unknown, method: string, body?: unknown, tok?: string, query: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers: tok ? { authorization: 'Bearer ' + tok } : {} }, res)
  return { status, json }
}
const acc = (action: string, body: unknown, tok?: string) => call(team, 'POST', body, tok, { action })
const job = (action: string, body: unknown, tok: string) => call(handover, 'POST', body, tok, { action })
const state = async (tok: string) => (await call(handover, 'GET', undefined, tok, { action: 'state' })).json.state as AppState
const agent = (action: string, method: string, body: unknown, tok: string) => call(agentApi, method, body, tok, { action })
let outbox: Mail[] = []
const code = (to: string) => /code is (\d{6})/.exec([...outbox].reverse().find(m => m.to === to && m.text.includes('code is'))!.text)![1]
const sha = (c: string) => c.repeat(40)

async function person(name: string, pin = 'pin-' + name) {
  const email = `${name.toLowerCase()}@example.test`, r = (await acc('signup', { name, email, pin })).json
  await acc('email-verify', { challengeId: r.verify.challengeId, code: code(email) }, r.token)
  return { name, email, pin, tok: r.token as string }
}
type P = Awaited<ReturnType<typeof person>>
const connect = async (p: P, tool = 'claude') => { const r = (await agent('token', 'POST', { tool }, p.tok)).json; return { id: r.agentId as string, tok: r.token as string } }
/** Two people in one team, each with their own agent. */
async function pair() {
  const tom = await person('Tom'); tom.tok = (await acc('team-make', { name: 'Harbour' }, tom.tok)).json.token
  await acc('invite-create', { name: 'Abi', email: 'abi@example.test' }, tom.tok)
  const link = [...outbox].reverse().find(m => m.text.includes('/join/'))!.text.split('/join/')[1].split(/\s/)[0], abi = await person('Abi')
  abi.tok = (await acc('join-more', { token: link }, abi.tok)).json.token
  return { tom, abi }
}
async function handOver(p: P, ask: string, writes: string[], reads: string[] = []) {
  const id = (await job('read', { ask }, p.tok)).json.id as string
  await job('edit', { id, writes }, p.tok); if (reads.length) await getStore().patchCard(id, c => ({ ...c, reads }))
  const r = await job('go', { ids: [id] }, p.tok); expect(r.json.message ?? '').toBe(''); return id
}
const stateOf = async (p: P, id: string) => (await state(p.tok)).jobs.find(j => j.id === id)!
async function doStep(a: { tok: string }, over: Record<string, unknown> = {}) {
  const t = (await agent('next', 'GET', undefined, a.tok)).json.task; if (!t) return null
  return { task: t, ...(await agent('step', 'POST', { taskId: t.taskId, stepId: t.step.id, headSha: sha('a'), tests: 'passed', files: [{ path: `${t.scope[0]}/x.ts`, added: 5, removed: 1 }], summary: 'Did it.', ...over }, a.tok)) }
}

beforeEach(() => { for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'GEMINI_KEY_1', 'APP_URL']) delete process.env[k]; process.env.AUTH_SECRET = 'test-secret-0123456789abcdef'; process.env.ADMIN_EMAILS = 'boss@example.test'; resetStoreForTests(); outbox = []; setMailTransportForTests(async m => { outbox.push(m) }) })
afterEach(() => { setMailTransportForTests(null); vi.unstubAllGlobals(); vi.useRealTimers(); delete process.env.GEMINI_KEY_1; delete process.env.ADMIN_EMAILS })


const look = (tok: string) => call(team, 'GET', undefined, tok, { action: 'admin-all' })
const STOPS = [{ to: 'schedule', title: 'Repeat a job', text: 'Pick the days and the time.' }]
describe('the welcome and the updates', () => {
  it('a new person sees the welcome once, in every team they are in', async () => {
    const { tom, abi } = await pair(); expect((await state(abi.tok)).tour).toMatchObject({ first: true, updates: [], welcome: { on: true, hello: HELLO, seconds: 10 } })
    expect((await job('seen', { welcome: true }, abi.tok)).json.state.tour.first).toBe(false); expect((await state(abi.tok)).tour.first).toBe(false); expect((await state(tom.tok)).tour.first).toBe(true)
    const own = (await state(abi.tok)).spaces[0], other = (await acc('switch', { space: own.id }, abi.tok)).json.token; if (other) expect((await state(other)).tour.first).toBe(false)
  })
  it('the admin sends an update: people from before see it once, people who join later do not, and it can be taken back', async () => {
    const boss = await person('Boss'), tom = await person('Tom'), up = { title: 'Jobs can repeat', note: 'Pick the days and Hardy starts them.', hardy: 'I like a routine.', steps: STOPS }
    vi.useFakeTimers({ now: Date.now() + 60_000, toFake: ['Date'] })
    expect((await acc('admin-update', up, tom.tok)).status).toBe(404); expect((await acc('admin-update', { ...up, title: ' ' }, boss.tok)).json.code).toBe('bad_update'); expect((await acc('admin-update', { ...up, steps: [{ to: 'nowhere', title: 'x', text: 'y' }] }, boss.tok)).json.code).toBe('bad_steps')
    const a = (await acc('admin-update', up, boss.tok)).json.admin; expect(a.updates[0]).toMatchObject({ title: up.title, seen: 0, of: 2 }); expect(a.log[0].what).toContain('Jobs can repeat')
    const id = a.updates[0].id; expect((await state(tom.tok)).tour.updates).toMatchObject([{ id, steps: STOPS }]); expect((await job('seen', { update: id }, tom.tok)).json.state.tour.updates).toEqual([]); expect((await look(boss.tok)).json.admin.updates[0]).toMatchObject({ seen: 1, of: 2 })
    vi.useFakeTimers({ now: Date.now() + 60_000, toFake: ['Date'] }); const late = await person('Late'); expect((await state(late.tok)).tour).toMatchObject({ first: true, updates: [] }); expect((await state(late.tok)).tour.past).toHaveLength(1)
    expect((await acc('admin-update-drop', { id }, boss.tok)).json.admin.updates).toEqual([]); expect((await state(boss.tok)).tour.updates).toEqual([]); expect((await acc('admin-update-drop', { id }, boss.tok)).status).toBe(404)
  })
  it('the admin writes the welcome and can switch it off', async () => {
    const boss = await person('Boss'), tom = await person('Tom')
    expect((await acc('admin-welcome', { on: true, hello: 'Hello there', hardy: 'Hi', seconds: 99 }, boss.tok)).json.admin.welcome).toEqual({ on: true, hello: 'Hello there', hardy: 'Hi', seconds: 30 }); expect((await state(tom.tok)).tour.welcome.hello).toBe('Hello there')
    await acc('admin-welcome', { on: false }, boss.tok); expect((await state(tom.tok)).tour.first).toBe(false)
  })
  it('bad or old data never breaks a page', () => { expect(welcomeIn(undefined).on).toBe(true); expect(stepsIn('x')).toEqual([]); expect(stepsIn([null, { to: 'home', title: 'A', text: '' }])).toEqual([]); expect(new Set(WELCOME.map(s => s.to)).size).toBe(WELCOME.length) })
})
describe('Hardy suggests what comes next', () => {
  const finish = async (p: P, a: { tok: string }, over = {}) => { const id = await handOver(p, 'Build the basket page for the shop', ['src/cart']); const r = (await doStep(a, over))!; expect(r.json.verdict).toBe('finished'); return id }
  it('only after the job is finished, only to its owner, and yes or no closes it', async () => {
    const { tom, abi } = await pair(), a = await connect(tom), id = await handOver(tom, 'Build the basket page for the shop', ['src/cart'])
    await getStore().patchCard(id, c => ({ ...c, next: [{ id: 'n1', text: 'Design the empty basket screen', why: 'The plan leaves it plain.', from: 'hardy', state: 'open' }] })); expect((await stateOf(tom, id)).next).toEqual([])
    expect((await doStep(a, { next: '- The pay button on the basket does nothing yet\n- x' }))!.json.verdict).toBe('finished')
    expect((await stateOf(tom, id)).next).toMatchObject([{ text: 'The pay button on the basket does nothing yet', from: 'agent' }]); expect((await stateOf(abi, id)).next).toEqual([])
    const n = (await stateOf(tom, id)).next[0].id; expect((await job('next', { id, next: n, yes: true }, abi.tok)).status).toBe(404)
    const before = (await state(tom.tok)).jobs.length; expect((await job('next', { id, next: n, yes: false }, tom.tok)).status).toBe(200); expect((await stateOf(tom, id)).next[0].id).toBe('n1'); expect((await job('next', { id, next: n, yes: true }, tom.tok)).json.code).toBe('answered')
    await job('next', { id, next: 'n1', yes: false }, tom.tok); expect((await stateOf(tom, id)).next).toEqual([]); expect((await state(tom.tok)).jobs.length).toBe(before)
  })
  it('two times no means quiet, and the person can switch it off', async () => {
    const tom = await person('Tom'), a = await connect(tom), one = await finish(tom, a, { next: 'The pay button does nothing yet\nThe empty basket has no design' })
    for (let i = 0; i < 2; i++) await job('next', { id: one, next: (await stateOf(tom, one)).next[0].id, yes: false }, tom.tok)
    const two = await finish(tom, a, { next: 'The footer links go nowhere' }); expect((await stateOf(tom, two)).next).toEqual([])
    const abi = await person('Abi'), b = await connect(abi), three = await finish(abi, b, { next: 'The footer links go nowhere' }); expect((await stateOf(abi, three)).next).toHaveLength(1)
    const s = (await job('seen', { suggest: false }, abi.tok)).json.state; expect(s.suggest).toBe(false); expect(s.jobs.find((j: { id: string }) => j.id === three).next).toEqual([])
  })
  it("reads ideas from the model's plan, two at most", () => { const r = fromModel('Build a page', JSON.stringify({ outcome: 'A page', steps: [{ title: 'Do it', minutes: 30 }], next: [{ text: 'Design the page', why: 'It is plain' }, { text: 'Write the help' }, { text: 'Third idea here' }] })); expect(r.next).toHaveLength(2); expect(r.next![0]).toMatchObject({ text: 'Design the page', from: 'hardy', state: 'open' }) })
})
describe('a handover that runs for days', () => {
  it('five steps over four days: the computer sleeps every night, nothing is lost and nothing is done twice', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); const tom = await person('Tom'); let a = await connect(tom); const id = (await job('read', { ask: 'Move the whole shop to the new design' }, tom.tok)).json.id as string, H = 3_600_000
    const signIn = async () => { tom.tok = (await acc('signin', { email: tom.email, pin: tom.pin, stay: true })).json.token ?? tom.tok }
    await job('edit', { id, writes: ['src/shop'], hours: 168 }, tom.tok); await getStore().patchCard(id, c => ({ ...c, steps: [1, 2, 3, 4, 5].map(n => ({ ...c.steps[0], id: 's' + n, title: 'Part ' + n })) })); expect((await job('go', { ids: [id] }, tom.tok)).status).toBe(200)
    const beats = async (hours: number) => { const t = (await agent('next', 'GET', undefined, a.tok)).json.task; for (let m = 0; m < hours * 60; m += 10) { vi.setSystemTime(Date.now() + 10 * 60_000); expect((await agent('heartbeat', 'POST', { taskId: t.taskId }, a.tok)).status).toBe(200) } return t }
    for (let day = 1; day <= 4; day++) {
      const t = await beats(3); expect(t.step.id).toBe('s' + day); expect((await agent('step', 'POST', { taskId: t.taskId, stepId: t.step.id, headSha: sha(String(day)), tests: 'passed', files: [{ path: 'src/shop/x.ts', added: 5, removed: 1 }], summary: 'Did it.' }, a.tok)).json.verdict).toBe('done')
      const half = (await agent('next', 'GET', undefined, a.tok)).json.task; expect(half.step.id).toBe('s' + (day + 1)) // asleep in the middle of the next part
      vi.setSystemTime(Date.now() + 14 * H); await signIn(); const s = await stateOf(tom, id); expect(s.state).toBe('working'); expect(s.steps.filter(x => x.state === 'done')).toHaveLength(day); expect(s.steps[day].state).toBe('waiting')
    }
    const r = (await doStep(a, { files: [{ path: 'src/shop/x.ts', added: 1, removed: 0 }] }))!; expect(r.json.verdict).toBe('finished'); const s = await stateOf(tom, id); expect(s.state).toBe('ready'); expect(s.steps.map(x => x.state)).toEqual(Array(5).fill('done')); expect(s.steps.every(x => x.tries <= 2)).toBe(true)
  })
  it('the clock in the database opens the night watch with its own secret, and nobody else does', async () => {
    const t = 'ab'.repeat(24), knock = (k?: string) => call(tick, 'POST', {}, k); expect((await knock(t)).status).toBe(401)
    await getStore().putAppSetting({ name: 'watch', value: { hash: createHash('sha256').update(t).digest('hex') }, updated_by: 'Aurora' }); await loadApp(getStore(), true)
    expect((await knock(t)).json).toMatchObject({ watched: 0, failed: 0 }); for (const k of [undefined, 'cd'.repeat(24), t.slice(2), 'x']) expect((await knock(k)).status).toBe(401)
  })
})
