import { describe, expect, it } from 'vitest'
import { acts, dayOf, guiding, headline, waiting } from '../src/next/hardy'
import { ROOM, along, centre, layout, project, replayOf, settle, sitesOf, wayOf, type Site } from '../src/next/site'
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

describe("Hardy's ground", () => {
  it('has one site for each open job, with a floor for each step, and says what is true about it', () => {
    const { sites, more } = sitesOf({ ...d, people: [{ id: 'a', name: 'Ana' }], agents: [{ id: 'x', owner: 'a', tool: 'Codex', state: 'working' }] } as unknown as Data)
    expect(more).toBe(0); expect(sites.map(s => [s.id, s.kind, s.done, s.floors, s.from])).toEqual([['1', 'build', 1, 2, null], ['2', 'wait', 0, 1, '1'], ['3', 'wait', 0, 1, null]])
    expect(sites[0].say).toContain("step 2 of 2, \"Step b\" to Ana's Codex. This is try 2."); expect(sites[1].say).toContain('changes src/a, and "Job 1" is changing that now')
  })
  it('nothing leaves the picture and no two sites share a place, on every width', () => {
    for (const w of [330, 390, 700, 1100, 1500]) for (let n = 0; n <= ROOM; n++) { const g = layout(n, w); expect(new Set(g.at.map(String)).size).toBe(n)
      for (const p of [...g.at, ...g.roads.flat()]) { const [x, y] = project(centre(g), p[0], p[1]); expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(w); expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(g.h) } }
  })
  it('a job that is kept back stands beside the one it waits for', () => {
    const s = (id: string, from: string | null = null) => ({ id, from }) as Site
    expect(settle([s('a'), s('b'), s('c'), s('d'), s('e'), s('f', 'a')]).findIndex(x => x.id === 'f')).toBe(4); expect(settle([s('a'), s('b'), s('c'), s('f', 'a')], true)[2].id).toBe('f')
  })
  it('Hardy walks from where he is to where he goes, over main', () => { const g = layout(4, 1100), way = wayOf(g, 0, 3); for (const [k, p] of [[0, way[0]], [1, way[way.length - 1]]] as const) { const q = along(way, k); expect(q[0]).toBeCloseTo(p[0]); expect(q[1]).toBeCloseTo(p[1]) } expect(way.some(([x, y]) => x === 0 && y === 0)).toBe(true); expect(wayOf(g, 2, 2)).toHaveLength(1) })
  it('the replay holds the last 24 hours, oldest first', () => expect(replayOf(acts(d)).map(a => a.seq)).toEqual([4, 5]))
})
