import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import team from '../api/team'
import handover from '../api/handover'
import approve from '../api/approve'
import agentApi from '../api/agent/[action]'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { setMailTransportForTests, type Mail } from '../api/_lib/mailer'
import chat from '../api/chat'
import { NAME, cap1 } from '../api/_lib/accounts'
import { siteUrl } from '../api/_lib/reports'
import { brightness } from '../src/next/motion'
import { turned } from '../src/next/notice'
import { nameOf } from '../src/next/screens/Account'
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

describe('names', () => {
  it('takes a name as people write it, in any alphabet', () => { for (const n of ['Mary Ann', 'José', "Seán O'Brien", 'Jean-Luc', 'தாரா', 'Heman P', 'Tom']) expect(NAME.test(n), n).toBe(true) })
  it('refuses what is not a name', () => { for (const n of ['A', '', ' Tom', '7up', 'a/b', '<b>x</b>', 'x'.repeat(25), 'a  b   c', 'tom\nben', 'a@b.co']) expect(NAME.test(n), n).toBe(false) })
  it('writes both parts with a capital', () => expect(cap1('mary ann')).toBe('Mary Ann'))
  it('makes a first name from an address', () => { expect(nameOf('anna.maria@x.co')).toBe('Anna Maria'); expect(nameOf('77@x.co')).toBe('Teammate'); for (const m of ['jo_7-b@x.co', 'averyverylongaddressindeed.more@x.co']) expect(NAME.test(nameOf(m)), m).toBe(true) })
  it('someone with two names can sign up', async () => {
    expect((await acc('signup', { name: 'Mary Ann', email: 'm@example.test', pin: 'long-enough' })).status).toBe(201)
  })
})

describe('the first job without GitHub', () => {
  const through = async () => {
    const r = (await acc('signup', { name: 'Mary Ann', email: 'mary@example.test', pin: 'long-enough' })).json; await acc('email-verify', { challengeId: r.verify.challengeId, code: code('mary@example.test') }, r.token)
    const p: P = { name: 'Mary Ann', email: 'mary@example.test', pin: 'long-enough', tok: r.token }, a = await connect(p); process.env.APP_URL = 'https://aurora.example'
    const id = await handOver(p, 'Add a search box to the invoices page', ['src/invoices']); for (let i = 0; i < 6 && (await stateOf(p, id)).state !== 'ready'; i++) await doStep(a)
    return { p, id }
  }
  it('says honestly that nothing was merged', async () => {
    const { p, id } = await through(), j = await stateOf(p, id); expect(j.state).toBe('ready'); expect(j.branch).toMatch(/^aurora\//)
    const r = await call(approve, 'POST', { taskId: id, headSha: j.headSha }, p.tok); expect(r.json.ledgerOnly).toBe(true)
    const l = (await state(p.tok)).ledger.map(x => x.what).join('\n'); expect(l).toContain('Approved, not merged on GitHub:'); expect(l).not.toContain('Approved and merged'); expect((await state(p.tok)).ledger.some(x => x.who === 'Mary Ann')).toBe(true)
  })
  it('sends a link to the result with the good news', async () => { const { id } = await through(), m = [...outbox].reverse().find(x => x.text.includes('is ready for you'))!; expect(m.text).toContain(`https://aurora.example/#result-${id}`) })
  it('answers a first question with something to do', async () => { const p = await person('Tom'); for (const q of ['What can you do for me?', 'hi', 'help', 'How do I start?']) { const r = await call(chat, 'POST', { message: q }, p.tok); expect(r.json.reply, q).toContain('Three things to try') } expect((await call(chat, 'POST', { message: 'what is running?' }, p.tok)).json.reply).not.toContain('Three things') })
})

describe('small parts', () => {
  it('knows its own address on Vercel, and stays silent when it does not', () => { expect(siteUrl({ APP_URL: 'https://a.example/' })).toBe('https://a.example'); expect(siteUrl({ VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'p.vercel.app', VERCEL_URL: 'x.vercel.app' })).toBe('https://p.vercel.app'); expect(siteUrl({ VERCEL_ENV: 'preview', VERCEL_BRANCH_URL: 'b.vercel.app' })).toBe('https://b.vercel.app'); expect(siteUrl({})).toBeNull() })
  it('the work sign: dots flow in, climb, and end in a check', () => {
    const at = (s: Parameters<typeof brightness>[0], t: number) => Array.from({ length: 169 }, (_, i) => brightness(s, i % 13, Math.floor(i / 13), t)); for (const s of ['in', 'work', 'done', 'stuck', 'rest'] as const) for (const v of at(s, 1.3)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1) }
    expect(at('in', 0)).not.toEqual(at('in', 0.3)); expect(at('work', 0)).not.toEqual(at('work', 0.3)); expect(at('done', 0)).toEqual(at('done', 9)); expect(at('rest', 0)).toEqual(at('rest', 9))
  })
  it('speaks up only for my own job that just became ready or stuck', () => { const j = (id: string, state: 'ready' | 'working' | 'stuck', owner = 'tom') => ({ id, state, owner, title: id }), was = new Map([['a', 'working'], ['b', 'ready'], ['c', 'working'], ['d', 'working']]); expect(turned(was, [j('a', 'ready'), j('b', 'ready'), j('c', 'ready', 'abi'), j('d', 'stuck'), j('new', 'ready')], 'tom').map(x => x.id)).toEqual(['a', 'd']) })
})
