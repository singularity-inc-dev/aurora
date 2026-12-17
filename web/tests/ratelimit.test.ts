import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import team from '../api/team'
import chat from '../api/chat'
import agent from '../api/agent/[action]'
import { issueAgentToken } from '../api/_lib/auth'
import { hit, resetRateLimits } from '../api/_lib/ratelimit'
import { resetStoreForTests } from '../api/_lib/store'

async function call(h: unknown, method: string, query: Record<string, string>, body?: unknown, headers: Record<string, string> = {}) {
  let status = 0; let json: any; const set: Record<string, string> = {}
  const res: any = { setHeader(k: string, v: string) { set[k] = v }, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers }, res)
  return { status, json, set }
}
const ip = (a: string) => ({ 'x-forwarded-for': a })
beforeEach(() => { for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'GEMINI_KEY_1', 'GEMINI_KEY_2', 'GEMINI_KEY_3', 'GEMINI_KEY_4']) delete process.env[k]; resetStoreForTests(); resetRateLimits(); vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('no network') })) })
afterEach(() => vi.unstubAllGlobals())

describe('rate limiting', () => {
  it('window logic: allows the limit, then says how long to wait, then frees up', () => {
    for (let i = 0; i < 3; i++) expect(hit('b', 'x', 3, 1000, 100 + i)).toBe(0)
    expect(hit('b', 'x', 3, 1000, 500)).toBeGreaterThan(0)
    expect(hit('b', 'other', 3, 1000, 500)).toBe(0)
    expect(hit('b', 'x', 3, 1000, 1200)).toBe(0)
  })
  it('sign-in: the 11th try in a minute from one address is refused, another address is not', async () => {
    const go = (a: string) => call(team, 'POST', { action: 'signin' }, { project: 'Nope', name: 'Zed', pin: 'wrong-pin-1' }, ip(a))
    for (let i = 0; i < 10; i++) expect((await go('1.1.1.1')).status).toBe(401)
    const r = await go('1.1.1.1')
    expect(r.status).toBe(429); expect(r.json.code).toBe('slow_down'); expect(r.json.retryAfterSeconds).toBeGreaterThan(0)
    expect((await go('2.2.2.2')).status).toBe(401)
  })
  it('create team and demo entry are limited too', async () => {
    for (let i = 0; i < 5; i++) expect((await call(team, 'POST', { action: 'create' }, { project: 'x', name: 'y', pin: '1' }, ip('3.3.3.3'))).status).toBe(400)
    expect((await call(team, 'POST', { action: 'create' }, { project: 'x', name: 'y', pin: '1' }, ip('3.3.3.3'))).status).toBe(429)
    for (let i = 0; i < 40; i++) expect((await call(team, 'POST', { action: 'demo' }, { name: 'tom' }, ip('4.4.4.4'))).status).toBe(200)
    expect((await call(team, 'POST', { action: 'demo' }, { name: 'tom' }, ip('4.4.4.4'))).status).toBe(429)
  })
  it('agent bridge: 121st call in a minute is refused with Retry-After', async () => {
    const h = { ...ip('5.5.5.5'), authorization: 'Bearer ' + issueAgentToken('Tom').token }
    for (let i = 0; i < 120; i++) expect((await call(agent, 'GET', { action: 'next' }, undefined, h)).status).toBe(200)
    const r = await call(agent, 'GET', { action: 'next' }, undefined, h)
    expect(r.status).toBe(429); expect(Number(r.set['Retry-After'])).toBeGreaterThan(0)
  })
  it('Hardy chat: the 21st message in a minute is refused', async () => {
    for (let i = 0; i < 20; i++) expect((await call(chat, 'POST', {}, { message: 'hi' }, ip('6.6.6.6'))).status).toBe(200)
    expect((await call(chat, 'POST', {}, { message: 'hi' }, ip('6.6.6.6'))).status).toBe(429)
  })
})
