import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generate, modelReady } from '../api/_lib/gemini'
import { HttpError } from '../api/_lib/http'

const KEY = 'sk_sarvam_' + 's'.repeat(24), PLAN = '{"title":"Add a total"}'
type Call = { url: string; head: Record<string, string>; body: any }
let calls: Call[] = [], answers: Array<() => Response | Promise<Response>> = [], logs: string[] = []
const sarvam = (content: string | null, finish_reason = 'stop') => () => new Response(JSON.stringify({ choices: [{ finish_reason, message: { content, reasoning_content: 'thinking that must not leak' } }] }))
const fails = (status: number) => () => new Response('{"error":"' + KEY + '"}', { status })
const gemini = (text: string) => () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }))
const ENV = ['SARVAM_API_KEY', 'SARVAM_MODEL', 'SARVAM_MAX_TOKENS', 'GEMINI_KEY_1']
beforeEach(() => {
  for (const k of ENV) delete process.env[k]
  process.env.SARVAM_API_KEY = KEY; calls = []; logs = []
  vi.spyOn(console, 'warn').mockImplementation((...a) => { logs.push(a.join(' ')) })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => { calls.push({ url, head: init.headers, body: JSON.parse(init.body) }); const a = answers.shift(); if (!a) throw new Error('no answer left'); return a() }))
})
afterEach(() => { for (const k of ENV) delete process.env[k]; answers = []; vi.unstubAllGlobals(); vi.restoreAllMocks() })
const plan = (used?: (m: string) => void) => generate([{ role: 'user', text: 'JOB' }], { system: 'Plan it', json: true, maxTokens: 4000, used })

describe('Sarvam runs Hardy', () => {
  it('answers first, in the shape Sarvam documents, and its name is what gets written down', async () => {
    process.env.GEMINI_KEY_1 = 'g'; answers = [sarvam(PLAN)]; let who = ''
    expect(modelReady()).toBe(true); expect(await plan(m => { who = m })).toBe(PLAN); expect(who).toBe('sarvam-105b'); expect(calls).toHaveLength(1)
    const c = calls[0]; expect(c.url).toBe('https://api.sarvam.ai/v1/chat/completions'); expect(c.url).not.toContain(KEY); expect(c.head.authorization).toBe('Bearer ' + KEY)
    expect(c.body).toMatchObject({ model: 'sarvam-105b', max_tokens: 4096, reasoning_effort: 'low', response_format: { type: 'json_object' }, messages: [{ role: 'system', content: 'Plan it' }, { role: 'user', content: 'JOB' }] })
  })
  it('is enough without any Gemini key', async () => { answers = [sarvam('Hello')]; expect(await generate([{ role: 'user', text: 'Hi' }])).toBe('Hello') })
  it('chat does not think, and never starts with an answer', async () => {
    answers = [sarvam('Two jobs run.')]; await generate([{ role: 'model', text: 'Hi' }, { role: 'user', text: 'What runs?' }, { role: 'model', text: 'One.' }, { role: 'user', text: 'And now?' }])
    expect(calls[0].body.reasoning_effort).toBeNull(); expect(calls[0].body.max_tokens).toBe(400); expect(calls[0].body.messages.map((m: any) => m.role)).toEqual(['system', 'user', 'assistant', 'user'])
  })
  for (const [name, bad] of [['empty', sarvam(null, 'length')], ['cut off', sarvam('{"title":"Add', 'length')], ['not JSON', sarvam('Sure! Here it is')]] as const)
    it(`asks once more without thinking when a plan comes back ${name}`, async () => { answers = [bad, sarvam(PLAN)]; expect(await plan()).toBe(PLAN); expect(calls.map(c => c.body.reasoning_effort)).toEqual(['low', null]) })
  for (const s of [402, 403, 429, 500, 503])
    it(`goes to Gemini at once on ${s}, and says why without the key`, async () => {
      process.env.GEMINI_KEY_1 = 'g'; answers = [fails(s), gemini(PLAN)]; let who = ''
      expect(await plan(m => { who = m })).toBe(PLAN); expect(calls).toHaveLength(2); expect(calls[1].url).toContain('googleapis.com'); expect(who).toMatch(/^gemini/)
      expect(logs).toHaveLength(1); expect(logs[0]).not.toContain(KEY)
    })
  it('goes to Gemini after two bad plans', async () => { process.env.GEMINI_KEY_1 = 'g'; answers = [sarvam('x'), sarvam('y'), gemini(PLAN)]; expect(await plan()).toBe(PLAN); expect(calls).toHaveLength(3) })
  it('says plainly that the model did not answer when there is no spare', async () => { answers = [fails(402)]; const e = await plan().catch(x => x); expect(e).toBeInstanceOf(HttpError); expect(e.code).toBe('upstream'); expect(e.message).not.toContain(KEY) })
  it("a team's own key never touches Sarvam", async () => { answers = [gemini('Hi')]; await generate([{ role: 'user', text: 'Hi' }], { own: { provider: 'gemini', key: 'own', model: null } }); expect(calls[0].head['x-goog-api-key']).toBe('own') })
  it('a model that Sarvam only hosts goes to v2, and a bigger plan may answer longer', async () => {
    process.env.SARVAM_MODEL = 'glm5.3-flash'; process.env.SARVAM_MAX_TOKENS = '16000'; answers = [sarvam(PLAN)]; await plan()
    expect(calls[0].url).toBe('https://api.sarvam.ai/v2/chat/completions'); expect(calls[0].body).toMatchObject({ model: 'glm5.3-flash', max_tokens: 7000 })
  })
})
