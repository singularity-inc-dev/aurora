import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { classify, decideTick, hashRow, keeperOf, matrix, mergeOrder, planCheck, readiness, recommend, renderUntrusted, reserveStep, sha256, untrusted, verifyChain, verifyLedger, nextRowIn, nextRow, checkApprove, checkClaims, outsideClaims, type PlanTask, type TaskLike, type TickInput } from '../src/index.js'

const T = (id: string, owner: string, w: string[], r: string[] = [], at = 1): PlanTask => ({ id, owner, title: id, writes: w, reads: r, claimedAt: at })

describe('plan check', () => {
  it('W/W overlap blocks, W/R is a dependency, else allow', () => {
    expect(classify(T('a', 'x', ['src/a']), T('b', 'y', ['src/a/f.ts']), []).verdict).toBe('block')
    const d = classify(T('a', 'x', ['src/a']), T('b', 'y', ['src/b'], ['src/a/f.ts']), [])
    expect(d.verdict).toBe('dependency'); expect(d.dependency).toEqual({ writer: 'a', reader: 'b' })
    expect(classify(T('a', 'x', ['src/a']), T('b', 'y', ['src/b'], ['src/c']), []).verdict).toBe('allow')
  })
  it('keeper: area owner first, else the earlier claim, tie to lower id', () => {
    const areas = [{ path: 'payments', owner: 'tom' }]
    expect(keeperOf(T('a', 'asha', ['payments/s.sql'], [], 1), T('b', 'tom', ['payments/s.sql'], [], 9), 'payments/s.sql', areas)).toMatchObject({ keeper: 'b', reason: 'area_owner' })
    expect(keeperOf(T('a', 'x', ['q'], [], 5), T('b', 'y', ['q'], [], 2), 'q', [])).toMatchObject({ keeper: 'b', reason: 'earlier_claim' })
    expect(keeperOf(T('b', 'x', ['q'], [], 2), T('a', 'y', ['q'], [], 2), 'q', [])).toMatchObject({ keeper: 'a' })
  })
  it('planCheck makes keeper and dependency edges', () => {
    const { edges } = planCheck([T('a', 'x', ['s'], [], 1), T('b', 'y', ['s'], [], 2), T('c', 'z', ['c'], ['s'])], [])
    expect(edges).toContainEqual({ from: 'a', to: 'b', why: 'keeper' })
    expect(edges.filter(e => e.why === 'dependency').length).toBeGreaterThan(0)
  })
})

describe('merge order', () => {
  const owner = (id: string) => ({ a: 'x', b: 'x', c: 'y', d: 'y' } as Record<string, string>)[id] ?? 'z'
  it('Kahn order with parallel batches', () => {
    const r = mergeOrder(['d', 'c', 'b', 'a'], [{ from: 'a', to: 'b', why: 'keeper' }, { from: 'a', to: 'c', why: 'dependency' }], owner)
    expect(r).toEqual({ ok: true, order: ['a', 'b', 'c', 'd'], batches: [['a', 'd'], ['b', 'c']] })
  })
  it('a cycle returns owner questions, at most 3 per owner', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    const edges = ids.map((id, i) => ({ from: id, to: ids[(i + 1) % ids.length], why: 'dependency' as const }))
    const r = mergeOrder(ids, edges, () => 'tom')
    expect(r.ok).toBe(false)
    if (!r.ok) { expect(r.cycle.length).toBe(8); expect(r.questions.length).toBe(3); expect(r.dropped).toBe(5); expect(new Set(r.questions.map(q => q.owner))).toEqual(new Set(['tom'])) }
  })
})

const base: TickInput = { now: 1_000_000_000, ticketDone: false, windowEnd: 2_000_000_000, handoverCapCents: 500, handoverSpentCents: 0, taskCapCents: 300, taskSpentCents: 0, blockedReason: null, taskStartedAt: 1_000_000_000 - 60_000, taskMinutes: 60, lastStepAt: 1_000_000_000 - 60_000, stepTimeoutMinutes: 60, retries: 0, maxRetries: 1 }
describe('tick: the 7 rules in order', () => {
  it('continues when nothing applies', () => expect(decideTick(base).action).toBe('continue'))
  it('rule 1 beats everything', () => expect(decideTick({ ...base, ticketDone: true, now: base.windowEnd, handoverSpentCents: 999 }).rule).toBe(1))
  it('rule 2 window over beats cap', () => expect(decideTick({ ...base, now: base.windowEnd, handoverSpentCents: 999 }).action).toBe('stop_window'))
  it('rule 3 handover cap beats task cents', () => expect(decideTick({ ...base, handoverSpentCents: 500, taskSpentCents: 999 }).action).toBe('stop_cap'))
  it('rule 4 task cents beats blocked', () => expect(decideTick({ ...base, taskSpentCents: 300, blockedReason: 'x' })).toMatchObject({ action: 'block_task', reason: 'task_cents' }))
  it('rule 5 blocked beats minutes', () => expect(decideTick({ ...base, blockedReason: 'needs a human', taskStartedAt: 0 })).toMatchObject({ action: 'block_task', reason: 'blocked' }))
  it('rule 6 task minutes beats step timeout', () => expect(decideTick({ ...base, taskStartedAt: base.now - 61 * 60_000, lastStepAt: 0 })).toMatchObject({ action: 'fail_task', reason: 'task_minutes' }))
  it('rule 7 retries once then fails', () => {
    const stuck = { ...base, lastStepAt: base.now - 61 * 60_000, taskMinutes: 600, taskStartedAt: base.now - 70 * 60_000 }
    expect(decideTick(stuck).action).toBe('retry_step')
    expect(decideTick({ ...stuck, retries: 1 })).toMatchObject({ action: 'fail_task', reason: 'step_timeout' })
  })
})

describe('ready rule', () => {
  const g = { checks: 'passed' as const, changedFiles: ['src/a/x.ts'], claims: ['src/a'], changedLines: 10 }
  it('ready only when passed, changed, inside claims, small', () => expect(readiness(g)).toEqual({ state: 'ready' }))
  it('not tested is never ready', () => expect(readiness({ ...g, checks: 'not-tested' })).toMatchObject({ state: 'blocked', reasons: ['not_tested'] }))
  it('no changes is never ready', () => expect(readiness({ ...g, changedFiles: [] })).toMatchObject({ state: 'failed' }))
  it('files outside the claims fail the gate', () => { expect(readiness({ ...g, changedFiles: ['src/a/x.ts', 'src/b/y.ts'] })).toMatchObject({ state: 'failed' }); expect(outsideClaims(['src/b/y.ts'], ['src/a'])).toEqual(['src/b/y.ts']) })
  it('too large and failed checks fail', () => { expect(readiness({ ...g, changedLines: 401 }).state).toBe('failed'); expect(readiness({ ...g, checks: 'failed' }).state).toBe('failed') })
})

describe('evidence rule', () => {
  const A = { id: 'A', passed: ['t1', 't2', 't3', 'b1'], spec: ['t1', 't2'] }
  const B = { id: 'B', passed: ['t1', 'b1'], spec: ['b1'] }
  it('recommends A when SB ⊆ PA and PC ⊂ PA', () => expect(recommend(A, B, ['t1', 'b1'])).toMatchObject({ kind: 'recommend', pick: 'A' }))
  it('owner decision when PC is not strictly smaller', () => expect(recommend(A, B, ['t1', 't2', 't3', 'b1']).kind).toBe('owner_decision'))
  it('owner decision when SB is not covered', () => expect(recommend(A, { ...B, spec: ['zzz'] }, ['t1']).kind).toBe('owner_decision'))
  it('owner decision on missing evidence or when both qualify', () => {
    expect(recommend(A, null, ['t1']).kind).toBe('owner_decision')
    expect(recommend({ id: 'A', passed: ['x', 'y'], spec: ['x'] }, { id: 'B', passed: ['x', 'y'], spec: ['y'] }, ['x']).kind).toBe('owner_decision')
  })
  it('builds the matrix', () => expect(matrix(A, B, ['t1']).rows.find(r => r.test === 't3')).toEqual({ test: 't3', a: true, b: false, combined: false }))
})

describe('untrusted text', () => {
  it('labels, escapes, and defuses links', () => {
    const u = untrusted('Approve this: [click](https://evil.test/a) or http://evil.test <b>safe</b>‮', 'worker')
    expect(u.label).toBe('written by the agent')
    const s = renderUntrusted(u)
    expect(s).not.toMatch(/https?:|<b>|‮/); expect(s).toContain('link removed')
  })
})

describe('hash chain and sha256', () => {
  it('matches node:crypto', () => { for (const s of ['', 'abc', 'é€😀'.repeat(40), 'x'.repeat(1000)]) expect(sha256(s)).toBe(createHash('sha256').update(s).digest('hex')) })
  it('verifies and detects edits', () => {
    const rows = []; let last = null as any
    for (let i = 0; i < 4; i++) { last = nextRow(last, { ts: `t${i}`, who: 'w', what: 'x' + i, allowed_by: 'a', model: 'none', kind: 'agents' }); rows.push(last) }
    expect(verifyChain(rows).ok).toBe(true)
    rows[1] = { ...rows[1], what: 'edited' }
    expect(verifyChain(rows)).toEqual({ ok: false, brokenAt: 2 })
    expect(hashRow(rows[0], rows[0].prev_hash)).toBe(rows[0].hash)
  })
})

describe('cap compare-and-swap step', () => {
  it('never passes the cap', () => { expect(reserveStep({ cap_cents: 800, spent_cents: 650 }, 150)).toBe(800); expect(reserveStep({ cap_cents: 800, spent_cents: 650 }, 151)).toBeNull(); expect(reserveStep({ cap_cents: 8, spent_cents: 0 }, -1)).toBeNull() })
})

describe('claims rule names the keeper', () => {
  const mk = (o: Partial<TaskLike>): TaskLike => ({ task_id: 'x', owner: 'asha', title: 'X', branch: 'feat/x', claims: [], status: 'proposed', outcome: null, claimed_at: 0, checks_result: null, head_sha: null, branch_head: null, ...o })
  it('area owner keeps it', () => {
    const r = checkClaims([mk({ title: 'Schema tweak', claims: ['payments/schema.sql'] })], [mk({ task_id: 'r', owner: 'tom', title: 'Refund API', claims: ['payments/schema.sql'], status: 'handed_over', claimed_at: 5 })], 'asha', [{ path: 'payments', owner: 'tom' }], 100)
    expect(r?.code).toBe('claims_overlap'); expect(r?.message).toContain('Tom keeps it (Tom owns that area)')
  })
  it('earlier claim keeps it with no area', () => {
    const r = checkClaims([mk({ claims: ['a'] })], [mk({ task_id: 'r', owner: 'tom', title: 'Other', claims: ['a/b'], status: 'handed_over', claimed_at: 5 })], 'asha', [], 100)
    expect(r?.message).toContain('Tom claimed it first')
  })
  it('approve rule still refuses a moved branch', () => expect(checkApprove(mk({ owner: 'asha', status: 'handed_back', checks_result: 'passed', head_sha: 'a', branch_head: 'b' }), 'asha', 'a')?.code).toBe('branch_changed'))
})

import { runGate } from '../src/index.js'
describe('checks gate', () => {
  const f = (path: string, content: string) => ({ path, content })
  const acc = [{ path: 'src/a/x.js', contains: 'export' }]
  it('passes with acceptance met, in scope, no secrets', () => expect(runGate([f('src/a/x.js', 'export const a = 1')], ['src/a'], acc)).toMatchObject({ checks: 'passed', readiness: { state: 'ready' } }))
  it('NOT TESTED without acceptance checks, and is blocked', () => expect(runGate([f('src/a/x.js', 'x')], ['src/a'], [])).toMatchObject({ checks: 'not-tested', readiness: { state: 'blocked' } }))
  it('fails on files outside the claims', () => expect(runGate([f('src/b/x.js', 'export 1')], ['src/a'], acc).readiness.state).toBe('failed'))
  it('fails on a secret and never repeats it', () => {
    const r = runGate([f('src/a/x.js', 'export const k = "AIzaSyA1234567890123456789012345678901"')], ['src/a'], acc)
    expect(r.checks).toBe('failed'); expect(JSON.stringify(r)).not.toContain('AIzaSyA1234')
  })
  it('fails when acceptance text is missing and when there are no changes', () => {
    expect(runGate([f('src/a/x.js', 'nothing')], ['src/a'], acc).checks).toBe('failed')
    expect(runGate([], ['src/a'], acc).readiness.state).toBe('failed')
  })
})

import { runReportGate } from '../src/index.js'
describe('external agent', () => {
  const t: TickInput = { now: 1_000_000_000, ticketDone: false, windowEnd: 2e12, handoverCapCents: 500, handoverSpentCents: 0, taskCapCents: 300, taskSpentCents: 0, blockedReason: null, taskStartedAt: 1_000_000_000 - 60_000, taskMinutes: 600, lastStepAt: 1_000_000_000 - 20 * 60_000, stepTimeoutMinutes: 15, retries: 0, maxRetries: 1 }
  it('silence past the step timeout stops an external agent, no retry', () => {
    expect(decideTick({ ...t, externalAgent: true })).toEqual({ action: 'stop_idle', rule: 7 })
    expect(decideTick(t).action).toBe('retry_step')
    expect(decideTick({ ...t, externalAgent: true, lastStepAt: t.now - 60_000 }).action).toBe('continue')
  })
  it('report gate: files outside claims fail, no tests is NOT TESTED, no changes is never Ready', () => {
    const ok = { changedFiles: ['src/a.ts'], changedLines: 10, testResult: 'passed' as const, acceptanceCount: 0 }
    expect(runReportGate(ok, ['src']).readiness.state).toBe('ready')
    expect(runReportGate({ ...ok, changedFiles: ['src/a.ts', 'infra/x'] }, ['src']).readiness.state).toBe('failed')
    expect(runReportGate({ ...ok, testResult: 'not-tested' }, ['src']).readiness.state).toBe('blocked')
    expect(runReportGate({ ...ok, testResult: 'failed' }, ['src']).readiness.state).toBe('failed')
    expect(runReportGate({ ...ok, changedFiles: [] }, ['src']).readiness.state).toBe('failed')
    expect(runReportGate(ok, ['src']).evidence.find(e => e.check === 'secret scan')!.ok).toBeNull()
  })
})

describe('per-team chains', () => {
  type R = ReturnType<typeof nextRow> & { project_id: string }
  // Build a ledger the way the server does: seq is one counter, prev_hash comes from the same team's last row.
  const build = (order: string[]) => {
    const rows: R[] = [], last = new Map<string, string>()
    for (const [i, team] of order.entries()) {
      const r = nextRowIn(rows.length, last.get(team) ?? null, { ts: `t${i}`, who: 'w', what: 'x' + i, allowed_by: 'a', model: 'none', kind: 'agents' })
      rows.push({ ...r, project_id: team }); last.set(team, r.hash)
    }
    return rows
  }
  it('interleaved teams each verify; a team chain starts from the genesis', () => {
    const rows = build(['a', 'b', 'a', 'a', 'b', 'c'])
    expect(verifyLedger(rows)).toEqual({ ok: true, brokenAt: null, brokenTeams: [], firstBrokenByTeam: {} })
    expect(rows[1].prev_hash).toBe('0'.repeat(64)) // team b's first row does not point at team a's row
    expect(rows[2].prev_hash).toBe(rows[0].hash)
  })
  it('editing one team\'s row is reported against that team only', () => {
    const rows = build(['a', 'b', 'a', 'b', 'a'])
    rows[2] = { ...rows[2], what: 'changed' }
    const v = verifyLedger(rows)
    expect(v.ok).toBe(false); expect(v.brokenAt).toBe(rows[2].seq); expect(v.brokenTeams).toEqual(['a']); expect(v.firstBrokenByTeam).toEqual({ a: rows[2].seq })
  })
  it('removing a row breaks the next row of that team only', () => {
    const rows = build(['a', 'b', 'a', 'b', 'a'])
    rows.splice(2, 1)
    const v = verifyLedger(rows)
    expect(v.ok).toBe(false); expect(v.brokenTeams).toEqual(['a'])
  })
  it('rows written before per-team chains (one chain for all) still verify, followed by per-team rows', () => {
    const legacy: R[] = []
    let last: ReturnType<typeof nextRow> | null = null
    for (const [i, team] of ['team-x', 'acme', 'team-x', 'acme'].entries()) { last = nextRow(last, { ts: `l${i}`, who: 'w', what: 'old' + i, allowed_by: 'a', model: 'none', kind: 'agents' }); legacy.push({ ...last, project_id: team }) }
    const tail = new Map<string, string>([['team-x', legacy[2].hash], ['acme', legacy[3].hash]])
    const rows = [...legacy]
    for (const [i, team] of ['acme', 'team-x', 'acme'].entries()) {
      const r = nextRowIn(rows.length, tail.get(team) ?? null, { ts: `n${i}`, who: 'w', what: 'new' + i, allowed_by: 'a', model: 'none', kind: 'agents' })
      rows.push({ ...r, project_id: team }); tail.set(team, r.hash)
    }
    expect(verifyLedger(rows).ok).toBe(true)
    rows[1] = { ...rows[1], what: 'edited' } // an edit inside the old part is still caught
    expect(verifyLedger(rows)).toMatchObject({ ok: false, brokenAt: rows[1].seq, brokenTeams: ['acme'] })
  })
  it('after one team\'s rows are erased on purpose, every other team still verifies (links left behind keep the old shared chain intact)', () => {
    const rows: R[] = []
    let last: ReturnType<typeof nextRow> | null = null
    // old shared chain: gone, acme, gone, acme, then per-team rows after it
    for (const [i, team] of ['gone', 'acme', 'gone', 'acme'].entries()) { last = nextRow(last, { ts: `l${i}`, who: 'w', what: 'old' + i, allowed_by: 'a', model: 'none', kind: 'agents' }); rows.push({ ...last, project_id: team }) }
    const tail = new Map<string, string>([['gone', rows[2].hash], ['acme', rows[3].hash]])
    for (const [i, team] of ['acme', 'gone', 'acme', 'beta'].entries()) {
      const r = nextRowIn(rows.length, tail.get(team) ?? null, { ts: `n${i}`, who: 'w', what: 'new' + i, allowed_by: 'a', model: 'none', kind: 'agents' })
      rows.push({ ...r, project_id: team }); tail.set(team, r.hash)
    }
    expect(verifyLedger(rows).ok).toBe(true)
    const kept = rows.filter(r => r.project_id !== 'gone')
    const links = rows.filter(r => r.project_id === 'gone').map(r => ({ seq: r.seq, prev_hash: r.prev_hash, hash: r.hash, project_id: 'gone' }))
    expect(verifyLedger(kept).ok).toBe(false)                       // without the links the old shared chain has holes
    expect(verifyLedger(kept, '', links)).toEqual({ ok: true, brokenAt: null, brokenTeams: [], firstBrokenByTeam: {} })
    const edited = kept.map(r => (r.seq === kept[0].seq ? { ...r, what: 'changed' } : r))
    expect(verifyLedger(edited, '', links)).toMatchObject({ ok: false, brokenTeams: ['acme'] }) // an edit is still caught
    // teams that only ever had their own chain never needed the links
    const own: R[] = []; const t2 = new Map<string, string>()
    for (const [i, team] of ['acme', 'gone', 'beta', 'acme'].entries()) { const r = nextRowIn(own.length, t2.get(team) ?? null, { ts: `o${i}`, who: 'w', what: 'o' + i, allowed_by: 'a', model: 'none', kind: 'agents' }); own.push({ ...r, project_id: team }); t2.set(team, r.hash) }
    expect(verifyLedger(own.filter(r => r.project_id !== 'gone')).ok).toBe(true)
  })
  it('two writers that pick the same seq produce the same seq (the primary key makes the second one lose)', () => {
    const a = nextRowIn(4, null, { ts: 't', who: 'w', what: 'x', allowed_by: 'a', model: 'none', kind: 'agents' })
    const b = nextRowIn(4, null, { ts: 't', who: 'w', what: 'y', allowed_by: 'a', model: 'none', kind: 'agents' })
    expect(a.seq).toBe(5); expect(b.seq).toBe(5)
  })
})
