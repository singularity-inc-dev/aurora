import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import team from '../api/team'
import handover from '../api/handover'
import approve from '../api/approve'
import tick from '../api/tick'
import agentApi from '../api/agent/[action]'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { setMailTransportForTests, type Mail } from '../api/_lib/mailer'
import { tickJobs } from '../api/_lib/jobs'
import { choose } from '../api/_lib/models'
import { BRANCH, nextTime, noSecrets } from '../api/_lib/space'
import type { AppState } from '../api/_lib/state'

async function call(h: unknown, method: string, body?: unknown, tok?: string, query: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers: tok ? { authorization: 'Bearer ' + tok, 'x-forwarded-for': tok.slice(-20) } : {} }, res)
  return { status, json }
}
const acc = (action: string, body: unknown, tok?: string) => call(team, 'POST', body, tok, { action })
const job = (action: string, body: unknown, tok: string) => call(handover, 'POST', body, tok, { action })
const state = async (tok: string) => (await call(handover, 'GET', undefined, tok, { action: 'state' })).json.state as AppState
const agent = (action: string, method: string, body: unknown, tok: string) => call(agentApi, method, body, tok, { action })
const tool = async (name: string, args: unknown, tok: string) => (await agent('tool', 'POST', { tool: name, args }, tok)).json
let outbox: Mail[] = []
const code = (to: string) => /code is (\d{6})/.exec([...outbox].reverse().find(m => m.to === to && m.text.includes('code is'))!.text)![1]
async function person(name: string) {
  const email = `${name.toLowerCase()}@example.test`, r = (await acc('signup', { name, email, pin: 'pin-' + name })).json
  await acc('email-verify', { challengeId: r.verify.challengeId, code: code(email) }, r.token)
  return { name, email, tok: r.token as string }
}
type P = Awaited<ReturnType<typeof person>>
const connect = async (p: P, t = 'claude', project?: string) => { const r = (await agent('token', 'POST', { tool: t, project }, p.tok)).json; return { id: r.agentId as string, tok: r.token as string } }
async function pair() {
  const tom = await person('Tom'); tom.tok = (await acc('team-make', { name: 'Harbour' }, tom.tok)).json.token
  await acc('invite-create', { name: 'Abi', email: 'abi@example.test' }, tom.tok)
  const link = [...outbox].reverse().find(m => m.text.includes('/join/'))!.text.split('/join/')[1].split(/\s/)[0], abi = await person('Abi')
  abi.tok = (await acc('join-more', { token: link }, abi.tok)).json.token
  return { tom, abi }
}
async function handOver(p: P, ask: string, writes: string[], more: Record<string, unknown> = {}) {
  const id = (await job('read', { ask, ...more }, p.tok)).json.id as string; await job('edit', { id, writes }, p.tok)
  const r = await job('go', { ids: [id] }, p.tok); expect(r.json.message ?? '').toBe(''); return id
}
const jobIn = async (p: P, id: string) => (await state(p.tok)).jobs.find(j => j.id === id)!
const next = async (a: { tok: string }) => (await agent('next', 'GET', undefined, a.tok)).json.task
const finish = (a: { tok: string }, t: any, over: Record<string, unknown> = {}) => agent('step', 'POST', { taskId: t.taskId, stepId: t.step.id, headSha: 'a'.repeat(40), tests: 'passed', files: [{ path: `${t.scope[0]}/x.ts`, added: 5, removed: 1 }], summary: 'Did it.', ...over }, a.tok)

beforeEach(() => { for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'GEMINI_KEY_1', 'APP_URL']) delete process.env[k]; process.env.AUTH_SECRET = 'test-secret-0123456789abcdef'; resetStoreForTests(); outbox = []; setMailTransportForTests(async m => { outbox.push(m) }) })
afterEach(() => setMailTransportForTests(null))

describe('several projects in one team', () => {
  it('starts with one project, adds more, renames, and only an admin may', async () => {
    const { tom, abi } = await pair()
    expect((await state(tom.tok)).projects.map(p => p.id)).toEqual(['first'])
    expect((await job('project', { name: 'Shop' }, abi.tok)).status).toBe(403)
    const id = (await job('project', { name: 'Shop', url: 'acme/shop', base: 'develop' }, tom.tok)).json.id
    expect((await job('project', { name: 'shop' }, tom.tok)).json.code).toBe('name_taken')
    await job('project', { id: 'first', name: 'Website' }, tom.tok)
    expect((await state(abi.tok)).projects).toMatchObject([{ id: 'first', name: 'Website' }, { id, name: 'Shop', repo: 'acme/shop', base: 'develop' }])
    expect((await acc('repo', { url: 'acme/shop2', project: id }, tom.tok)).status).toBe(200)
    const s = await state(tom.tok); expect(s.projects[1].repo).toBe('acme/shop2'); expect(s.repo).toBeNull()
  })
  it('a project of another team does not exist here', async () => {
    const tom = await person('Tom'), eve = await person('Eve'), id = (await job('project', { name: 'Secret' }, tom.tok)).json.id
    expect((await job('read', { ask: 'Change the secret project', project: id }, eve.tok)).status).toBe(404)
    expect((await job('project', { id, name: 'Mine now' }, eve.tok)).status).toBe(404); expect((await job('project-drop', { id }, eve.tok)).status).toBe(404)
    expect((await job('note', { project: id, title: 'Hello', body: 'x' }, eve.tok)).status).toBe(404); expect((await job('chat', { project: id, text: 'hi' }, eve.tok)).status).toBe(404)
  })
  it('the same files in two projects are no clash, and an agent only takes work of its own project', async () => {
    const tom = await person('Tom'), a1 = await connect(tom), id = (await job('project', { name: 'Shop' }, tom.tok)).json.id, a2 = await connect(tom, 'claude', id)
    const one = await handOver(tom, 'Change the button on the website', ['src/ui']), two = await handOver(tom, 'Change the button in the shop', ['src/ui'], { project: id })
    expect((await jobIn(tom, one)).state).toBe('working'); expect((await jobIn(tom, two)).state).toBe('working')
    expect((await next(a1)).taskId).toBe(one); expect((await next(a2)).taskId).toBe(two)
    const third = (await job('read', { ask: 'One more thing in the shop', project: id }, tom.tok)).json.id, step = (await jobIn(tom, third)).steps[0]
    expect(step.agent).toBe(a2.id); expect((await job('edit', { id: third, stepAgent: { step: step.id, agent: a1.id } }, tom.tok)).json.code).toBe('other_project')
    expect((await job('project-drop', { id }, tom.tok)).json.code).toBe('has_jobs')
  })
  it('jobs that start from different branches do not wait for each other', async () => {
    const tom = await person('Tom'), a = await connect(tom)
    const x = await handOver(tom, 'Fix the header on main', ['src/ui'], { base: 'main' }), y = await handOver(tom, 'Fix the header on release', ['src/ui'], { base: 'release/2' }), z = await handOver(tom, 'Fix the header again on main', ['src/ui'], { base: 'main' })
    expect((await jobIn(tom, x)).state).toBe('working'); expect((await jobIn(tom, y)).state).toBe('working'); expect((await jobIn(tom, z)).state).toBe('queued')
    expect((await next(a)).base).toBe('main')
    for (const bad of ['--upload-pack=x', 'a b', '../x', 'x;rm', 'x..y', '.git', 'a.lock']) expect(BRANCH.test(bad), bad).toBe(false)
    expect((await job('read', { ask: 'Something with a bad branch', base: '--force' }, tom.tok)).json.code).toBe('bad_branch')
  })
  it('approve still works for a job in a further project without GitHub', async () => {
    const tom = await person('Tom'), id = (await job('project', { name: 'Shop', url: 'acme/shop' }, tom.tok)).json.id, a = await connect(tom, 'claude', id), t = await handOver(tom, 'Change the button in the shop', ['src/ui'], { project: id })
    await finish(a, await next(a)); const j = await jobIn(tom, t); expect(j.state).toBe('ready')
    const r = await call(approve, 'POST', { taskId: t, headSha: j.headSha }, tom.tok); expect(r.status).toBe(200); expect(r.json.ledgerOnly).toBe(true)
  })
})

describe('models', () => {
  it('Auto goes by the size of the step and moves up after a try was sent back', () => {
    expect(choose({ minutes: 20, tries: 0 }, 'claude')).toMatchObject({ model: 'sonnet', effort: 'low' }); expect(choose({ minutes: 20, tries: 1 }, 'claude')).toMatchObject({ model: 'opus', effort: 'medium' })
    expect(choose({ minutes: 100, tries: 0 }, 'claude')).toMatchObject({ model: 'opus', effort: 'high' }); expect(choose({ minutes: 100, tries: 2 }, 'codex')).toMatchObject({ model: null, effort: 'xhigh' })
    expect(choose({ minutes: 100, tries: 0 }, 'claude', 'haiku', 'low')).toMatchObject({ model: 'haiku', effort: 'low' }); expect(choose({ minutes: 30, tries: 0 }, 'codex', 'haiku').model).toBeNull()
  })
  it('a picked model only goes to an agent that has it, and reaches the helper', async () => {
    const tom = await person('Tom'), cc = await connect(tom), id = (await job('read', { ask: 'Make the list faster please', model: 'gpt-6.2-sol' }, tom.tok)).json.id
    expect((await jobIn(tom, id)).steps[0].agent).toBeNull()
    await job('edit', { id, model: 'fable', effort: 'high', writes: ['src/list'] }, tom.tok); expect((await jobIn(tom, id)).steps[0]).toMatchObject({ agent: cc.id, model: 'fable', effort: 'high' })
    await job('go', { ids: [id] }, tom.tok); expect(await next(cc)).toMatchObject({ model: 'fable', effort: 'high' })
    expect((await job('read', { ask: 'Make the list faster please', model: 'rm -rf' }, tom.tok)).json.code).toBe('bad_model')
  })
})

describe('the shared workspace', () => {
  it('notes reach the next agent, and what an agent learned becomes a note without its secrets', async () => {
    const { tom, abi } = await pair(), a = await connect(tom); await job('note', { title: 'Tests', body: 'Run pnpm test.' }, abi.tok)
    await handOver(tom, 'Change the button on the website', ['src/ui']); const t = await next(a); expect(t.shared).toEqual([{ title: 'Tests', body: 'Run pnpm test.' }])
    await finish(a, t, { learned: '- The theme lives in src/theme.css\nAPI_KEY=sk-abcdef1234567890' })
    const n = (await state(abi.tok)).notes.find(x => x.title === 'Learned by the agents')!; expect(n.body).toBe('- The theme lives in src/theme.css')
  })
  it('two people editing the same note: the second one is told, nothing is lost', async () => {
    const { tom, abi } = await pair(), id = (await job('note', { title: 'Plan', body: 'one' }, tom.tok)).json.id, rev = (await state(abi.tok)).notes[0].rev
    expect((await job('note', { id, rev, title: 'Plan', body: 'two' }, abi.tok)).status).toBe(200); expect((await job('note', { id, rev, title: 'Plan', body: 'three' }, tom.tok)).json.code).toBe('note_moved')
    expect((await state(tom.tok)).notes[0].body).toBe('two')
  })
  it('people see each other, and the lines an agent writes only when its owner shows them', async () => {
    const { tom, abi } = await pair(), a = await connect(tom); await handOver(tom, 'Change the button on the website', ['src/ui']); const t = await next(a), live = { doing: 'building', files: [{ path: 'src/ui/a.ts', added: 3, removed: 0 }], code: { path: 'src/ui/a.ts', from: 1, lines: ['const a = 1', 'const token = "abc123456"'] } }
    expect((await agent('heartbeat', 'POST', { taskId: t.taskId, live }, a.tok)).json.live).toBe(false)
    expect((await job('here', { project: 'first', page: 'space', x: 0.5, y: 2 }, abi.tok)).json.live[0]).toMatchObject({ job: t.taskId, files: live.files, code: null })
    expect((await job('agent', { id: a.id, live: true }, abi.tok)).status).toBe(403); await job('agent', { id: a.id, live: true }, tom.tok)
    expect((await agent('heartbeat', 'POST', { taskId: t.taskId, live }, a.tok)).json.live).toBe(true)
    const seen = (await job('here', { page: 'space' }, tom.tok)).json; expect(seen.here).toEqual([{ who: 'abi', project: 'first', page: 'space', x: 0.5, y: 1 }]); expect(seen.live[0].code.lines).toEqual(['const a = 1'])
    await finish(a, t); expect((await state(tom.tok)).live).toEqual([])
    const eve = await person('Eve'); expect((await job('here', { project: 'first' }, eve.tok)).json).toMatchObject({ here: [], live: [] })
  })
  it('the chat is for people; Hardy answers when he is called', async () => {
    const { tom, abi } = await pair(); await job('chat', { text: 'Morning' }, tom.tok); expect((await state(abi.tok)).chat.map(c => c.from)).toEqual(['tom'])
    await job('chat', { text: '@hardy what is running?' }, abi.tok); expect((await state(tom.tok)).chat.map(c => c.from)).toEqual(['tom', 'abi', 'hardy'])
  })
  it('secret-looking lines are dropped', () => expect(noSecrets('ok\npassword: hunter2\nAKIA\nconst x = "ghp_abcdefghijklmnop"')).toBe('ok\nAKIA'))
})

describe('passing a job to a teammate', () => {
  it('moves only after a yes, and never onto an agent the new person may not use', async () => {
    const { tom, abi } = await pair(), a = await connect(tom), id = await handOver(tom, 'Change the button on the website', ['src/ui']); await next(a)
    expect((await job('pass', { id, to: 'abi' }, abi.tok)).status).toBe(403); await job('pass', { id, to: 'abi' }, tom.tok)
    expect((await jobIn(abi, id)).owner).toBe('tom'); expect((await job('pass-answer', { id, yes: true }, abi.tok)).json.code).toBe('no_agent')
    const b = await connect(abi, 'codex'); expect((await job('pass-answer', { id, yes: true }, tom.tok)).status).toBe(404); expect((await job('pass-answer', { id, yes: true }, abi.tok)).status).toBe(200)
    expect(await jobIn(tom, id)).toMatchObject({ owner: 'abi', pass: null }); expect(await next(a)).toBeNull(); expect((await next(b)).taskId).toBe(id)
    expect((await jobIn(abi, id)).steps[0].tries).toBe(1) // changing hands in the middle of a step is not a failed try
    expect((await job('stop', { id }, tom.tok)).status).toBe(403)
  })
})

describe('repeating jobs', () => {
  it('knows the next time, also when the clocks change', () => {
    expect(nextTime([0, 1, 2, 3, 4, 5, 6], '22:00', 'Asia/Kolkata', Date.parse('2026-12-24T10:00:00Z'))).toBe('2026-12-24T16:30:00.000Z')
    expect(nextTime([1], '09:00', 'Europe/London', Date.parse('2027-03-27T10:00:00Z'))).toBe('2027-03-29T08:00:00.000Z')
  })
  it('hands the agreed card over again once, and waits while the last one is undecided', async () => {
    const tom = await person('Tom'), a = await connect(tom), id = await handOver(tom, 'Check every link in the docs', ['docs']); expect((await job('repeat', { id, days: [0, 1, 2, 3, 4, 5, 6], time: '25:00', tz: 'UTC' }, tom.tok)).json.code).toBe('bad_time')
    expect((await job('repeat', { id, days: [0, 1, 2, 3, 4, 5, 6], time: '03:00', tz: 'UTC' }, tom.tok)).status).toBe(200); await finish(a, await next(a))
    const s = getStore(), space = (await s.task(id))!.project_id!, at = Date.parse((await state(tom.tok)).repeats[0].next) + 1000
    await tickJobs(s, space, at); await tickJobs(s, space, at); const jobs = (await state(tom.tok)).jobs; expect(jobs).toHaveLength(2)
    const again = jobs.find(j => j.id !== id)!; expect(again.repeat).toBeTruthy(); expect(again.branch).not.toBe(jobs.find(j => j.id === id)!.branch)
    await tickJobs(s, space, at + 86_400_000); expect((await state(tom.tok)).jobs).toHaveLength(2); expect((await state(tom.tok)).repeats[0].skipped).toContain('still waiting')
    const eve = await person('Eve'), r = (await state(tom.tok)).repeats[0].id; expect((await job('repeat', { repeat: r, remove: true }, eve.tok)).status).toBe(404); await job('repeat', { repeat: r, remove: true }, tom.tok); expect((await state(tom.tok)).repeats).toEqual([])
  })
})

describe('tools for any agent (MCP)', () => {
  it('tells an agent whose files are taken, and can only write a draft', async () => {
    const { tom, abi } = await pair(), a = await connect(tom), b = await connect(abi, 'codex'); await handOver(tom, 'Change the sign in page', ['src/auth'])
    expect((await tool('check_files', { paths: ['src/auth/form.ts'] }, b.tok)).text).toContain('by tom'); expect((await tool('check_files', { paths: ['src'] }, b.tok)).text).toContain('by tom'); expect((await tool('check_files', { paths: ['docs'] }, b.tok)).text).toContain('Free')
    expect((await tool('draft_job', { what: 'Write the help page for sign in' }, b.tok)).text).toContain('Nothing has started'); expect((await state(abi.tok)).jobs.filter(j => j.state === 'draft')).toHaveLength(1)
    for (const t of ['go', 'approve', 'merge', 'stop']) expect((await tool(t, {}, a.tok)).code).toBe('no_tool')
    await tool('tell_team', { text: 'Done with the form' }, b.tok); expect((await state(tom.tok)).chat[0].from).toBe('agent:' + b.id)
  })
})

describe('one more team', () => {
  it('needs a checked address, and switching goes both ways', async () => {
    const tom = await person('Tom'), r = await acc('team-new', { name: 'Second' }, tom.tok); expect(r.status).toBe(201)
    const s = await state(r.json.token); expect(s.team).toBe('Second'); expect(s.credits.left).toBe(50); expect(s.spaces.map(x => x.name)).toEqual(['Just you'])
    expect((await acc('switch', { space: s.spaces[0].id }, r.json.token)).status).toBe(200)
    const un = (await acc('signup', { name: 'Una', email: 'una@example.test', pin: 'pin-una' })).json; expect((await acc('team-new', { name: 'Third' }, un.token)).json.code).toBe('email_not_verified')
  })
})

describe('migration 014', () => {
  it('runs twice on a real Postgres, and a team takes its rows with it', async () => {
    const { PGlite } = await import('@electric-sql/pglite'), db = new PGlite(), dir = join(__dirname, '..', 'supabase', 'migrations')
    await db.exec('create role anon; create role authenticated; create role service_role;')
    for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(join(dir, f), 'utf8'))
    await db.exec(readFileSync(join(dir, '014_projects_and_workspace.sql'), 'utf8'))
    await db.exec(`insert into projects (id, name) values ('p1','A'); insert into space_rows (id, project_id, kind) values ('x','p1','note')`)
    await db.exec(`delete from projects where id = 'p1'`); expect((await db.query('select * from space_rows')).rows).toEqual([]); await db.close()
  }, 60_000)
})

describe('sign-in that lasts, and leaving', () => {
  it('stays for 14 days only when asked, and a new PIN ends every older session', async () => {
    const tom = await person('Tom'), exp = (t: string) => (JSON.parse(Buffer.from(t.split('.')[0], 'base64url').toString()).exp - Date.now()) / 3_600_000
    const short = (await acc('signin', { email: tom.email, pin: 'pin-Tom' })).json.token, long = (await acc('signin', { email: tom.email, pin: 'pin-Tom', stay: true })).json.token
    expect(exp(short)).toBeLessThan(9); expect(exp(long)).toBeGreaterThan(300); expect((await call(handover, 'GET', undefined, long, { action: 'state' })).status).toBe(200)
    const a = await connect(tom), ch = (await acc('pin-forgot', { email: tom.email })).json.challengeId; await acc('pin-reset', { challengeId: ch, code: code(tom.email), pin: 'brand-new-pin' })
    expect((await call(handover, 'GET', undefined, long, { action: 'state' })).status).toBe(401); expect((await agent('next', 'GET', undefined, a.tok)).status).toBe(200)
  })
  it('gives a person their own data and nobody else\'s', async () => {
    const { tom, abi } = await pair(); await job('chat', { text: 'from tom' }, tom.tok); await job('chat', { text: 'from abi' }, abi.tok); await job('read', { ask: 'A secret plan of Tom' }, tom.tok)
    const mine = JSON.stringify((await call(handover, 'GET', undefined, abi.tok, { action: 'mine' })).json.data); expect(mine).toContain('from abi'); expect(mine).not.toContain('from tom'); expect(mine).not.toContain('secret plan'); expect(mine).not.toContain('pin_')
  })
  it('deletes the account everywhere with the PIN, but never leaves a team without an admin', async () => {
    const { tom, abi } = await pair(); expect((await acc('account-delete', { pin: 'pin-Tom' }, tom.tok)).json.code).toBe('last_admin'); expect((await acc('account-delete', { pin: 'wrong-pin' }, abi.tok)).status).toBe(400)
    expect((await acc('account-delete', { pin: 'pin-Abi' }, abi.tok)).status).toBe(200); expect((await call(handover, 'GET', undefined, abi.tok, { action: 'state' })).status).toBe(401)
    expect((await acc('signin', { email: abi.email, pin: 'pin-Abi' })).status).toBe(401); expect((await state(tom.tok)).people.map(p => p.name)).toEqual(['Tom'])
    await job('read', { ask: 'Something to forget about' }, tom.tok); expect((await acc('account-delete', { pin: 'pin-Tom' }, tom.tok)).status).toBe(200); const s = getStore() as any; expect([s.t.length, s.mb.length]).toEqual([0, 0])
    expect((await acc('signup', { name: 'Tom', email: tom.email, pin: 'pin-Tom' })).status).toBe(201)
  })
})

describe('the night watch', () => {
  const watch = (auth?: string) => call(tick, 'POST', {}, auth ? auth : undefined)
  it('needs its own secret, and tells the person once that their computer went quiet', async () => {
    delete process.env.CRON_SECRET; expect((await watch('')).status).toBe(401); process.env.CRON_SECRET = 'a-long-night-watch-secret'; expect((await watch('wrong-secret-wrong-secret')).status).toBe(401)
    const tom = await person('Tom'), a = await connect(tom); await handOver(tom, 'Change the button on the website', ['src/ui']); await next(a)
    expect((await watch('a-long-night-watch-secret')).json).toMatchObject({ watched: 1, failed: 0 }); const before = outbox.length, s = getStore(), space = (await s.runs())[0].project_id!, later = Date.now() + 40 * 60_000
    await tickJobs(s, space, later); await tickJobs(s, space, later + 60_000); const sent = outbox.slice(before).filter(m => m.subject.includes('waiting for your computer')); expect(sent).toHaveLength(1); expect(sent[0].text).toContain('40 minutes')
    expect((await next(a)).step.title).toBeTruthy(); delete process.env.CRON_SECRET
  })
})

describe('Hardy in the chat', () => {
  it('knows the jobs of the whole team, also without a model, but not a teammate\'s drafts', async () => {
    const { tom, abi } = await pair(); await connect(tom); await handOver(tom, 'Change the button on the website', ['src/ui']); await job('read', { ask: 'My private draft idea' }, tom.tok)
    await job('chat', { text: 'Hardy, what is running?' }, abi.tok); const said = (await state(abi.tok)).chat.at(-1)!.text; expect(said).toContain('1 job is running'); expect(said).toContain('(Tom'); expect(said).not.toContain('draft')
  })
})
