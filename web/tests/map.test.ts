import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import team from '../api/team'
import handover from '../api/handover'
import agentApi from '../api/agent/[action]'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { setMailTransportForTests, type Mail } from '../api/_lib/mailer'
import { toolIn } from '../api/_lib/codemap'
import { REST, ROOT, partsOf } from '../api/_lib/parts'
import { chartOf, sketchOf, walk } from '../src/next/dots'
import { dots } from '../src/next/dotfont'
import { HOME, World } from '../src/next/world'

async function call(h: unknown, method: string, body?: unknown, tok?: string, query: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers: tok ? { authorization: 'Bearer ' + tok, 'x-forwarded-for': tok.slice(-20) } : {} }, res)
  return { status, json }
}
const acc = (action: string, body: unknown, tok?: string) => call(team, 'POST', body, tok, { action })
const post = (action: string, body: unknown, tok: string) => call(handover, 'POST', body, tok, { action })
const get = (query: Record<string, string>, tok: string) => call(handover, 'GET', undefined, tok, query)
const agent = (action: string, method: string, body: unknown, tok: string) => call(agentApi, method, body, tok, { action })
let outbox: Mail[] = []
const code = (to: string) => /code is (\d{6})/.exec([...outbox].reverse().find(m => m.to === to && m.text.includes('code is'))!.text)![1]
async function person(name: string) { const email = `${name.toLowerCase()}@example.test`, r = (await acc('signup', { name, email, pin: 'pin-' + name })).json; await acc('email-verify', { challengeId: r.verify.challengeId, code: code(email) }, r.token); return { email, tok: r.token as string } }
const connect = async (tok: string, tool = 'claude') => (await agent('token', 'POST', { tool }, tok)).json.token as string
const H = (c: string) => c.repeat(12), T = '2026-12-20T10:00:00Z'
const MAP = { base: 'main', head: 'a'.repeat(40), total: 3, about: 'A small shop for sails.', commits: [[H('a'), 'Ada Byron', T, 'Add the cart', 'Claude Code', 'claude-opus-5-6'], [H('b'), 'Lena Voss', '2026-12-10T10:00:00Z', 'First version', null, null]], files: [['src/cart.ts', 1200, [0, 10, 2, 1, 40, 0]], ['src/pay.ts', 900, [1, 90, 0]], ['README.md', 200, [1, 8, 0]]] }
const send = (map: unknown, tok: string) => agent('heartbeat', 'POST', { map }, tok), mapOf = async (tok: string, project = 'first') => (await get({ action: 'map', project }, tok)).json.map
beforeEach(() => { for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'GEMINI_KEY_1', 'APP_URL']) delete process.env[k]; process.env.AUTH_SECRET = 'test-secret-0123456789abcdef'; resetStoreForTests(); outbox = []; setMailTransportForTests(async m => { outbox.push(m) }) })
afterEach(() => { setMailTransportForTests(null); vi.unstubAllGlobals() })

const own = execFileSync('git', ['ls-files'], { cwd: join(process.cwd(), '..'), encoding: 'utf8' }).split('\n').filter(Boolean)
describe('the dots', () => {
  it('walks every dot of any field once, and never jumps', () => { for (const [w, h] of [[1, 1], [7, 3], [3, 8], [20, 14], [31, 17]]) { const l = walk(w, h); expect(new Set(l).size).toBe(w * h); for (let i = 1; i < l.length; i++) expect(Math.max(Math.abs((l[i] % w) - (l[i - 1] % w)), Math.abs(Math.floor(l[i] / w) - Math.floor(l[i - 1] / w)))).toBe(1) } })
  it('puts every file in one part, and names the parts after real folders', () => { for (const n of [1, 5, 60, own.length]) { const p = own.slice(0, n), parts = partsOf(p), all = parts.flatMap(x => x.files); expect(all.sort((a, b) => a - b)).toEqual(p.map((_, i) => i)); expect(parts.length).toBeLessThanOrEqual(13); for (const x of parts) if (x.name !== ROOT && x.name !== REST) for (const i of x.files) expect(p[i].startsWith(x.id + '/')).toBe(true) } })
  it('gives every file its own dot, keeps lands apart, and draws the same map every time', () => {
    for (const n of [0, 1, 2, 9, 61, own.length]) for (const ratio of [0.7, 1.3, 2.6]) {
      const p = own.slice(0, n), c = chartOf(p, ratio); expect(new Set(c.of).size, `${n} files, ${ratio}`).toBe(n); if (n) expect(Math.min(...c.of)).toBeGreaterThanOrEqual(0); expect([...chartOf(p, ratio).of]).toEqual([...c.of])
      c.of.forEach((cell, i) => { expect(c.at[cell]).toBe(i); const x = cell % c.w, y = Math.floor(cell / c.w); for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) if (x + dx < c.w && y + dy < c.h) { const o = c.at[(y + dy) * c.w + x + dx]; if (o >= 0) expect(c.land[o]).toBe(c.land[i]) } })
    }
  })
  it('draws the small picture from sizes alone, also for one tiny part', () => { expect(sketchOf([['src', 1]]).lands).toHaveLength(1); expect(sketchOf([]).lands).toHaveLength(0); expect(sketchOf([['src/ui', 4000], ['docs', 3]]).lands).toHaveLength(2) })
})
describe('who did it', () => {
  it('only names an agent when the commit names one', () => {
    expect(toolIn('Fix it\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>')).toBe('Claude Code'); expect(toolIn('Fix it\n\nCo-authored-by: Cursor <x@cursor.com>')).toBe('Cursor'); expect(toolIn('Fix it\n\nAurora-Agent: Codex')).toBe('Codex')
    expect(toolIn('Remove the Claude logo')).toBeNull(); expect(toolIn('Fix it\n\nCo-authored-by: Ben <ben@example.test>')).toBeNull()
  })
})
describe('the project map', () => {
  it('comes from the helper, and shows person, agent, model, change and time', async () => {
    const a = await person('Ada'), h = await connect(a.tok); expect((await mapOf(a.tok)).files).toEqual([]); expect((await send(MAP, h)).status).toBe(200)
    const m = await mapOf(a.tok); expect(m).toMatchObject({ from: 'git', base: 'main', total: 3 }); expect(m.files.map((f: any) => f[0])).toEqual(['README.md', 'src/cart.ts', 'src/pay.ts'])
    const cart = m.files[1]; expect(cart[2]).toEqual([0, 10, 2, 1, 40, 0]); expect(m.events[0]).toMatchObject({ who: 'Ada Byron', person: 'ada', agent: 'Claude Code', what: 'Add the cart', at: '2026-12-20T10:00:00.000Z' }); expect(m.events[1]).toMatchObject({ who: 'Lena Voss', person: null, agent: null })
    const one = (await get({ action: 'projects' }, a.tok)).json.spaces[0].projects[0]; expect(one).toMatchObject({ about: 'A small shop for sails.', sum: { files: 3, last: ['Ada Byron', '2026-12-20T10:00:00.000Z'] } })
  })
  it('never replaces a description a person wrote', async () => {
    const a = await person('Ada'); expect((await post('project', { id: 'first', about: 'Mine.' }, a.tok)).status).toBeLessThan(300)
    await send(MAP, await connect(a.tok)); expect((await get({ action: 'projects' }, a.tok)).json.spaces[0].projects[0].about).toBe('Mine.')
  })
  it('refuses strange paths, bad commits and an empty map, and cuts out keys', async () => {
    const a = await person('Ada'), h = await connect(a.tok); expect((await send({ files: [] }, h)).status).toBe(400)
    await send({ ...MAP, commits: [[H('a'), 'Ada', T, 'Use sk-abcdefghijklmnop1234 here', null, null], ['zz', 'Eve', T, 'x', null, null]], files: [['../../etc/passwd', 1, []], ['src//x', 1, []], ['src/\u0000x', 1, []], ['src/ok.ts', 5, [0, 1, 1, 1, 5, 5, 77, 1, 1]]] }, h)
    const m = await mapOf(a.tok); expect(m.files).toEqual([['src/ok.ts', 5, [0, 1, 1]]]); expect(JSON.stringify(m)).not.toContain('abcdefghijklmnop'); expect(m.events[0].what).toContain('[key removed]')
  })
  it('only a connected helper can bring one, and another team can never see it', async () => {
    const a = await person('Ada'), b = await person('Eve'); await send(MAP, await connect(a.tok))
    const plain = await send(MAP, b.tok); expect(plain.status).toBeGreaterThanOrEqual(400)
    const theirs = await mapOf(b.tok); expect(theirs.files).toEqual([]); expect(JSON.stringify((await get({ action: 'projects' }, b.tok)).json)).not.toContain('sails'); expect((await get({ action: 'map', project: 'not-mine' }, b.tok)).status).toBeGreaterThanOrEqual(400)
  })
  it('adds the work of Aurora itself, with its job, before git shows it', async () => {
    const a = await person('Ada'), h = await connect(a.tok); await send(MAP, h)
    const id = (await post('read', { ask: 'Make the cart remember its items.' }, a.tok)).json.id; await post('edit', { id, writes: ['src/cart.ts'] }, a.tok); await post('go', { ids: [id] }, a.tok)
    const t = (await agent('next', 'GET', undefined, h)).json.task; expect(t).toBeTruthy()
    await agent('step', 'POST', { taskId: t.taskId, stepId: t.step.id, headSha: 'c'.repeat(40), tests: 'passed', files: [{ path: 'src/cart.ts', added: 7, removed: 3 }], summary: 'Done.' }, h)
    const m = await mapOf(a.tok), cart = m.files.find((f: any) => f[0] === 'src/cart.ts'), e = m.events[cart[2][0]]; expect(e).toMatchObject({ person: 'ada', agent: 'Claude Code', job: id, merged: false, sha: H('c') }); expect(cart[2].slice(1, 3)).toEqual([7, 3])
    // Once git has that commit, it is one change, not two.
    await send({ ...MAP, commits: [...MAP.commits, [H('c'), 'Ada', new Date().toISOString(), 'x', null, null]], files: [['src/cart.ts', 1300, [2, 7, 3, 0, 10, 2]]] }, h)
    const n = await mapOf(a.tok); expect(n.events.filter((x: any) => x.sha === H('c'))).toHaveLength(1); expect(n.events.find((x: any) => x.sha === H('c'))).toMatchObject({ job: id, agent: 'Claude Code', merged: true })
  })
  it('goes when the space goes', async () => { const a = await person('Ada'); await send(MAP, await connect(a.tok)); const id = ((getStore() as any).mb as Array<{ project_id: string }>)[0].project_id; expect(await getStore().mapSums(id)).toHaveLength(1); await getStore().wipeSpace(id); expect(await getStore().mapSums(id)).toHaveLength(0) })
})
describe('migration 016', () => {
  it('runs twice, is closed to browsers, and a map goes with its team', async () => {
    const { PGlite } = await import('@electric-sql/pglite'), db = new PGlite(), sql = readFileSync(join(process.cwd(), 'supabase/migrations/016_code_maps.sql'), 'utf8')
    await db.exec("create table projects(id text primary key); insert into projects values('p')"); await db.exec(sql); await db.exec(sql); await db.exec("insert into code_maps(id,project_id) values('p:first','p')")
    expect((await db.query<{ r: boolean }>("select relrowsecurity r from pg_class where relname='code_maps'")).rows[0].r).toBe(true); await db.exec('delete from projects'); expect((await db.query<{ n: number }>('select count(*)::int n from code_maps')).rows[0].n).toBe(0)
  })
})
describe('the map in 3D', () => {
  const world = (n: number) => { const p = own.slice(0, n), w = new World(chartOf(p, 1.1), p, p.map((_, i) => (i % 6) / 5)); w.w = 1100; w.h = 700; w.room = 780; w.mx = 390; w.margin = 34; w.pad = 172; w.paint(() => ({ colour: '#ffffff', strong: 1 }), () => true); for (let i = 0; i < 40; i++) w.step(1, true); return w }
  const pen = () => new Proxy({}, { get: (_t, k) => (k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true }) as unknown as CanvasRenderingContext2D
  beforeEach(() => { vi.stubGlobal('document', { createElement: () => ({ getContext: pen }) }) })
  it('never runs under the panel beside it or out of the window, together or apart, from any side', () => {
    for (const split of [HOME.split, 0.95]) for (const yaw of [0, 1, 2, 3, 4, 5]) for (const tilt of [HOME.tilt, 1.5]) { const w = world(own.length); Object.assign(w.to, { split, yaw, tilt }); for (let i = 0; i < 40; i++) w.step(1, true); w.draw(pen()); expect(w.spots).toHaveLength(w.chart.lands.length); for (const s of w.spots) { expect(s.left).toBeGreaterThan(0); expect(s.right).toBeLessThan(782); expect(s.top).toBeGreaterThan(20); expect(s.y).toBeLessThan(680); expect(s.right).toBeGreaterThan(s.left) } }
  })
  it('keeps every file on one low level: no columns', () => { const src = readFileSync(join(process.cwd(), 'src/next/screens/CodeMap.tsx'), 'utf8'); expect(src).toContain('Math.min(1, Math.max(0, touches(i).length - 1) * 0.2)') })
  it('finds the file that is pressed, and none beside the map', () => { const w = world(60); w.to.tilt = 1.5; for (let i = 0; i < 40; i++) w.step(1, true); w.draw(pen()); const f = w.chart.lands[0].part.files[0], p = (w as unknown as { sx: Float32Array; top: Float32Array }); expect(w.hit(p.sx[f], p.top[f])).toBe(f); expect(w.hit(3, 3)).toBe(-1) })
  it('stands still for people who asked for less motion', () => { const w = world(60); expect(w.step(0.016, true)).toBe(false) })
  it('plays the history: only files touched so far light up, and closing it brings all back', () => { const w = world(60); w.tell(true); expect(w.story).toBe(true); w.touch([3, 4]); expect([...w.hot].filter(h => h > -99)).toHaveLength(2); w.tell(false); expect(w.story).toBe(false); expect([...w.hot].some(h => h > -99)).toBe(false) })
  it('sets the folders of an open part apart', () => { const w = world(own.length), k = w.chart.lands.findIndex((_, i) => w.foldersOf(i).length > 2); expect(k).toBeGreaterThanOrEqual(0); const f = w.foldersOf(k); for (let a = 0; a < f.length; a++) for (let b = a + 1; b < f.length; b++) expect(Math.hypot(f[a].x + f[a].ox - f[b].x - f[b].ox, f[a].y + f[a].oy - f[b].y - f[b].oy)).toBeGreaterThan(1) })
})
describe('dot lettering', () => {
  it('writes every letter seven high, shortens long names, and never fails on odd signs', () => { expect(dots('src/ui').w).toBe(33); for (const s of ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', '0123456789', '/-_.,+&\':()% ', 'Ümläut', '日本', '']) { const d = dots(s); expect(d.d).not.toMatch(/NaN|undefined/); expect([...d.d.matchAll(/ (\d+)h0/g)].every(m => Number(m[1]) < 7)).toBe(true) } expect(dots('a-very-long-folder-name', 60).w).toBeLessThanOrEqual(60) })
  it('gives Hardy the file names when he plans a job and GitHub is not connected', async () => {
    const ada = await person('Ada'), key = await connect(ada.tok); await send(MAP, key); process.env.GEMINI_KEY_1 = 'g'; let prompt = ''
    vi.stubGlobal('fetch', vi.fn(async (_: string, init: any) => { prompt = JSON.parse(init.body).contents[0].parts[0].text; return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ title: 'Add a total', outcome: 'The cart shows a total.', steps: [{ title: 'Add it', minutes: 20 }], writes: ['src/cart.ts'] }) }] } }] })) }))
    const r = await post('read', { ask: 'Show the total price in the cart' }, ada.tok); expect(r.status).toBe(200)
    expect(prompt).toContain('src/cart.ts'); expect(prompt).not.toContain('not available'); const s = (await get({ action: 'state' }, ada.tok)).json.state; expect(s.jobs[0].seen).toBeGreaterThan(0); expect(s.ledger[0].model).toMatch(/^gemini/)
  })
})
