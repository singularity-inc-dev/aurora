import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import ledger from '../api/ledger'
import health from '../api/health'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { appendLedger, verifyChain } from '../api/_lib/ledger'
import { nextRow } from '../api/_lib/core/index'
import { issueToken } from './fixtures'

const DIR = join(__dirname, '..', 'supabase', 'migrations')
const sql = readFileSync(join(DIR, '008_remove_demo.sql'), 'utf8')
const code = sql.split('\n').filter(l => !l.trim().startsWith('--')).join('\n').toLowerCase()

describe('migration 008 (remove the demo team) SQL lint', () => {
  it('is one transaction: begins first, commits last', () => {
    const stmts = code.split(';').map(s => s.trim()).filter(Boolean)
    expect(stmts[0]).toBe('begin'); expect(stmts[stmts.length - 1]).toBe('commit')
    expect(code.match(/\bbegin;/g)).toHaveLength(1); expect(code.match(/\bcommit;/g)).toHaveLength(1)
  })
  it('drops no table, column, schema or constraint and never truncates', () => {
    expect(code).not.toMatch(/\bdrop\s+(table|column|schema|constraint|index|policy|function)\b/)
    expect(code).not.toMatch(/\btruncate\b/); expect(code).not.toMatch(/\balter\s+table\s+\S+\s+(drop|rename)\b/)
  })
  it('every delete has a where, and every where names the demo team', () => {
    const deletes = code.match(/delete\s+from[^;]*;/g) ?? []
    expect(deletes.length).toBeGreaterThanOrEqual(6)
    for (const d of deletes) { expect(d, d).toMatch(/\bwhere\b/); expect(d, d).toContain("'demo'") }
  })
  it('counts the demo rows (select) before the first delete, and again after the last', () => {
    const firstDelete = code.indexOf('delete from'), lastDelete = code.lastIndexOf('delete from')
    const before = code.indexOf('before_rows'), insertCounts = code.indexOf('insert into demo_counts')
    expect(insertCounts).toBeGreaterThan(-1); expect(insertCounts).toBeLessThan(firstDelete); expect(before).toBeLessThan(firstDelete)
    expect(code.indexOf('update demo_counts')).toBeGreaterThan(lastDelete)
    expect(code).toMatch(/raise exception/)
    expect(code).toMatch(/select table_name, before_rows, after_rows from demo_counts/)
  })
  it('covers every table that holds team data, derived from the migrations and the store code', () => {
    // tables that got a project_id column in 004, plus tables that reference task_events (children of a task)
    const all = readdirSync(DIR).filter(f => f.endsWith('.sql')).filter(f => !f.startsWith('008') && !f.startsWith('013')).map(f => readFileSync(join(DIR, f), 'utf8').toLowerCase())
    // 013 came later: its tables hang off projects and task_events with "on delete cascade", so 008 needs nothing for them.
    expect(readFileSync(join(DIR, '013_jobs.sql'), 'utf8').match(/create table if not exists/g)!.length).toBe(3)
    const team = new Set<string>()
    for (const m of all.join('\n').matchAll(/alter table public\.(\w+)\s+add column if not exists project_id/g)) team.add(m[1])
    for (const m of all.join('\n').matchAll(/create table if not exists public\.(\w+)\s*\(([^;]*?)references public\.task_events/gs)) team.add(m[1])
    expect([...team].sort()).toEqual(['branch_commits', 'handover_notes', 'ledger', 'owner_caps', 'runs', 'task_events'])
    for (const t of team) expect(code, t).toMatch(new RegExp(`delete\\s+from\\s+public\\.${t}\\b`))
    // and the store code only reads/writes tables we know about (a new team table must be added here and to 008)
    const store = readFileSync(join(__dirname, '..', 'api', '_lib', 'store.ts'), 'utf8')
    const used = new Set([...store.matchAll(/rest(?:<[^>]*>)?\(\s*[`']([a-z_]+)[?'`]/g)].map(m => m[1]))
    const known = new Set([...team, 'projects', 'members', 'waitlist', 'team_credits', 'stripe_events', 'stripe_customers', 'ledger_erased', 'rpc', 'agents', 'job_messages', 'reports', 'space_rows', 'invites', 'refund_requests'])  // space_rows and invites go with their team, on delete cascade (014, 011); refund_requests (017) came long after 008 and stays on purpose
    for (const t of used) expect(known.has(t), `store.ts uses table ${t}: does migration 008 need it?`).toBe(true)
  })
  it('keeps only links (seq, hashes, team) of the erased ledger rows: no text', () => {
    expect(code).toMatch(/insert into public\.ledger_erased \(seq, prev_hash, hash, project_id\)\s+select seq, prev_hash, hash, project_id from public\.ledger where project_id = 'demo'/)
    expect(code).toMatch(/alter table public\.ledger_erased enable row level security/)
  })
})

/** Plays what 008 does to the in-memory store: copy the links of the "gone" team's rows aside, delete the rows. */
async function eraseTeam(team: string) {
  const st = getStore() as any
  st.er = st.l.filter((r: any) => r.project_id === team).map((r: any) => ({ seq: r.seq, prev_hash: r.prev_hash, hash: r.hash, project_id: r.project_id }))
  st.l = st.l.filter((r: any) => r.project_id !== team)
}
const ASHA_TEAM = 'team-a', BETA_TEAM = 'team-b', GONE = 'demo'
const as = (_team: string) => ({ authorization: 'Bearer ' + issueToken('asha') }) // the fixture team's admin
const callRoute = async (h: unknown, headers: Record<string, string>) => { let json: any; const res: any = { setHeader() {}, status() { return res }, json(b: unknown) { json = b }, end() {} }; await (h as any)({ method: 'GET', query: {}, headers }, res); return json }

beforeEach(() => { delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_KEY; resetStoreForTests() })

describe('the ledger chain of every remaining team after the demo rows are gone', () => {
  it('per-team chains: still verify, and new rows keep working', async () => {
    const st = getStore()
    for (const [t, w] of [[GONE, 'a'], [ASHA_TEAM, 'b'], [GONE, 'c'], [BETA_TEAM, 'd'], [ASHA_TEAM, 'e']] as const) await appendLedger(st, { who: w, what: 'x' + w, allowed_by: 'me', model: 'none', kind: 'manual', project_id: t })
    expect(verifyChain(await st.allLedger()).ok).toBe(true)
    await eraseTeam(GONE)
    expect(verifyChain(await st.allLedger(), await st.erasedLedger()).ok).toBe(true)
    await appendLedger(st, { who: 'f', what: 'after', allowed_by: 'me', model: 'none', kind: 'manual', project_id: ASHA_TEAM })
    expect(verifyChain(await st.allLedger(), await st.erasedLedger()).ok).toBe(true)
  })
  it('old shared chain (rows that link to the row before them, any team): still verifies with the links kept; fails without them', async () => {
    const st = getStore() as any
    let last: any = null
    for (const [i, t] of [GONE, ASHA_TEAM, GONE, BETA_TEAM, ASHA_TEAM, GONE, BETA_TEAM].entries()) { last = nextRow(last, { ts: 't' + i, who: 'w', what: 'old' + i, allowed_by: 'a', model: 'none', kind: 'manual' }); await st.insertLedger({ ...last, project_id: t }) }
    expect(verifyChain(await st.allLedger()).ok).toBe(true)
    await eraseTeam(GONE)
    expect(verifyChain(await st.allLedger()).ok).toBe(false)                                  // why the links are kept
    expect(verifyChain(await st.allLedger(), await st.erasedLedger()).ok).toBe(true)          // with them: intact
    // a row appended now takes a fresh seq (never one of the erased numbers) and the chain stays intact
    const row = await appendLedger(st, { who: 'n', what: 'new', allowed_by: 'me', model: 'none', kind: 'manual', project_id: BETA_TEAM })
    expect(row.seq).toBeGreaterThan(Math.max(...st.er.map((e: any) => e.seq)))
    expect(verifyChain(await st.allLedger(), await st.erasedLedger()).ok).toBe(true)
    // tampering with a surviving row is still caught
    const rows = await st.allLedger(); rows[1].what = 'edited'
    expect(verifyChain(rows, await st.erasedLedger()).ok).toBe(false)
  })
  it('a new row never reuses the number of an erased row, even when the erased row was the newest', async () => {
    const st = getStore() as any
    await appendLedger(st, { who: 'a', what: 'a', allowed_by: 'me', model: 'none', kind: 'manual', project_id: ASHA_TEAM })
    await appendLedger(st, { who: 'b', what: 'b', allowed_by: 'me', model: 'none', kind: 'manual', project_id: GONE })
    await eraseTeam(GONE)
    const row = await appendLedger(st, { who: 'c', what: 'c', allowed_by: 'me', model: 'none', kind: 'manual', project_id: ASHA_TEAM })
    expect(row.seq).toBe(3)
    expect(verifyChain(await st.allLedger(), await st.erasedLedger()).ok).toBe(true)
  })
  it('the Ledger route and /api/health read the links, so the chain line stays green', async () => {
    const st = getStore() as any
    await st.insertMember({ id: 'm-asha', project_id: 'test-team', name: 'Asha', role: 'admin', pin_hash: '00', pin_salt: '00', failed_attempts: 0, locked_until: null, created_at: 'x' })
    let last: any = null
    for (const [i, t] of [GONE, 'test-team', GONE, 'test-team'].entries()) { last = nextRow(last, { ts: 't' + i, who: 'w', what: 'old' + i, allowed_by: 'a', model: 'none', kind: 'manual' }); await st.insertLedger({ ...last, project_id: t }) }
    await eraseTeam(GONE)
    const l = await callRoute(ledger, as('test-team'))
    expect(l.chain).toEqual({ ok: true, brokenAt: null }); expect(l.rows).toHaveLength(2)
    const h = await callRoute(health, {})
    expect(h.chain.ok).toBe(true)
  })
})
