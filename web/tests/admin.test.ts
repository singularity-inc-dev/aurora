import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import team from '../api/team'
import handover from '../api/handover'
import agentApi from '../api/agent/[action]'
import health from '../api/health'
import { deviceOf } from '../api/_lib/admin'
import { firstModel, generate, setServerKeys } from '../api/_lib/gemini'
import { loadApp } from '../api/_lib/app'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { setMailTransportForTests, type Mail } from '../api/_lib/mailer'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
async function call(h: unknown, method: string, body?: unknown, tok?: string, query: Record<string, string> = {}, ip = Math.random().toString(36)) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers: { 'user-agent': UA, 'x-forwarded-for': ip, ...(tok ? { authorization: 'Bearer ' + tok } : {}) } }, res); return { status, json }
}
const acc = (action: string, body: unknown, tok?: string) => call(team, 'POST', body, tok, { action }), look = (tok?: string) => call(team, 'GET', undefined, tok, { action: 'admin-all' })
const state = async (tok: string) => (await call(handover, 'GET', undefined, tok, { action: 'state' })).json.state
let outbox: Mail[] = []
const code = (to: string) => /code is (\d{6})/.exec([...outbox].reverse().find(m => m.to === to && m.text.includes('code is'))!.text)![1]
async function person(name: string, check = true) { const email = `${name.toLowerCase()}@example.test`, r = (await acc('signup', { name, email, pin: 'pin-' + name })).json; if (check) await acc('email-verify', { challengeId: r.verify.challengeId, code: code(email) }, r.token); return { email, tok: r.token as string } }
const KEY = 'sk_' + 'k'.repeat(30)
let asked: Array<{ url: string; auth?: string }> = [], ok = true
const ENV = ['ADMIN_EMAILS', 'SARVAM_API_KEY', 'GEMINI_KEY_1', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY']
beforeEach(() => {
  for (const k of ENV) delete process.env[k]
  process.env.AUTH_SECRET = 'test-secret-0123456789abcdef'; process.env.ADMIN_EMAILS = 'Boss@example.test, second@example.test'; resetStoreForTests(); setServerKeys({ sarvam: null, gemini: null }); outbox = []; asked = []; ok = true
  setMailTransportForTests(async m => { outbox.push(m) }); vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => { asked.push({ url, auth: init.headers.authorization }); return new Response(ok ? JSON.stringify({ choices: [{ message: { content: 'ready' } }] }) : '{}', { status: ok ? 200 : 403 }) }))
})
afterEach(() => { for (const k of ENV) delete process.env[k]; setServerKeys({ sarvam: null, gemini: null }); setMailTransportForTests(null); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('who gets in', () => {
  it('only a checked address that is named on the server; everybody else is told there is no such page', async () => {
    const boss = await person('Boss'), tom = await person('Tom')
    expect((await look(boss.tok)).status).toBe(200); expect((await state(boss.tok)).staff).toBe(true)
    expect((await look(tom.tok)).status).toBe(404); expect((await state(tom.tok)).staff).toBe(false); expect((await look()).status).toBe(401)
    for (const a of ['key', 'person', 'credits', 'refund', 'door', 'notice']) expect((await acc('admin-' + a, { maker: 'sarvam', key: KEY, pin: 'pin-Tom' }, tom.tok)).status).toBe(404)
  })
  it('typing the address without checking it gives nothing', async () => { const fake = await person('Boss', false); expect((await look(fake.tok)).status).toBe(404); expect((await state(fake.tok)).staff).toBe(false) })
  it("an agent's key of the admin does not open it", async () => { const boss = await person('Boss'), t = (await call(agentApi, 'POST', { tool: 'claude' }, boss.tok, { action: 'token' })).json.token; expect((await look(t)).status).toBe(401) })
  it('with no names on the server there is no admin at all', async () => { const boss = await person('Boss'); delete process.env.ADMIN_EMAILS; expect((await look(boss.tok)).status).toBe(404) })
})
describe('what it shows', () => {
  it('who signed in, with mail and device, also the wrong tries, and never a password, a key or job text', async () => {
    const boss = await person('Boss'), tom = await person('Tom'); await acc('signin', { email: tom.email, pin: 'pin-Tom' }); await acc('signin', { email: tom.email, pin: 'nope-nope' })
    await call(handover, 'POST', { ask: 'A very secret plan about the harbour' }, tom.tok, { action: 'read' })
    const r = await look(boss.tok), v = r.json.admin; expect(v.signIns.slice(0, 2).map((s: any) => [s.email, s.ok, s.how, s.device])).toEqual([[tom.email, false, 'password', 'Chrome on Windows'], [tom.email, true, 'password', 'Chrome on Windows']])
    expect(v.numbers).toMatchObject({ people: 2, signedInToday: 2, failedToday: 1 }); expect(v.people.find((p: any) => p.email === tom.email)).toMatchObject({ checked: true, paused: false, last: { device: 'Chrome on Windows' } })
    const all = JSON.stringify(r.json); for (const x of ['pin_hash', 'pin_salt', 'pin-Tom', 'nope-nope', 'secret plan', 'harbour']) expect(all).not.toContain(x)
  })
  it('names the browser in plain words', () => { const d = (u: string) => deviceOf({ headers: { 'user-agent': u }, query: {} }); expect(d('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile Safari/604.1')).toBe('Safari on iPhone'); expect(d(UA + ' Edg/131.0')).toBe('Edge on Windows'); expect(d('')).toBeNull() })
})
describe('the key', () => {
  it('needs the password, is tried first, is stored sealed, and Hardy uses it at once', async () => {
    const boss = await person('Boss'); expect((await acc('admin-key', { maker: 'sarvam', key: KEY, pin: 'wrong-one' }, boss.tok)).json.code).toBe('bad_pin_confirm'); expect(asked).toHaveLength(0)
    const r = await acc('admin-key', { maker: 'sarvam', key: KEY, pin: 'pin-Boss' }, boss.tok); expect(r.status).toBe(200); expect(asked[0]).toEqual({ url: 'https://api.sarvam.ai/v1/chat/completions', auth: 'Bearer ' + KEY })
    expect(r.json.admin.keys.sarvam).toMatchObject({ last4: 'kkkk', model: 'sarvam-105b', by: boss.email }); expect(JSON.stringify(r.json)).not.toContain(KEY)
    const kept = JSON.stringify(await getStore().appSettings()); expect(kept).not.toContain(KEY); expect(JSON.stringify((await look(boss.tok)).json.admin.log)).not.toContain('kkkk')
    setServerKeys({ sarvam: null, gemini: null }); await loadApp(getStore(), true); expect(firstModel()).toBe('sarvam-105b'); expect(await generate([{ role: 'user', text: 'Hi' }])).toBe('ready'); expect((await state(boss.tok)).on.model).toBe(true)
    expect((await call(health, 'GET')).json).toMatchObject({ sarvam: true, hardyModel: 'sarvam-105b' })
    await acc('admin-key', { maker: 'sarvam', remove: true, pin: 'pin-Boss' }, boss.tok); expect(firstModel()).toBeNull()
  })
  it('a key Sarvam refuses is not saved', async () => { const boss = await person('Boss'); ok = false; const r = await acc('admin-key', { maker: 'sarvam', key: KEY, pin: 'pin-Boss' }, boss.tok); expect(r.json.code).toBe('key_failed'); expect(r.json.message).not.toContain(KEY); expect(await getStore().appSettings()).toEqual([]) })
  it('five wrong passwords lock the admin too', async () => { const boss = await person('Boss'); for (let i = 0; i < 5; i++) await acc('admin-key', { maker: 'sarvam', key: KEY, pin: 'bad-' + i }, boss.tok); expect((await acc('admin-key', { maker: 'sarvam', key: KEY, pin: 'pin-Boss' }, boss.tok)).json.code).toBe('locked') })
})
describe('what it can do', () => {
  it('pausing signs the person and their agent out at once, and letting them in again undoes it', async () => {
    const boss = await person('Boss'), tom = await person('Tom'), t = (await call(agentApi, 'POST', { tool: 'claude' }, tom.tok, { action: 'token' })).json.token
    await acc('admin-person', { id: tom.email, paused: true }, boss.tok); expect((await call(handover, 'GET', undefined, tom.tok, { action: 'state' })).status).toBe(401); expect((await call(agentApi, 'GET', undefined, t, { action: 'next' })).status).toBe(401)
    expect((await acc('signin', { email: tom.email, pin: 'pin-Tom' })).json.code).toBe('paused')
    await acc('admin-person', { id: tom.email, paused: false }, boss.tok); expect((await acc('signin', { email: tom.email, pin: 'pin-Tom' })).status).toBe(200)
    expect((await acc('admin-person', { id: boss.email, paused: true }, boss.tok)).json.code).toBe('staff')
  })
  it('gives credits, and the team sees it in its own ledger', async () => {
    const boss = await person('Boss'), tom = await person('Tom'), before = (await state(tom.tok)).credits.left, id = (await look(boss.tok)).json.admin.teams.find((t: any) => t.owner === 'Tom').id
    await acc('admin-credits', { team: id, add: 250 }, boss.tok); const s = await state(tom.tok); expect(s.credits.left).toBe(before + 250); expect(s.ledger[0].what).toBe('Added 250 credits'); expect((await acc('admin-credits', { team: id, add: -5 }, boss.tok)).status).toBe(400)
  })
  it('invited only closes new accounts, not invites and not the admin', async () => {
    const boss = await person('Boss'); boss.tok = (await acc('team-make', { name: 'Harbour' }, boss.tok)).json.token; await acc('admin-door', { who: 'invited' }, boss.tok)
    expect((await call(team, 'GET', undefined, undefined, { action: 'door' })).json.door).toBe('invited'); expect((await acc('signup', { name: 'Eve', email: 'eve@example.test', pin: 'pin-Eve' })).json.code).toBe('invited_only')
    await acc('invite-create', { name: 'Abi', email: 'abi@example.test' }, boss.tok); const link = [...outbox].reverse().find(m => m.text.includes('/join/'))!.text.split('/join/')[1].split(/\s/)[0]
    expect((await acc('join', { token: link, name: 'Abi', pin: 'pin-Abi' })).status).toBe(201); expect((await look(boss.tok)).json.admin.signIns[0]).toMatchObject({ name: 'Abi', how: 'invite' })
    await acc('admin-door', { who: 'open' }, boss.tok); expect((await acc('signup', { name: 'Eve', email: 'eve@example.test', pin: 'pin-Eve' })).status).toBe(201)
  })
  it('a message reaches everyone and goes away again', async () => { const boss = await person('Boss'), tom = await person('Tom'); await acc('admin-notice', { text: 'Back at six' }, boss.tok); expect((await state(tom.tok)).notice).toBe('Back at six'); await acc('admin-notice', { text: '' }, boss.tok); expect((await state(tom.tok)).notice).toBeNull() })
  it('answers a refund request and tells the customer, and writes every act down', async () => {
    const boss = await person('Boss'), tom = await person('Tom'), m = (await getStore().membersByEmail(tom.email))[0]
    await getStore().insertRefund({ id: 'R-ABC234', project_id: m.project_id, member_id: m.id, name: 'Tom', email: tom.email, rule: 'mind', payment: 'other', answers: { lines: [['Why', 'Too late']] }, state: 'sent', answer: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    expect((await look(boss.tok)).json.admin.numbers.refundsOpen).toBe(1); expect((await acc('admin-refund', { id: 'R-ABC234', state: 'declined' }, boss.tok)).json.code).toBe('no_reason'); outbox = []
    const r = await acc('admin-refund', { id: 'R-ABC234', state: 'paid', answer: 'Sent today.' }, boss.tok); expect(r.json.admin.refunds[0]).toMatchObject({ state: 'paid', answer: 'Sent today.' }); expect(outbox[0]).toMatchObject({ to: tom.email }); expect(r.json.admin.log[0]).toMatchObject({ who: boss.email, what: 'Refund R-ABC234: Paid back' })
  })
})
describe('settings of the server', () => {
  it('a slow look that began before a change does not bring the old settings back', async () => {
    const s = getStore(); let go!: () => void; const slow = new Promise<void>(r => { go = r }), real = s.appSettings.bind(s)
    const first = vi.spyOn(s, 'appSettings').mockImplementationOnce(async () => { const old = await real(); await slow; return old }); const old = loadApp(s, true)
    await s.putAppSetting({ name: 'door', value: { who: 'invited' }, updated_by: 'x' }); await loadApp(s, true); go(); await old; expect((await loadApp(s)).door).toBe('invited'); first.mockRestore()
  })
})
