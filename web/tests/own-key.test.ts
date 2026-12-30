import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import team from '../api/team'
import handover from '../api/handover'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import type { AppState } from '../api/_lib/state'

async function call(h: unknown, method: string, body?: unknown, tok?: string, query: Record<string, string> = {}) {
  let status = 0, json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers: tok ? { authorization: 'Bearer ' + tok } : {} }, res); return { status, json }
}
const set = (hardyKey: unknown, tok: string) => call(handover, 'POST', { hardyKey }, tok, { action: 'settings' })
const state = async (tok: string) => (await call(handover, 'GET', undefined, tok, { action: 'state' })).json.state as AppState
const person = async (name: string) => (await call(team, 'POST', { name, email: name + '@example.test', pin: 'pin-' + name }, undefined, { action: 'signup' })).json.token as string
const OR = 'sk-or-v1-' + 'b'.repeat(40), GEM = 'AIza' + 'c'.repeat(35), MODEL = 'maker/model-name'
let calls: Array<{ url: string; head: Record<string, string>; body: any }> = [], status = 200
beforeEach(() => {
  for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'GEMINI_KEY_1']) delete process.env[k]
  process.env.AUTH_SECRET = 'test-secret-0123456789abcdef'; resetStoreForTests(); calls = []; status = 200
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => { calls.push({ url, head: init.headers, body: JSON.parse(init.body) }); return new Response(JSON.stringify(url.includes('openrouter') ? { choices: [{ message: { content: 'Ready' } }] } : { candidates: [{ content: { parts: [{ text: 'Ready' }] } }] }), { status }) }))
})
afterEach(() => vi.unstubAllGlobals())

describe("the team's own model key", () => {
  it('is tried first, saved sealed, and never comes back', async () => {
    const tok = await person('Tom'); expect((await state(tok)).on.model).toBe(false)
    const r = await set({ provider: 'openrouter', key: OR, model: MODEL }, tok); expect(r.status).toBe(200); expect(calls[0].url).toBe('https://openrouter.ai/api/v1/chat/completions'); expect(calls[0].body.model).toBe(MODEL)
    const s = await state(tok); expect(s.hardyKey).toMatchObject({ provider: 'openrouter', last4: 'bbbb', model: MODEL, by: 'Tom', works: true }); expect(s.on.model).toBe(true)
    expect(JSON.stringify(r.json) + JSON.stringify(s) + JSON.stringify((getStore() as any).pj)).not.toContain(OR); expect(s.ledger[0].what).toContain('OpenRouter key'); expect(JSON.stringify(s.ledger)).not.toContain('bbbb')
  })
  it('a key the maker refuses is not saved', async () => { const tok = await person('Tom'); status = 401; expect((await set({ provider: 'gemini', key: GEM }, tok)).json.code).toBe('key_failed'); expect((await state(tok)).hardyKey).toBeNull() })
  it('refuses the wrong shape without calling anyone', async () => {
    const tok = await person('Tom')
    for (const [b, c] of [[{ provider: 'other', key: GEM }, 'bad_provider'], [{ provider: 'gemini', key: 'short' }, 'bad_key'], [{ provider: 'openrouter', key: GEM, model: MODEL }, 'bad_key'], [{ provider: 'openrouter', key: OR, model: 'no slash' }, 'bad_model']] as const) expect((await set(b, tok)).json.code).toBe(c)
    expect(calls).toHaveLength(0)
  })
  it('Hardy answers with it, and removing it switches him off again', async () => {
    const tok = await person('Tom'); await set({ provider: 'gemini', key: GEM }, tok); calls = []
    await call(handover, 'POST', { text: 'What should I work on next?' }, tok, { action: 'ask' }); expect(calls[0].head['x-goog-api-key']).toBe(GEM); expect(calls[0].url).not.toContain(GEM)
    await set({ remove: true }, tok); const s = await state(tok); expect(s.hardyKey).toBeNull(); expect(s.on.model).toBe(false)
  })
})
