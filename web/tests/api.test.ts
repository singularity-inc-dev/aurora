import { beforeEach, describe, expect, it, vi } from 'vitest'
import handover from '../api/handover'
import approve from '../api/approve'
import reject from '../api/reject'
import ledger from '../api/ledger'
import handbacks from '../api/handbacks'
import chat from '../api/chat'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { verifyChain } from '../api/_lib/ledger'
import { issueToken, reseed, TEAM } from './fixtures'

type H = (req: any, res: any) => Promise<void>
async function call(h: unknown, method: string, body?: unknown, query: Record<string, string> = {}, headers: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as H)({ method, body, query, headers }, res)
  return { status, json }
}
// Every write now needs a signed session: the test signs in as the owner named in the body (default asha).
const ASHA = { authorization: 'Bearer ' + issueToken('asha') }
const post = (h: unknown, body: any) => call(h, 'POST', body, {}, { authorization: 'Bearer ' + issueToken(String(body?.approver ?? body?.owner ?? 'asha')) })

beforeEach(async () => { delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY; await reseed() })

describe('handover rules', () => {
  it('refuses when claims overlap another owner\'s open claims, and logs it', async () => {
    const r = await post(handover, { owner: 'asha', taskIds: ['t-schema-tweak'], capCents: 400 })
    expect(r.status).toBe(422); expect(r.json.code).toBe('claims_overlap'); expect(r.json.conflicts[0].owner).toBe('tom')
    const l = await call(ledger, 'GET', undefined, {}, ASHA)
    expect(l.json.rows[0].kind).toBe('blocked'); expect(l.json.chain.ok).toBe(true)
  })
  it('refuses a cap over the owner cap and an estimate over the cap', async () => {
    expect((await post(handover, { owner: 'asha', taskIds: ['t-webhook-tests'], capCents: 801 })).json.code).toBe('over_owner_cap')
    expect((await post(handover, { owner: 'asha', taskIds: ['t-webhook-tests', 't-ledger-migration'], capCents: 400 })).json.code).toBe('over_budget')
    expect((await post(handover, { owner: 'asha', taskIds: ['t-webhook-tests'], capCents: 12.5 })).json.code).toBe('bad_cap')
  })
  it('hands over within limits, reserves the cents, and merges nothing', async () => {
    const r = await post(handover, { owner: 'asha', taskIds: ['t-webhook-tests', 't-ledger-migration'], capCents: 700 })
    expect(r.status).toBe(201); expect(r.json.reservedCents).toBe(650)
    const store = getStore()
    expect((await store.tasks(TEAM)).every(t => t.merged_at === null)).toBe(true)
    expect((await store.cap(TEAM, 'asha'))!.spent_cents).toBe(650)
    // second handover would pass the cap now
    expect((await post(handover, { owner: 'asha', taskIds: ['t-invoice-pdf'], capCents: 200 })).json.code).toBe('over_owner_cap')
  })
  it('refuses branches outside the allowed pattern', async () => {
    expect((await post(handover, { owner: 'asha', taskIds: ['t-webhook-tests'], capCents: 400, allowedBranches: 'fix/*' })).json.code).toBe('branch_not_allowed')
  })
})

describe('approve', () => {
  const a = { taskId: 't-rounding', approver: 'asha', headSha: 'c3e7b10' }
  it('works once; the second tap is refused', async () => {
    const r1 = await post(approve, a); expect(r1.status).toBe(200)
    expect((await getStore().task('t-rounding'))!.merged_at).not.toBeNull()
    const r2 = await post(approve, a); expect(r2.status).toBe(409); expect(r2.json.code).toBe('already_decided')
  })
  it('refuses when the branch changed since the handback, and merges nothing', async () => {
    const r = await post(approve, { taskId: 't-sigcheck', approver: 'asha', headSha: 'b4c9a77' })
    expect(r.status).toBe(409); expect(r.json.code).toBe('branch_changed')
    expect((await getStore().task('t-sigcheck'))!.merged_at).toBeNull()
  })
  it('refuses a different owner and a different commit', async () => {
    expect((await post(approve, { ...a, approver: 'tom' })).json.code).toBe('not_owner')
    expect((await post(approve, { ...a, headSha: 'deadbee' })).json.code).toBe('stale_approval')
    expect((await getStore().task('t-rounding'))!.merged_at).toBeNull()
  })
  it('lets only the owner decline, once', async () => {
    expect((await post(reject, { taskId: 't-ratelimit', approver: 'asha' })).status).toBe(403)
    expect((await post(reject, { taskId: 't-ratelimit', approver: 'tom', reason: 'Wrong limit' })).status).toBe(200)
    expect((await post(approve, { taskId: 't-ratelimit', approver: 'tom', headSha: 'a91f3c2' })).json.code).toBe('already_decided')
  })
  it('lists handbacks without decided ones', async () => {
    await post(approve, a)
    const ids = (await call(handbacks, 'GET', undefined, {}, ASHA)).json.handbacks.map((h: any) => h.id)
    expect(ids).not.toContain('t-rounding'); expect(ids).toContain('t-sigcheck')
  })
})

describe('ledger chain', () => {
  it('verifies, and breaks when a row is edited', async () => {
    await post(approve, { taskId: 't-rounding', approver: 'asha', headSha: 'c3e7b10' })
    await post(approve, { taskId: 't-sigcheck', approver: 'asha', headSha: 'b4c9a77' })
    await post(reject, { taskId: 't-ratelimit', approver: 'tom', reason: 'x' })
    const rows = await getStore().allLedger()
    expect(rows.length).toBeGreaterThan(2)
    expect(verifyChain(rows).ok).toBe(true)
    rows[2].what = 'Edited by hand'
    expect(verifyChain(rows)).toEqual({ ok: false, brokenAt: rows[2].seq })
  })
})

describe('gemini', () => {
  const ok = (t: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] }), { status: 200 })
  it('rotates to the next key on 429 and never leaks keys', async () => {
    process.env.GEMINI_KEY_1 = 'SECRET-ONE'; process.env.GEMINI_KEY_2 = 'SECRET-TWO'
    const used: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: any) => { used.push(init.headers['x-goog-api-key']); return used.length === 1 ? new Response('{}', { status: 429 }) : ok('Nothing merged.') }))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await post(chat, { message: 'status?' })
    expect(r.status).toBe(200); expect(r.json.reply).toBe('Nothing merged.')
    expect(used).toEqual(['SECRET-ONE', 'SECRET-TWO'])
    expect(JSON.stringify(r.json)).not.toMatch(/SECRET/)
    vi.unstubAllGlobals(); spy.mockRestore()
  })
  it('falls back to the plain template when every key is limited, without a key in the output', async () => {
    process.env.GEMINI_KEY_1 = 'SECRET-ONE'; process.env.GEMINI_KEY_2 = 'SECRET-TWO'
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 429 })))
    const r = await post(chat, { message: 'hi' })
    expect(r.status).toBe(200); expect(r.json.source).toBe('template'); expect(JSON.stringify(r.json)).not.toMatch(/SECRET/)
    vi.unstubAllGlobals()
  })
})

describe('one ledger chain per team', () => {
  it('each team verifies on its own; a tampered row shows red for its own team only', async () => {
    const { appendLedger, verifyChainFor } = await import('../api/_lib/ledger')
    const st = getStore()
    for (const [t, w] of [['team-a', 'a1'], ['team-b', 'b1'], ['team-a', 'a2'], ['team-b', 'b2'], ['team-a', 'a3']] as const) await appendLedger(st, { who: w, what: w, allowed_by: 'x', model: 'none', kind: 'manual', project_id: t })
    const rows = await st.allLedger()
    const a = rows.filter(r => r.project_id === 'team-a'), b = rows.filter(r => r.project_id === 'team-b')
    expect(a[0].prev_hash).toBe('0'.repeat(64)); expect(b[0].prev_hash).toBe('0'.repeat(64)) // each team starts its own chain
    expect(a[1].prev_hash).toBe(a[0].hash)
    expect(verifyChain(rows).ok).toBe(true)
    expect(rows.map(r => r.seq)).toEqual(rows.map((_, i) => i + 1)) // seq is still one counter
    const bad = rows.map(r => (r.who === 'a2' ? { ...r, what: 'edited' } : r))
    expect(verifyChainFor(bad, 'team-a')).toEqual({ ok: false, brokenAt: a[1].seq })
    expect(verifyChainFor(bad, 'team-b')).toEqual({ ok: true, brokenAt: null })
    expect(verifyChain(bad).ok).toBe(false)
  })
  it('simultaneous writes from two teams never fork a chain', async () => {
    const { appendLedger } = await import('../api/_lib/ledger')
    const st = getStore()
    await Promise.all(Array.from({ length: 12 }, (_, i) => appendLedger(st, { who: 'w', what: 'n' + i, allowed_by: 'x', model: 'none', kind: 'manual', project_id: i % 2 ? 'team-a' : 'team-b' })))
    expect(verifyChain(await st.allLedger()).ok).toBe(true)
  })
})
