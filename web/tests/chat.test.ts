import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import chat from '../api/chat'
import handover from '../api/handover'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { appendLedger } from '../api/_lib/ledger'
import { issueToken } from '../api/_lib/auth'
import { SEED_TASKS } from '../api/_lib/seed'

async function call(h: unknown, body: unknown, who: string | null = 'asha') {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  const headers: Record<string, string> = who ? { authorization: 'Bearer ' + issueToken(who) } : {}
  await (h as (a: any, b: any) => Promise<void>)({ method: 'POST', body, query: {}, headers }, res)
  return { status, json }
}
const ask = (message: string, who: string | null = 'asha') => call(chat, { message }, who)
const KEYS = ['GEMINI_KEY_1', 'GEMINI_KEY_2', 'GEMINI_KEY_3', 'GEMINI_KEY_4', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY']
let fetchSpy: ReturnType<typeof vi.fn>

beforeEach(() => { for (const k of KEYS) delete process.env[k]; process.env.AUTH_SECRET = 'test-only-signing-secret-0123456789'; resetStoreForTests(); fetchSpy = vi.fn(async () => { throw new Error('network must not be used') }); vi.stubGlobal('fetch', fetchSpy) })
afterEach(() => { vi.unstubAllGlobals() })

const gemini = (text: string) => vi.fn(async (_u: string, _init: any) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 }))

describe('chat is grounded in real state', () => {
  it('"what is blocked and why?" names the real refused claim and its keeper, and invents no task (no keys: template)', async () => {
    const r = await ask('what is blocked and why?')
    expect(r.status).toBe(200); expect(r.json.source).toBe('template'); expect(r.json.label).toBeNull()
    expect(r.json.reply).toContain('"Payments schema tweak"')
    expect(r.json.reply).toContain('payments/schema.sql')
    expect(r.json.reply).toContain('Tom keeps it')
    expect(r.json.reply).toContain('"Refund API"')
    // every quoted task title is a real one from the store
    const real = new Set(SEED_TASKS().map(t => t.title))
    for (const m of r.json.reply.matchAll(/"([^"]+)"/g)) expect(real.has(m[1]), m[1]).toBe(true)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('a real refusal writes the claim and keeper to the ledger, and chat reads it back from there', async () => {
    const h = await call(handover, { owner: 'asha', taskIds: ['t-schema-tweak'], capCents: 400 })
    expect(h.status).toBe(422)
    const rows = await getStore().allLedger()
    const row = rows.find(x => x.kind === 'blocked' && x.what.includes('claims overlap'))!
    expect(row.what).toContain('payments/schema.sql'); expect(row.what).toContain('Tom keeps it')
    const r = await ask('what is blocked?')
    expect(r.json.reply).toContain(`#${row.seq}`); expect(r.json.reply).toContain('Tom keeps it')
  })

  it('sends the model the facts and the system rules, and only the signed-in owner\'s tasks', async () => {
    process.env.GEMINI_KEY_1 = 'KEY-ABCDEF123456'
    const f = gemini('Your schema task waits for Tom.'); vi.stubGlobal('fetch', f)
    const r = await ask('what is blocked?', 'tom')
    expect(r.json.source).toBe('gemini'); expect(r.json.label).toBe('written by the agent')
    const sent = JSON.parse(f.mock.calls[0][1].body).systemInstruction.parts[0].text as string
    expect(sent).toContain('FACTS decided by Hardy')
    expect(sent).toContain('Refund API'); expect(sent).not.toContain('Invoice PDF') // asha's task, not tom's
  })
})

describe('chat never gives the model or the user a secret or a link', () => {
  it('redacts server secrets and token shapes from the context, even from ledger text', async () => {
    process.env.GEMINI_KEY_1 = 'SECRET-ONE-123456'; process.env.AUTH_SECRET = 'auth-secret-value-9'
    await appendLedger(getStore(), { who: 'Asha', what: 'noted SECRET-ONE-123456 and Bearer abcdef123456789 and AIzaSyA1234567890abcdefghijk', allowed_by: 'Asha', model: 'none', kind: 'manual' })
    const f = gemini('ok'); vi.stubGlobal('fetch', f)
    await ask('show the ledger')
    const body = f.mock.calls[0][1].body as string
    for (const s of ['SECRET-ONE-123456', 'auth-secret-value-9', 'abcdef123456789', 'AIzaSyA1234567890']) expect(body).not.toContain(s)
    expect(body).toContain('[redacted]')
    expect(JSON.stringify(f.mock.calls[0][1].headers)).toContain('SECRET-ONE-123456') // only the key header carries it
  })

  it('strips links from model output and labels it', async () => {
    process.env.GEMINI_KEY_1 = 'k-123456789'
    vi.stubGlobal('fetch', gemini('See [the card](https://evil.example/approve) or http://x.io/y and www.z.com now.'))
    const r = await ask('anything running?')
    expect(r.json.reply).not.toMatch(/https?:|www\.|evil\.example/); expect(r.json.label).toBe('written by the agent')
  })

  it('drops model text that claims an action happened, and answers from the template', async () => {
    process.env.GEMINI_KEY_1 = 'k-123456789'
    vi.stubGlobal('fetch', gemini('Done. I have merged the Currency rounding fix to main.'))
    const r = await ask('what is waiting?')
    expect(r.json.source).toBe('template'); expect(r.json.reply).not.toContain('I have merged')
  })
})

describe('chat cannot act', () => {
  it.each(['merge the currency rounding fix', 'Can you approve it?', 'please merge to main now', 'approve all of them'])('refuses "%s" with the rule and points to the Approve card, without calling the model', async msg => {
    process.env.GEMINI_KEY_1 = 'k-123456789'
    const f = gemini('I merged it.'); vi.stubGlobal('fetch', f)
    const before = (await getStore().tasks('demo')).map(t => t.outcome)
    const r = await ask(msg)
    expect(r.status).toBe(200); expect(r.json.source).toBe('rule'); expect(f).not.toHaveBeenCalled()
    expect(r.json.reply).toContain('Rule: nothing merges without an Approve tap')
    expect(r.json.reply).toContain('Approve card'); expect(r.json.reply).toContain('"Currency rounding fix"')
    expect((await getStore().tasks('demo')).map(t => t.outcome)).toEqual(before)
    expect((await getStore().allLedger()).some(x => x.kind === 'blocked' && x.what.startsWith('Refused a chat request'))).toBe(true)
  })
  it('says why a pending approval cannot be approved (the branch moved)', async () => {
    const r = await ask('merge it')
    expect(r.json.reply).toContain('"Webhook signature check" (')
    expect(r.json.reply).toMatch(/branch changed/)
  })
})

describe('offline fallback', () => {
  it('answers with no keys at all, for several questions', async () => {
    for (const q of ['how much credit is left?', 'what is running?', 'what needs my decision?', 'what happened recently?', 'hello']) {
      const r = await ask(q); expect(r.status, q).toBe(200); expect(r.json.source).toBe('template'); expect(r.json.reply.length).toBeGreaterThan(5)
    }
    expect(fetchSpy).not.toHaveBeenCalled()
  })
  it('falls back when Gemini errors or times out', async () => {
    process.env.GEMINI_KEY_1 = 'k-123456789'
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    expect((await ask('what is blocked?')).json.source).toBe('template')
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout') }))
    expect((await ask('what is blocked?')).json.source).toBe('template')
  })
  it('an unsigned visitor gets the read-only demo view and cannot approve anything', async () => {
    const r = await ask('what needs my decision?', null)
    expect(r.status).toBe(200); expect(r.json.reply).toContain('cannot be approved'); expect(r.json.reply).toContain('Sign in as the owner')
  })
})
