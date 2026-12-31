import { describe, expect, it } from 'vitest'
import { acts, dayOf, guiding, headline, waiting } from '../src/next/hardy'
import type { Data } from '../src/next/types'

const step = (id: string, state: string, tries = 1) => ({ id, title: 'Step ' + id, agent: 'x', minutes: 20, state, tries, files: [] })
const job = (id: string, state: string, steps: object[], writes: string[], claimedAt: number, reads: string[] = []) => ({ id, title: 'Job ' + id, owner: 'a', state, steps, writes, reads, claimedAt, yields: [], lane: 'p|' })
const row = (seq: number, min: number, what: string, who = 'Hardy') => ({ seq, at: new Date(Date.now() - min * 6e4).toISOString(), who, what, proof: 'abc' })
const d = { agents: [{ id: 'x', state: 'working' }], areas: [], live: [], jobs: [job('1', 'working', [step('a', 'done'), step('b', 'working', 2)], ['src/a'], 1), job('2', 'queued', [step('a', 'waiting')], ['src/a'], 2), job('3', 'queued', [step('a', 'waiting')], ['src/b'], 3), job('4', 'approved', [step('a', 'done')], ['src/a'], 0)],
  ledger: [row(5, 5, 'Took step 1 of 2 of "Job 1" at abc: tests pass'), row(4, 20, 'Sent back step 1 of "Job 1": tests fail'), row(3, 40, 'Handed over "Job 1"', 'Ana'), row(2, 3000, 'Finished "Job 4": 2 checks passed')] } as unknown as Data

describe("Hardy's page", () => {
  it('shows where every running job is, from its own steps', () => { const [g] = guiding(d); expect(guiding(d)).toHaveLength(1); expect([g.n, g.of, g.tries, g.doing]).toEqual([2, 2, 2, 'building']) })
  it('says so when the computer of an agent sleeps', () => expect(guiding({ ...d, agents: [{ id: 'x', state: 'offline' }] } as unknown as Data)[0].doing).toBe('asleep'))
  it('says which job another one is kept away from, and on which file', () => { const w = waiting(d); expect(w.map(x => [x.job.id, x.for.map(j => j.id), x.on])).toEqual([['2', ['1'], 'src/a'], ['3', [], '']]) })
  it('knows a job that only reads what another one changes', () => { const j = [d.jobs[0], { ...d.jobs[1], writes: ['docs'], reads: ['src/a'] }] as Data['jobs'], [w] = waiting({ ...d, jobs: j }); expect([w.on, w.reads]).toEqual(['src/a', true]); expect(waiting(d)[0].reads).toBe(false) })
  it('lists only what Hardy did, with the job it belongs to', () => { const a = acts(d); expect(a.map(x => [x.kind, x.job?.id])).toEqual([['check', '1'], ['back', '1'], ['done', '4']]) })
  it('the day holds the last 24 hours and nothing older', () => { const day = dayOf(acts(d)); expect(day).toHaveLength(48); expect(day.reduce((n, x) => n + x.n, 0)).toBe(2); expect(day[47]).toEqual({ n: 2, no: 1 }) })
  it('never claims work when there is none', () => { expect(headline([], [], 0)).toBe('Hardy is free'); expect(headline(guiding(d), waiting(d), 0)).toBe('Hardy is guiding one job') })
})
