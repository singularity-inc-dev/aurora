import { describe, expect, it } from 'vitest'
import { sample } from '../preview/sample'
import { allGraph, extent, jobGraph, wire, type Graph } from '../src/next/graph'
import type { Job } from '../src/next/types'

const names = { person: (p: string) => p, agent: (id: string | null) => { const a = sample.agents.find(x => x.id === id); return a && { name: a.owner, owner: a.owner, tool: a.tool } } }
const one = (j: Job, connected = true) => jobGraph(j, sample, names, undefined, 'main', connected), get = (id: string) => sample.jobs.find(j => j.id === id)!
const sound = (g: Graph) => {
  const ids = new Set(g.nodes.map(n => n.id)); expect(ids.size).toBe(g.nodes.length); expect(new Set(g.edges.map(e => e.id)).size).toBe(g.edges.length)
  for (const e of g.edges) { expect(ids.has(e.a) && ids.has(e.b), e.id).toBe(true); expect(wire(g.nodes.find(n => n.id === e.a)!, g.nodes.find(n => n.id === e.b)!, e).d).not.toMatch(/NaN|undefined/) }
  for (const o of g.order) expect(ids.has(o), o).toBe(true); expect(ids.has(g.now)).toBe(true); expect(Object.values(extent(g)).every(Number.isFinite)).toBe(true)
  for (let i = 0; i < g.nodes.length; i++) for (let k = i + 1; k < g.nodes.length; k++) { const a = g.nodes[i], b = g.nodes[k]; expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `${a.id} lies on ${b.id}`).toBe(false) }
}
describe('the workflow drawing', () => {
  it('is whole and nothing overlaps, for every job in every state', () => { for (const j of sample.jobs) for (const state of ['draft', 'queued', 'working', 'ready', 'stuck', 'approved', 'declined'] as const) sound(one({ ...j, state })) })
  it('goes on in a new row after three steps', () => { const j = get('limit'), steps = [0, 1, 2, 3, 4, 5, 6].map(i => ({ ...j.steps[0], id: 'x' + i })), g = one({ ...j, steps }); sound(g); expect(g.bands.map(b => b.label)).toEqual(['Agree', 'Build', 'Build, further', 'Build, further', 'Prove and decide']) })
  it('stands where the work stands', () => { expect(one(get('reset')).now).toBe('go'); expect(one(get('limit')).now).toMatch(/^s-/); expect(one(get('search')).now).toBe('you'); expect(one({ ...get('search'), state: 'approved' }).now).toBe('ledger') })
  it('shows a step that was sent back', () => { expect(one(get('limit')).edges.find(e => e.kind === 'back')?.label).toBe('sent back once') })
  it('does not say merged when GitHub is not connected', () => { const n = (c: boolean) => one({ ...get('search'), state: 'approved' }, c).nodes.find(x => x.id === 'merge')!; expect(n(true).label).toBe('Merged'); expect(n(false).label).toBe('Approved'); expect(n(false).out[0].t).toContain('yourself') })
  it('draws every job of a project once, with what waits for what', () => { const mine = sample.jobs.filter(j => j.project === 'first'), g = allGraph(mine, { ...sample, jobs: mine }, names, 'main'); sound(g); expect(g.nodes.filter(n => n.job).length).toBe(mine.length); expect(g.edges.some(e => e.near)).toBe(true) })
})
