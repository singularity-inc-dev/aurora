import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import team from '../api/team'
import handover from '../api/handover'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { setMailTransportForTests, type Mail } from '../api/_lib/mailer'

async function call(h: unknown, method: string, body?: unknown, tok?: string, query: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers: tok ? { authorization: 'Bearer ' + tok, 'x-forwarded-for': tok.slice(-20) } : {} }, res)
  return { status, json }
}
const acc = (action: string, body: unknown, tok?: string) => call(team, 'POST', body, tok, { action })
const post = (action: string, body: unknown, tok: string) => call(handover, 'POST', body, tok, { action })
const get = (query: Record<string, string>, tok: string) => call(handover, 'GET', undefined, tok, query)
let outbox: Mail[] = []
const code = (to: string) => /code is (\d{6})/.exec([...outbox].reverse().find(m => m.to === to && m.text.includes('code is'))!.text)![1]
async function person(name: string) { const email = `${name.toLowerCase()}@example.test`, r = (await acc('signup', { name, email, pin: 'pin-' + name })).json; await acc('email-verify', { challengeId: r.verify.challengeId, code: code(email) }, r.token); return { email, tok: r.token as string } }
const state = async (tok: string) => (await get({ action: 'state' }, tok)).json.state
beforeEach(() => { for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'GEMINI_KEY_1', 'APP_URL']) delete process.env[k]; process.env.AUTH_SECRET = 'test-secret-0123456789abcdef'; resetStoreForTests(); outbox = []; setMailTransportForTests(async m => { outbox.push(m) }) })
afterEach(() => setMailTransportForTests(null))

describe('saved chats', () => {
  it('starts one with a question, keeps both sides, and goes on in the same one', async () => {
    const a = await person('Ada'), r = await post('ask', { text: 'What is running right now in this project?' }, a.tok)
    expect(r.status).toBe(200); expect(r.json.lines.map((l: any) => l.who)).toEqual(['me', 'hardy'])
    await post('ask', { text: 'And what waits for me?', talk: r.json.talk }, a.tok)
    const lines = (await get({ action: 'talk', id: r.json.talk }, a.tok)).json.lines
    expect(lines.map((l: any) => l.who)).toEqual(['me', 'hardy', 'me', 'hardy']); expect(lines[2].text).toBe('And what waits for me?')
    const t = (await state(a.tok)).talks; expect(t).toHaveLength(1); expect(t[0].title).toBe('What is running right now in this project?')
  })
  it('puts a handed over job in the chat it was written in, and a new job without a chat starts one', async () => {
    const a = await person('Ada'), one = (await post('read', { ask: 'Add a CSV export to the invoices page.' }, a.tok)).json
    const two = (await post('read', { ask: 'Make the export button green please.', talk: one.talk }, a.tok)).json
    expect(two.talk).toBe(one.talk); const t = two.state.talks; expect(t).toHaveLength(1); expect(t[0].jobs).toEqual([one.id, two.id])
    // Changing the words of a draft is not a second handover.
    const again = (await post('read', { ask: 'Make the export button blue please.', id: two.id }, a.tok)).json; expect(again.talk).toBeNull(); expect((await get({ action: 'talk', id: one.talk }, a.tok)).json.lines).toHaveLength(2)
    // The words stay when the draft goes.
    await post('drop', { id: two.id }, a.tok); expect((await get({ action: 'talk', id: one.talk }, a.tok)).json.lines[1].text).toContain('green')
  })
  it('is private: a teammate can neither see, open, continue, rename nor delete it', async () => {
    const a = await person('Ada'); a.tok = (await acc('team-make', { name: 'Harbour' }, a.tok)).json.token
    const inv = (await acc('invite-create', { name: 'Ben', email: 'ben@example.test' }, a.tok)).json, key = /join\/([^\s"\\]+)/.exec(JSON.stringify(inv) + outbox.map(m => m.text).join(' '))![1]
    const b = (await acc('join', { token: key, name: 'Ben', pin: 'pin-Ben-1' })).json.token as string; expect(b).toBeTruthy()
    const talk = (await post('ask', { text: 'My private question' }, a.tok)).json.talk
    expect((await state(b)).talks).toEqual([])
    for (const r of [await get({ action: 'talk', id: talk }, b), await post('ask', { text: 'Go on', talk }, b), await post('talk-save', { id: talk, title: 'Mine' }, b), await post('talk-drop', { id: talk }, b)]) expect(r.status).toBe(404)
    expect((await get({ action: 'talks', q: 'private' }, b)).json.hits).toEqual([])
    // A job of theirs is never written into someone else's chat either.
    const j = (await post('read', { ask: 'Add a help page for new people.', talk }, b)).json; expect(j.id).toBeTruthy(); expect(j.talk).toBeNull()
    expect((await get({ action: 'talk', id: talk }, a.tok)).json.lines).toHaveLength(2)
  })
  it('can be renamed, pinned, found by a word in it, and deleted', async () => {
    const a = await person('Ada'), x = (await post('ask', { text: 'How do the nightly reports work?' }, a.tok)).json.talk
    await post('talk-save', { id: x, title: '  Reports   at night ', pinned: true }, a.tok)
    expect((await state(a.tok)).talks[0]).toMatchObject({ title: 'Reports at night', pinned: true })
    expect((await post('talk-save', { id: x, title: '  ' }, a.tok)).status).toBe(400)
    expect((await get({ action: 'talks', q: 'NIGHTLY' }, a.tok)).json.hits).toEqual([{ id: x, line: expect.stringContaining('nightly') }])
    await post('talk-drop', { id: x }, a.tok); expect((await state(a.tok)).talks).toEqual([]); expect(await getStore().talkLines(x)).toEqual([])
  })
  it('keeps no pasted key, and is in the download and in the deletion', async () => {
    const a = await person('Ada'), fake = 'sk' + '-ant-' + 'a1b2c3d4e5f6g7h8i9', x = (await post('ask', { text: `Is ${fake} the right kind of key?` }, a.tok)).json.talk
    const lines = await getStore().talkLines(x); expect(lines[0].body).toBe('Is [key removed] the right kind of key?')
    expect(JSON.stringify((await get({ action: 'mine' }, a.tok)).json.data.talks)).toContain('right kind of key')
    expect((await acc('account-delete', { pin: 'pin-Ada' }, a.tok)).status).toBe(200); expect(await getStore().talkLines(x)).toEqual([]); expect(await getStore().talk(x)).toBeNull()
  })
})

describe('migration 015', () => {
  it('runs twice, and a chat goes with its member', async () => {
    const { PGlite } = await import('@electric-sql/pglite'), db = new PGlite(), sql = readFileSync(join(process.cwd(), 'supabase/migrations/015_chats.sql'), 'utf8')
    await db.exec("create table projects(id text primary key); create table members(id text primary key, project_id text references projects(id) on delete cascade); insert into projects values('p'); insert into members values('m','p')")
    await db.exec(sql); await db.exec(sql)
    await db.exec("insert into talks(id,project_id,member_id,title) values('k','p','m','Hi'); insert into talk_lines(id,talk_id,who,body) values('l','k','me','Hello')")
    const on = await db.query<{ n: number }>("select count(*)::int n from pg_class where relname in ('talks','talk_lines') and relrowsecurity"); expect(on.rows[0].n).toBe(2)
    await db.exec("delete from members where id='m'"); expect((await db.query<{ n: number }>('select count(*)::int n from talk_lines')).rows[0].n).toBe(0)
  })
})
