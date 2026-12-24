import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import team from '../api/team'
import handover from '../api/handover'
import approve from '../api/approve'
import reject from '../api/reject'
import agentApi from '../api/agent/[action]'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { setMailTransportForTests, type Mail } from '../api/_lib/mailer'
import { QUIET_MS, fromModel, fromWords, suggest, tickJobs } from '../api/_lib/jobs'
import { seal, unseal } from '../api/_lib/settings'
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

beforeEach(() => { for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'GEMINI_KEY_1', 'APP_URL']) delete process.env[k]; process.env.AUTH_SECRET = 'test-secret-0123456789abcdef'; resetStoreForTests(); outbox = []; setMailTransportForTests(async m => { outbox.push(m) }) })
afterEach(() => { setMailTransportForTests(null); vi.unstubAllGlobals(); delete process.env.GEMINI_KEY_1 })

describe('accounts belong to a person', () => {
  it('sign up asks for no team, sign in needs only email and PIN, and a team is made inside', async () => {
    const p = await person('Tom'), s = await state(p.tok)
    expect(s.team).toBeNull(); expect(s.people).toHaveLength(1)
    const back = await acc('signin', { email: 'TOM@example.test', pin: p.pin }); expect(back.status).toBe(200)
    expect((await acc('signin', { email: p.email, pin: 'wrong-pin' })).status).toBe(401)
    const none = await acc('signin', { email: 'nobody@example.test', pin: 'wrong-pin' }), wrong = await acc('signin', { email: p.email, pin: 'wrong-pin' }); expect(none.json).toEqual(wrong.json)
    const made = await acc('team-make', { name: 'Harbour' }, p.tok); expect(made.status).toBe(201)
    expect((await state(made.json.token)).team).toBe('Harbour'); expect((await acc('team-make', { name: 'Again' }, p.tok)).status).toBe(409)
  })
  it('five wrong PINs lock the email sign-in', async () => {
    const p = await person('Tom'); for (let i = 0; i < 5; i++) await acc('signin', { email: p.email, pin: 'nope-nope' })
    expect((await acc('signin', { email: p.email, pin: p.pin })).status).toBe(429)
  })
  it('an address with a checked account cannot sign up again', async () => { await person('Tom'); expect((await acc('signup', { name: 'Eve', email: 'tom@example.test', pin: 'evil-pin' })).json.code).toBe('email_taken') })
  it('someone who types your address but never checks it cannot reach your spaces', async () => {
    const eve = (await acc('signup', { name: 'Eve', email: 'tom@example.test', pin: 'evil-pin' })).json, tom = await person('Tom')
    const space = getStore() as any, toms = space.mb.find((m: any) => m.name === 'Tom').project_id
    expect((await acc('switch', { space: toms }, eve.token)).status).toBe(404); expect((await state(eve.token)).spaces).toEqual([]); void tom
  })
  it('an invited person with an account joins with one press and can move between spaces', async () => {
    const { tom, abi } = await pair(), s = await state(abi.tok)
    expect(s.team).toBe('Harbour'); expect(s.spaces.map(x => x.name)).toEqual(['Just you']); expect((await state(tom.tok)).people.map(p => p.name).sort()).toEqual(['Abi', 'Tom'])
    const home = await acc('switch', { space: s.spaces[0].id }, abi.tok); expect((await state(home.json.token)).team).toBeNull()
  })
  it('a forgotten PIN is reset by email alone', async () => {
    const p = await person('Tom'), c = (await acc('pin-forgot', { email: p.email })).json.challengeId
    expect((await acc('pin-reset', { challengeId: c, code: code(p.email), pin: 'brand-new-pin' })).status).toBe(200)
    expect((await acc('signin', { email: p.email, pin: 'brand-new-pin' })).status).toBe(200)
  })
})

describe('the review card', () => {
  it('without a model it repeats the words, says so, and does not invent files', async () => {
    const p = await person('Tom'); await connect(p); const id = (await job('read', { ask: 'Add a CSV button on invoices. It must follow the filters.' }, p.tok)).json.id, j = await stateOf(p, id)
    expect(j.by).toBe('words'); expect(j.outcome).toContain('CSV'); expect(j.guesses).toEqual([]); expect(j.writes).toEqual([])
    expect((await job('go', { ids: [id] }, p.tok)).json.code).toBe('no_files')
  })
  it('reads the model answer, keeps only clean paths, and always adds the project tests', async () => {
    process.env.GEMINI_KEY_1 = 'fake-model-key'
    const answer = { title: 'Reset password by email', outcome: 'People can reset their password.', asked: ['A link by email'], filled: [{ text: 'Works once', why: 'Safer' }], checks: [{ text: 'Link dies', how: 'A test', judge: false }, { text: 'Looks right', how: 'You look', judge: true }], steps: [{ title: 'Build it', minutes: 999 }, { title: 'Test it', minutes: 20 }], writes: ['src/auth', '../../etc', '/abs'], reads: ['src/ui'] }
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }), { status: 200 })))
    const p = await person('Tom'); await connect(p); const j = await stateOf(p, (await job('read', { ask: 'Let people reset their password by email.' }, p.tok)).json.id)
    expect(j.by).toBe('model'); expect(j.writes).not.toContain('../../etc'); expect(j.writes).toContain('src/auth'); expect(j.steps[0].minutes).toBe(120); expect(j.checks.map(c => c.kind)).toEqual(['proof', 'you', 'tests'])
  })
  it('a broken model answer falls back to the words', () => { expect(() => fromModel('x', '{"outcome":""}')).toThrow(); expect(fromWords('Do this. Then that.').asked).toEqual(['Do this.', 'Then that.']) })
  it('can be corrected before the yes and is locked after it; nobody else can touch or see a draft', async () => {
    const { tom, abi } = await pair(); await connect(tom); const id = (await job('read', { ask: 'Make search fast for everyone.' }, tom.tok)).json.id
    expect((await state(abi.tok)).jobs).toEqual([]); expect((await job('edit', { id, outcome: 'Hacked' }, abi.tok)).status).toBe(403)
    await job('edit', { id, outcome: 'Search answers at once.', writes: ['src/search'], capCredits: 900, addCheck: 'Under 200 ms' }, tom.tok)
    expect((await job('go', { ids: [id] }, tom.tok)).status).toBe(200); expect((await job('edit', { id, outcome: 'Something else' }, tom.tok)).json.code).toBe('locked')
    expect((await stateOf(tom, id)).outcome).toBe('Search answers at once.')
  })
  it('takes only Hardy\'s own credits, once, and gives them back when a waiting job is pulled out', async () => {
    const p = await person('Tom'); await connect(p); const id = await handOver(p, 'Make search fast for everyone.', ['src/search']), j = await stateOf(p, id), hardy = j.spend.find(x => x.who === 'hardy')!.credits
    expect((await state(p.tok)).credits.left).toBe(500 - hardy)
    const second = await handOver(p, 'Change search colours please.', ['src/search']); expect((await stateOf(p, second)).state).toBe('queued'); const before = (await state(p.tok)).credits.left
    await job('stop', { id: second }, p.tok); expect((await stateOf(p, second)).state).toBe('draft'); expect((await state(p.tok)).credits.left).toBeGreaterThan(before)
  })
})

describe('who goes first', () => {
  it('different files run together; the same files wait, and the second is built on the finished first', async () => {
    const { tom, abi } = await pair(), a1 = await connect(tom), a2 = await connect(abi)
    const first = await handOver(tom, 'Rework the sign in page.', ['src/auth']), other = await handOver(abi, 'Write the help pages.', ['docs']), second = await handOver(abi, 'Slow down sign in tries.', ['src/auth/session.ts'])
    expect([(await stateOf(tom, first)).state, (await stateOf(abi, other)).state, (await stateOf(abi, second)).state]).toEqual(['working', 'working', 'queued'])
    expect((await doStep(a1))!.json.verdict).toBe('finished'); expect((await stateOf(abi, second)).state).toBe('working'); expect((await stateOf(abi, second)).after).toEqual([first])
    await doStep(a2); const n = await doStep(a2, { files: [{ path: 'src/auth/session.ts', added: 1, removed: 0 }] }); expect(n!.task.bases).toEqual([(await stateOf(tom, first)).branch])
    const j2 = await stateOf(abi, second); expect(j2.state).toBe('ready')
    expect((await call(approve, 'POST', { taskId: second, headSha: j2.headSha }, abi.tok)).json.code).toBe('built_on')
    await call(approve, 'POST', { taskId: first, headSha: sha('a') }, tom.tok); expect((await call(approve, 'POST', { taskId: second, headSha: j2.headSha }, abi.tok)).status).toBe(200)
  })
  it('a person can ask to go first while the other job has not started', async () => {
    const { tom, abi } = await pair(); const a1 = await connect(tom); await connect(abi)
    await handOver(tom, 'Rework the sign in page.', ['src/auth']); const b = await handOver(tom, 'Rename the sign in button.', ['src/auth']), c = await handOver(abi, 'Slow down sign in tries.', ['src/auth'])
    expect((await job('swap', { id: c, first: b }, abi.tok)).json.asked).toBe(true); expect((await stateOf(tom, b)).swap?.from).toBe('Abi')
    expect((await job('swap-answer', { id: b, yes: true }, abi.tok)).status).toBe(403); await job('swap-answer', { id: b, yes: true }, tom.tok)
    await doStep(a1); expect((await stateOf(abi, c)).state).toBe('working'); expect((await stateOf(tom, b)).state).toBe('queued')
  })
})

describe('agents and steps', () => {
  it('files outside the job, failing tests or no tests are sent back with the reason; three tries and it is stuck', async () => {
    const p = await person('Tom'), a = await connect(p), id = await handOver(p, 'Make search fast for everyone.', ['src/search'])
    const x = await doStep(a, { files: [{ path: 'src/billing/pay.ts', added: 1, removed: 0 }] }); expect(x!.json).toMatchObject({ verdict: 'again' }); expect(x!.json.reason).toContain('src/billing/pay.ts')
    const y = await doStep(a, { tests: 'failed' }); expect(y!.task.step).toMatchObject({ tryNo: 2 }); expect(y!.task.step.sentBack).toContain('src/billing/pay.ts'); expect(y!.json.verdict).toBe('again')
    expect((await doStep(a, { tests: 'not-tested' }))!.json.verdict).toBe('stuck'); const j = await stateOf(p, id); expect(j.state).toBe('stuck'); expect((await state(p.tok)).reports[0].title).toContain('stuck')
    await job('retry', { id }, p.tok); expect((await doStep(a))!.json.verdict).toBe('finished'); expect((await stateOf(p, id)).state).toBe('ready')
  })
  it('an agent that did nothing or stopped with an error is never a finished job', async () => {
    const p = await person('Tom'), a = await connect(p), id = await handOver(p, 'Make search fast for everyone.', ['src/search'])
    expect((await doStep(a, { files: [] }))!.json).toMatchObject({ verdict: 'again', reason: 'Nothing was changed in this step.' })
    const x = await doStep(a, { files: [], tests: 'not-tested', agentError: 'Not logged in. Please run /login' }); expect(x!.json.reason).toContain('Please run /login')
    await doStep(a, { files: [], tests: 'not-tested', agentError: 'Not logged in. Please run /login' }); const j = await stateOf(p, id); expect(j.state).toBe('stuck'); expect(j.why).toContain('Please run /login')
  })
  it('a path that climbs out of the job is outside the job', async () => {
    const p = await person('Tom'), a = await connect(p); await handOver(p, 'Make search fast for everyone.', ['src/search'])
    for (const path of ['src/search/../billing/pay.ts', '../other/x.ts', '/etc/passwd']) { await getStore().patchCard((await state(p.tok)).jobs[0].id, c => { c.steps[0].tries = 0; return c }); expect((await doStep(a, { files: [{ path, added: 1, removed: 0 }] }))!.json.verdict, path).toBe('again') }
  })
  it('real file names with brackets count as inside the job, and files outside it are put back by the helper on the next try', async () => {
    const p = await person('Tom'), a = await connect(p), id = await handOver(p, 'Make the app page nicer.', ['src/app']), f = (path: string) => ({ path, added: 1, removed: 0 })
    expect((await doStep(a, { files: [f('src/app/[id]/page.tsx'), f('src/billing/pay.ts')] }))!.json.reason).toContain('src/billing/pay.ts')
    const again = (await agent('next', 'GET', undefined, a.tok)).json.task; expect(again.undo).toEqual(['src/billing/pay.ts']); expect(again.step.sentBack).toContain('src/billing/pay.ts')
    expect((await doStep(a, { files: [f('src/app/[id]/page.tsx')] }))!.json.verdict).toBe('finished'); expect((await stateOf(p, id)).steps[0].files[0].path).toBe('src/app/[id]/page.tsx')
    for (const w of ['src/*.ts', 'src/app/[id]', '../up']) { const x = await job('read', { ask: 'Make the wildcard job work.' }, p.tok); expect((await job('edit', { id: x.json.id, writes: [w] }, p.tok)).status, w).toBe(400) }
  })
  it('changed old tests that fail in their old version become a check for the person, never a quiet pass', async () => {
    const p = await person('Tom'), a = await connect(p), id = await handOver(p, 'Make search fast for everyone.', ['src/search'])
    await doStep(a, { oldTests: { changed: ['src/search/a.test.ts'], result: 'failed' } }); const j = await stateOf(p, id), k = j.checks.find(c => c.id === 'oldtests')!
    expect(j.state).toBe('ready'); expect(k.state).toBe('you'); expect(k.proof).toContain('src/search/a.test.ts')
    const id2 = await handOver(p, 'Make the menu nicer for everyone.', ['src/menu']); await doStep(a, { headSha: sha('b'), oldTests: { changed: ['src/menu/a.test.ts'], result: 'passed' } }); expect((await stateOf(p, id2)).checks.some(c => c.id === 'oldtests')).toBe(false)
  })
  it('two finished jobs are tested together once, and a failure shows on both', async () => {
    const p = await person('Tom'), a = await connect(p), one = await handOver(p, 'Make search fast for everyone.', ['src/search']); await doStep(a)
    expect((await agent('next', 'GET', undefined, a.tok)).json.task).toBeNull()
    const two = await handOver(p, 'Make the menu nicer for everyone.', ['src/menu']); await doStep(a, { headSha: sha('b') })
    const t = (await agent('next', 'GET', undefined, a.tok)).json.task; expect(t.kind).toBe('together'); expect(t.jobs).toHaveLength(2)
    expect((await agent('next', 'GET', undefined, a.tok)).json.task).toBeNull() // someone is on it
    expect((await agent('step', 'POST', { together: { key: 'other', result: 'passed' } }, a.tok)).json.old).toBe(true)
    expect((await agent('step', 'POST', { together: { key: t.key, result: 'failed', detail: 'x' } }, a.tok)).json.ok).toBe(true)
    expect((await stateOf(p, one)).together).toMatchObject({ result: 'failed', with: [{ id: two }] }); expect((await stateOf(p, two)).together!.with[0].id).toBe(one)
    expect((await agent('next', 'GET', undefined, a.tok)).json.task).toBeNull()
    await call(reject, 'POST', { taskId: two, reason: 'Not now please' }, p.tok); expect((await stateOf(p, one)).together).toBeNull()
  })
  it('a job built on another one is not tested together with it: it already contains it', async () => {
    const p = await person('Tom'), a = await connect(p); await handOver(p, 'Make search fast for everyone.', ['src/search']); await handOver(p, 'Make search pretty for everyone.', ['src/search']); await doStep(a); await doStep(a, { headSha: sha('b') })
    expect((await agent('next', 'GET', undefined, a.tok)).json.task).toBeNull()
  })
  it('what is typed in Claude Code shows in the open job, only with an agent key', async () => {
    const p = await person('Tom'), a = await connect(p); expect((await agent('heartbeat', 'POST', { mirror: { from: 'person', text: 'hello' } }, a.tok)).json.shown).toBe(false)
    await handOver(p, 'Make search fast for everyone.', ['src/search']); await agent('heartbeat', 'POST', { mirror: { from: 'person', text: 'Use the old index' } }, a.tok)
    expect((await state(p.tok)).messages.at(-1)).toMatchObject({ from: 'tom', text: 'Use the old index', typed: true }); expect((await agent('next', 'GET', undefined, a.tok)).json.task.notes.join()).toContain('Tom: Use the old index')
    expect((await agent('heartbeat', 'POST', { mirror: { from: 'person', text: 'x' } }, p.tok)).status).toBe(400)
  })
  it('a waiting agent keeps its step and says why in the chat', async () => {
    const p = await person('Tom'), a = await connect(p), id = await handOver(p, 'Make search fast for everyone.', ['src/search']); await agent('next', 'GET', undefined, a.tok)
    expect((await agent('heartbeat', 'POST', { taskId: id, note: 'Claude Code has hit its session limit. It tries again every 15 minutes.' }, a.tok)).status).toBe(200); expect((await state(p.tok)).messages.at(-1)!.text).toContain('session limit')
  })
  it('a check passes only when the agent names a test that is part of the work', async () => {
    const p = await person('Tom'), a = await connect(p), id = await handOver(p, 'It is fast. It is blue.', ['src/search'])
    const t = (await agent('next', 'GET', undefined, a.tok)).json.task, [c1, c2] = t.checks
    await agent('step', 'POST', { taskId: t.taskId, stepId: t.step.id, headSha: sha('b'), tests: 'passed', files: [{ path: 'src/search/fast.test.ts', added: 9, removed: 0 }], proof: [{ check: c1.id, test: 'src/search/fast.test.ts::fast' }, { check: c2.id, test: 'made/up.test.ts', note: 'trust me' }] }, a.tok)
    const j = await stateOf(p, id); expect(j.checks.map(c => c.state)).toEqual(['pass', 'you', 'pass']); expect(j.checks[1].proof).toContain('trust me')
  })
  it('a teammate\'s agent works for you only while its owner shares it', async () => {
    const { tom, abi } = await pair(), theirs = await connect(abi, 'codex'); await connect(tom)
    const id = (await job('read', { ask: 'Make search fast for everyone.' }, tom.tok)).json.id, step = (await stateOf(tom, id)).steps[0].id
    expect((await job('edit', { id, writes: ['src/search'], stepAgent: { step, agent: theirs.id } }, tom.tok)).json.code).toBe('not_shared')
    expect((await job('agent', { id: theirs.id, shared: true }, tom.tok)).status).toBe(403); await job('agent', { id: theirs.id, shared: true }, abi.tok)
    await job('edit', { id, writes: ['src/search'], stepAgent: { step, agent: theirs.id } }, tom.tok); await job('go', { ids: [id] }, tom.tok)
    await job('agent', { id: theirs.id, shared: false }, abi.tok); expect((await agent('next', 'GET', undefined, theirs.tok)).json.task).toBeNull()
    await job('agent', { id: theirs.id, shared: true }, abi.tok); expect((await agent('next', 'GET', undefined, theirs.tok)).json.task.taskId).toBe(id)
  })
  it('a disconnected agent\'s key stops at once, and an agent key can never approve', async () => {
    const p = await person('Tom'), a = await connect(p), id = await handOver(p, 'Make search fast for everyone.', ['src/search']); await doStep(a)
    expect((await call(approve, 'POST', { taskId: id, headSha: sha('a') }, a.tok)).status).toBe(401)
    await job('agent', { id: a.id, remove: true }, p.tok); expect((await agent('next', 'GET', undefined, a.tok)).status).toBe(401)
  })
  it('a quiet agent loses the step, and no screen has to be open for the limits to work', async () => {
    const p = await person('Tom'), a = await connect(p), id = await handOver(p, 'Make search fast for everyone.', ['src/search']); await agent('next', 'GET', undefined, a.tok)
    const project = (getStore() as any).t[0].project_id; await tickJobs(getStore(), project, Date.now() + QUIET_MS + 1000); expect((await stateOf(p, id)).steps[0].state).toBe('waiting')
    await tickJobs(getStore(), project, Date.now() + 17 * 3_600_000); expect((await stateOf(p, id)).state).toBe('stuck')
  })
  it('the credit limit stops the job', async () => {
    const p = await person('Tom'), a = await connect(p), id = await handOver(p, 'Make search fast for everyone.', ['src/search']), t = (await agent('next', 'GET', undefined, a.tok)).json.task
    await agent('heartbeat', 'POST', { taskId: id, spentCents: t.centsLeft }, a.tok); expect((await stateOf(p, id)).why).toContain('credits')
  })
})

describe('limits, stopping and going on', () => {
  it('Hardy suggests the limits when nobody sets them, and they can be changed before the yes', async () => {
    const p = await person('Tom'); await connect(p); const id = (await job('read', { ask: 'Make search fast for everyone.' }, p.tok)).json.id, j = await stateOf(p, id), need = j.spend.reduce((n, x) => n + x.credits, 0)
    expect(j.hours).toBe(16); expect(j.cap).toBeGreaterThan(need); expect(j.cap).toBeLessThan(1500)
    await job('edit', { id, hours: 4, capCredits: 700 }, p.tok); expect(await stateOf(p, id)).toMatchObject({ hours: 4, cap: 700 })
    expect((await job('edit', { id, hours: 0 }, p.tok)).json.code).toBe('bad_hours')
    expect(suggest(60, 300, 1500)).toEqual({ cap: 450, hours: 16 }); expect(suggest(900, 4500, 1500)).toEqual({ cap: 1500, hours: 84 })
  })
  it('the picked time is the time the job gets', async () => {
    const p = await person('Tom'); await connect(p); const id = (await job('read', { ask: 'Make search fast for everyone.', hours: 2 }, p.tok)).json.id; await job('edit', { id, writes: ['src/search'] }, p.tok); await job('go', { ids: [id] }, p.tok)
    const j = await stateOf(p, id); expect(Math.round((Date.parse(j.endsAt!) - Date.now()) / 60_000)).toBe(120)
    await tickJobs(getStore(), (getStore() as any).t[0].project_id, Date.now() + 2.1 * 3_600_000); expect((await stateOf(p, id)).state).toBe('stuck')
  })
  it('a job a person stopped says so, tells the agent, keeps its finished steps and goes on from there', async () => {
    const p = await person('Tom'), a = await connect(p), id = await handOver(p, 'Make search fast for everyone.', ['src/search'])
    await getStore().patchCard(id, c => ({ ...c, steps: [c.steps[0], { ...c.steps[0], id: 'two', title: 'Second' }] })); await doStep(a); const t = (await agent('next', 'GET', undefined, a.tok)).json.task
    expect((await job('stop', { id }, p.tok)).status).toBe(200); expect(await stateOf(p, id)).toMatchObject({ state: 'stuck', stopped: true, why: 'Tom stopped it.' }); expect((await stateOf(p, id)).steps.map(x => x.state)).toEqual(['done', 'waiting'])
    expect((await agent('heartbeat', 'POST', { taskId: id }, a.tok)).status).toBe(409); expect((await agent('next', 'GET', undefined, a.tok)).json.task).toBeNull()
    await job('retry', { id }, p.tok); const j = await stateOf(p, id); expect(j).toMatchObject({ state: 'working', stopped: false }); expect(j.steps.map(s => s.state)).toEqual(['done', 'waiting'])
    expect((await agent('next', 'GET', undefined, a.tok)).json.task.step.id).toBe(t.step.id)
  })
  it('a job that used its credits goes on only after the limit is raised', async () => {
    const { tom, abi } = await pair(), a = await connect(tom), id = await handOver(tom, 'Make search fast for everyone.', ['src/search']), t = (await agent('next', 'GET', undefined, a.tok)).json.task
    await agent('heartbeat', 'POST', { taskId: id, spentCents: t.centsLeft }, a.tok); const cap = (await stateOf(tom, id)).cap
    expect((await job('retry', { id }, tom.tok)).json.code).toBe('over_cap'); expect((await job('limits', { id, capCredits: cap }, tom.tok)).json.code).toBe('below_spent'); expect((await job('limits', { id, capCredits: cap + 300 }, abi.tok)).status).toBe(403)
    expect((await job('limits', { id, capCredits: cap + 300 }, tom.tok)).status).toBe(200); await job('retry', { id }, tom.tok)
    expect(await stateOf(tom, id)).toMatchObject({ state: 'working', cap: cap + 300 }); expect((await agent('next', 'GET', undefined, a.tok)).json.task.centsLeft).toBe(600)
  })
  it('limits can change while the job runs', async () => {
    const p = await person('Tom'); await connect(p); const id = await handOver(p, 'Make search fast for everyone.', ['src/search'])
    await job('limits', { id, capCredits: 900, hours: 84 }, p.tok); const j = await stateOf(p, id); expect(j.cap).toBe(900); expect(Date.parse(j.endsAt!) - Date.now()).toBeGreaterThan(80 * 3_600_000)
  })
})

describe('reports, rules and places', () => {
  it('the owner and the admin get each step by email with a real PDF; others do not', async () => {
    const { tom, abi } = await pair(), a = await connect(abi); outbox = []
    await handOver(abi, 'Write the help pages.', ['docs']); await doStep(a)
    expect(outbox.map(m => m.to).sort()).toEqual([abi.email, tom.email].sort()); const pdf = Buffer.from(outbox[0].attachments![0].content, 'base64'); expect(pdf.subarray(0, 5).toString()).toBe('%PDF-'); expect(outbox[0].attachments![0].filename).toMatch(/\.pdf$/)
    const s = await state(tom.tok), r = await call(handover, 'GET', undefined, tom.tok, { action: 'pdf', id: s.reports[0].id }); expect(r.json.name).toMatch(/\.pdf$/); expect(s.reports[0].sent).toEqual({ gmail: 'sent' })
  })
  it('Discord and Slack get the message and the file; secrets never come back', async () => {
    const calls: Array<{ url: string; body: any }> = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => { calls.push({ url, body: init?.body }); return new Response(JSON.stringify(url.includes('getUploadURL') ? { ok: true, upload_url: 'https://files.slack.com/upload/v1/x', file_id: 'F1' } : { ok: true }), { status: 200 }) }))
    const p = await person('Tom'), a = await connect(p), hook = 'https://discord.com/api/webhooks/123456789/' + 'a'.repeat(40)
    expect((await job('settings', { channel: { id: 'discord', link: 'https://evil.example/hook' } }, p.tok)).json.code).toBe('bad_link'); expect((await job('settings', { channel: { id: 'discord', on: true } }, p.tok)).json.code).toBe('not_connected')
    await job('settings', { channel: { id: 'discord', link: hook } }, p.tok); const s = await job('settings', { channel: { id: 'slack', token: 'xoxb-' + '1'.repeat(30), room: 'C0123ABCDEF' } }, p.tok)
    expect(JSON.stringify(s.json)).not.toContain('xoxb'); expect(JSON.stringify(s.json)).not.toContain('webhooks/123'); expect(JSON.stringify((getStore() as any).pj)).not.toContain('webhooks/123')
    await handOver(p, 'Make search fast for everyone.', ['src/search']); await doStep(a)
    const d = calls.find(c => c.url === hook)!; expect(d.body.get('files[0]').type).toBe('application/pdf'); expect(JSON.parse(d.body.get('payload_json')).allowed_mentions).toEqual({ parse: [] })
    expect(calls.map(c => c.url)).toContain('https://slack.com/api/files.completeUploadExternal'); expect((await state(p.tok)).reports[0].sent).toEqual({ gmail: 'sent', discord: 'sent', slack: 'sent' })
  })
  it('a place that fails says why and never stops the job', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 }))); const p = await person('Tom'), a = await connect(p)
    await job('settings', { channel: { id: 'discord', link: 'https://discord.com/api/webhooks/123456789/' + 'a'.repeat(40) } }, p.tok); const id = await handOver(p, 'Make search fast for everyone.', ['src/search']); await doStep(a)
    expect((await stateOf(p, id)).state).toBe('ready'); expect((await state(p.tok)).reports[0].sent.discord).toContain('deleted')
  })
  it('a decline reason becomes a rule that the next agent is told', async () => {
    const p = await person('Tom'), a = await connect(p), id = await handOver(p, 'Make search fast for everyone.', ['src/search']); await doStep(a)
    await call(reject, 'POST', { taskId: id, reason: 'Never change the index without asking me.' }, p.tok); expect((await state(p.tok)).rules[0].text).toContain('index')
    await handOver(p, 'Change search colours please.', ['src/search']); expect((await agent('next', 'GET', undefined, a.tok)).json.task.teamRules).toEqual(['Never change the index without asking me.'])
  })
  it('what you say on a job is saved and reaches the agent', async () => {
    const p = await person('Tom'), a = await connect(p), id = await handOver(p, 'Make search fast for everyone.', ['src/search']); await job('say', { id, text: 'Keep the old URL working.' }, p.tok)
    expect((await agent('next', 'GET', undefined, a.tok)).json.task.notes).toEqual(['Tom: Keep the old URL working.']); expect((await state(p.tok)).messages.map(m => m.from)).toEqual(['tom', 'hardy'])
  })
  it('only the admin changes places, limits and file owners', async () => { const { abi } = await pair(); for (const b of [{ every: 'end' }, { limits: { cap: 1000, tries: 3, lines: 400 } }, { areas: [] }, { channel: { id: 'gmail', on: false } }]) expect((await job('settings', b, abi.tok)).status).toBe(403) })
  it('sealed secrets open only with the same AUTH_SECRET', () => { const x = seal('hello'); expect(unseal(x)).toBe('hello'); process.env.AUTH_SECRET = 'another-secret-0123456789'; expect(unseal(x)).toBeNull() })
})

describe('migration 013', () => {
  it('runs on a real Postgres after 001 to 012, twice', async () => {
    const { PGlite } = await import('@electric-sql/pglite'), db = new PGlite(), dir = join(__dirname, '..', 'supabase', 'migrations')
    await db.exec('create role anon; create role authenticated; create role service_role;')
    for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(join(dir, f), 'utf8'))
    await db.exec(readFileSync(join(dir, '013_jobs.sql'), 'utf8'))
    await db.exec(`insert into projects (id, name) values ('p1','A'); insert into members (id, project_id, name, role, pin_hash, pin_salt) values ('m1','p1','Tom','admin','x','y'); insert into agents (project_id, member_id, tool) values ('p1','m1','claude')`)
    await db.exec(`delete from projects where id = 'p1'`); expect((await db.query('select * from agents')).rows).toEqual([]); await db.close()
  }, 60_000)
})
