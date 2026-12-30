import { describe, expect, it } from 'vitest'
import { clockAfter, planOf } from '../src/next/plan'
import type { Job } from '../src/next/types'

const job = (id: string, owner: string, minutes: number, writes: string[], reads: string[] = [], claimedAt = 1, state: Job['state'] = 'queued') =>
  ({ id, owner, title: id, writes, reads, claimedAt, state, yields: [], spend: [], steps: [{ id: 'p', title: 'p', agent: 'a', minutes, state: 'waiting', tries: 0, files: [] }] }) as unknown as Job
const slots = (jobs: Job[], areas = [{ path: 'src/auth', owner: 'b' }]) => { const p = planOf(jobs, areas); if (!p.ok) throw new Error('cycle'); return Object.fromEntries(p.slots.map(s => [s.id, [s.start, s.end]])) }

describe('which handover goes first', () => {
  it('runs jobs on different files at the same time', () => expect(slots([job('x', 'a', 30, ['src/one']), job('y', 'b', 50, ['src/two'])])).toEqual({ x: [0, 30], y: [0, 50] }))
  it('puts the owner of the shared files first, even when the other person asked earlier', () => {
    const jobs = [job('mine', 'a', 100, ['src/auth'], [], 1), job('theirs', 'b', 60, ['src/auth/session.ts'], [], 9)]
    expect(slots(jobs)).toEqual({ theirs: [0, 60], mine: [60, 160] })
    expect(planOf(jobs, [{ path: 'src/auth', owner: 'b' }]).clashes).toEqual([{ first: 'theirs', second: 'mine', on: 'src/auth', why: 'area_owner' }])
  })
  it('puts the earlier handover first when nobody owns the files', () => expect(slots([job('late', 'a', 10, ['lib/x'], [], 5), job('early', 'b', 20, ['lib/x'], [], 2)], [])).toEqual({ early: [0, 20], late: [20, 30] }))
  it('sorts out two jobs from the same person', () => expect(slots([job('one', 'a', 10, ['lib/x'], [], 1), job('two', 'a', 10, ['lib/x'], [], 2)], [])).toEqual({ one: [0, 10], two: [10, 20] }))
  it('makes a job wait for the work it reads', () => expect(slots([job('docs', 'c', 15, ['docs'], ['src/auth']), job('code', 'b', 40, ['src/auth'])])).toEqual({ code: [0, 40], docs: [40, 55] }))
  it('says so when jobs wait on each other in a circle', () => {
    const p = planOf([job('x', 'a', 10, ['one'], ['two']), job('y', 'b', 10, ['two'], ['three']), job('z', 'c', 10, ['three'], ['one'])], [])
    expect(p.ok).toBe(false)
  })
  it('never lets a waiting job overtake one that has started, even for the owner of the files', () => expect(slots([job('mine', 'a', 100, ['src/auth'], [], 9, 'working'), job('theirs', 'b', 60, ['src/auth/session.ts'], [], 1)])).toEqual({ mine: [0, 100], theirs: [100, 160] }))
  it('follows an agreed swap', () => { const a = job('early', 'a', 10, ['lib/x'], [], 1), b = job('late', 'b', 10, ['lib/x'], [], 5); a.yields = ['late']; expect(slots([a, b], [])).toEqual({ late: [0, 10], early: [10, 20] }) })
  it('leaves finished jobs out', () => expect(slots([job('done', 'a', 10, ['lib/x'], [], 1, 'approved'), job('next', 'b', 10, ['lib/x'], [], 2)], [])).toEqual({ next: [0, 10] }))
  it('carries the clock past midnight', () => expect(clockAfter('23:30', 95)).toBe('01:05'))
})
