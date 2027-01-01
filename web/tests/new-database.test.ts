import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getStore, onNewDatabase, resetStoreForTests } from '../api/_lib/store'

const ENV = ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'AURORA_DB_URL', 'AURORA_DB_KEY']
let asked: Array<{ url: string; head: Record<string, string> }> = []
const ask = async () => { resetStoreForTests(); asked = []; await getStore().project('p'); return asked[0] }
beforeEach(() => { for (const k of ENV) delete process.env[k]; process.env.SUPABASE_URL = 'https://old.example'; process.env.SUPABASE_SERVICE_KEY = 'old-key'; vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => { asked.push({ url, head: init.headers }); return new Response('[]') })) })
afterEach(() => { for (const k of ENV) delete process.env[k]; resetStoreForTests(); vi.unstubAllGlobals() })
it('moves only when the address and the key are both there', async () => {
  expect((await ask()).url).toContain('old.example'); process.env.AURORA_DB_URL = 'https://new.example/'; expect((await ask()).url).toContain('old.example'); expect(onNewDatabase()).toBe(false)
  process.env.AURORA_DB_KEY = 'new-key'; const r = await ask(); expect(r.url).toMatch(/^https:\/\/new\.example\/rest/); expect(r.head).toMatchObject({ apikey: 'new-key', Authorization: 'Bearer new-key' }); expect(onNewDatabase()).toBe(true)
})
it('a newer Supabase key goes in the apikey header only', async () => { process.env.SUPABASE_SERVICE_KEY = 'sb_secret_x'; const r = await ask(); expect(r.head.apikey).toBe('sb_secret_x'); expect(r.head.Authorization).toBeUndefined() })
