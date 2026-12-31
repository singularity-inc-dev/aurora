import type { Data, Job } from './types'
import { guiding, waiting, type Act } from './hardy'

/**
 * Hardy's ground, seen from above at a slant. In the middle stands main, where merged work ends up. Every open job is a site around it:
 * one floor for each step, finished floors solid, the floor in work going up. Hardy walks the roads between them.
 * This file is the geometry and the words. The drawing is in screens/HardyGround.tsx.
 */
export type SiteKind = 'build' | 'test' | 'sleep' | 'wait' | 'ready' | 'stuck'
export interface Site { id: string; job: Job; kind: SiteKind; floors: number; done: number; /** the site this one is kept away from */ from: string | null; say: string; where: string }
export const ROOM = 8
export type P = readonly [x: number, y: number]
/** Where the sites stand on a wide screen, as parts of its width and height. */
const WIDE4: P[] = [[0.2, 0.29], [0.8, 0.29], [0.2, 0.775], [0.8, 0.775]], WIDE8: P[] = [[0.125, 0.285], [0.875, 0.285], [0.125, 0.775], [0.875, 0.775], [0.365, 0.285], [0.635, 0.775], [0.635, 0.285], [0.365, 0.775]]

const names = (d: Data, agent: string | null) => { const a = d.agents.find(x => x.id === agent); return a ? (a.owner === d.me ? `your ${a.tool}` : `${d.people.find(p => p.id === a.owner)?.name ?? 'someone'}'s ${a.tool}`) : 'its agent' }
/** Every open job as a site, the running ones first, each with what Hardy has to say about it. */
export function sitesOf(d: Data): { sites: Site[]; more: number } {
  const base = (job: Job) => ({ id: job.id, job, floors: Math.max(1, job.steps.length), done: job.steps.filter(s => s.state === 'done').length, from: null as string | null, where: job.writes[0] ?? '' }), out: Site[] = []
  for (const g of guiding(d)) { const who = names(d, g.step.agent), step = `step ${g.n} of ${g.of}, "${g.step.title}"`
    out.push({ ...base(g.job), kind: g.doing === 'asleep' ? 'sleep' : g.doing === 'testing' ? 'test' : 'build', say: g.doing === 'asleep' ? `I gave ${step} to ${who}, but that computer is asleep. The job goes on by itself when it wakes up.` : g.doing === 'testing' ? `${who[0].toUpperCase() + who.slice(1)} is running the tests for ${step}. I check the result next.` : `I gave ${step} to ${who}.${g.tries > 1 ? ` This is try ${g.tries}.` : ''} When it comes back, I check the tests and the files.` }) }
  for (const j of d.jobs.filter(j => j.state === 'stuck')) out.push({ ...base(j), kind: 'stuck', say: j.stopped ? 'This one was stopped. The finished steps are kept, and it can go on from here.' : `This one is stuck. ${j.why ?? ''} It needs a person.`.replace('  ', ' ') })
  for (const j of d.jobs.filter(j => j.state === 'ready')) { const n = (s: string) => j.checks.filter(c => c.state === s).length; out.push({ ...base(j), kind: 'ready', say: `This one stands. ${n('pass')} checks passed${n('you') ? `, ${n('you')} for a person to judge` : ''}. It goes into main when it gets a yes.` }) }
  for (const w of waiting(d)) out.push({ ...base(w.job), kind: 'wait', from: w.for[0]?.id ?? null, say: w.for.length ? `I keep this one back. It ${w.reads ? 'reads' : 'changes'} ${w.on || 'the same files'}, and "${w.for[0].title}" is changing that now. It starts when that one is in.` : 'This one is next. I start it when its agent is free.' })
  return { sites: out.slice(0, ROOM), more: Math.max(0, out.length - ROOM) }
}
/** A job that is kept back stands next to the one it waits for. */
export function settle(s: Site[], phone = false): Site[] {
  const out = [...s], slot: P[] = phone ? s.map((_, i) => [i % 2, Math.floor(i / 2)]) : s.length <= 4 ? WIDE4 : WIDE8, tied = new Set(s.flatMap(x => (x.from ? [x.id, x.from] : [])))
  for (const w of s.filter(x => x.from)) { const f = out.findIndex(x => x.id === w.from), i = out.indexOf(w); if (f < 0) continue
    const far = (k: number) => Math.hypot((slot[k][0] - slot[f][0]) * 1.9, slot[k][1] - slot[f][1]), best = out.map((_, k) => k).filter(k => k === i || !tied.has(out[k].id)).sort((a, b) => far(a) - far(b))[0]
    ;[out[i], out[best]] = [out[best], out[i]] }
  return out
}
/** Where Hardy goes by himself, round and round. */
export const roundOf = (s: Site[]) => s.map(x => x.id)
/** The last 24 hours, oldest first, to be walked through again. */
export const replayOf = (l: Act[], now = Date.now()) => l.filter(a => now - Date.parse(a.at) < 864e5).sort((a, b) => a.seq - b.seq)

// ---- geometry. One tile is `a` pixels to the side and half of that down.
export interface Ground { w: number; h: number; a: number; main: P; at: P[]; roads: P[][] }
/** Half a site, in tiles. */
export const HALF = 3
export const project = (g: Pick<Ground, 'w' | 'a'> & { cy: number }, x: number, y: number, z = 0): P => [g.w / 2 + (x - y) * g.a, g.cy + ((x + y) * g.a) / 2 - z * g.a]
export const centre = (g: Ground) => ({ w: g.w, a: g.a, cy: g.main[1] })
const tile = (px: number, py: number, w: number, cy: number, a: number): P => { const d = (px - w / 2) / a, s = (2 * (py - cy)) / a; return [Math.round((s + d) / 2), Math.round((s - d) / 2)] }
/** Two straight legs along the tiles. The one that stays clear of the other sites and their names wins. */
function road(to: P, others: P[], a: number): P[] {
  const walk = (mid: P) => { const out: P[] = [], leg = (p: P, q: P) => { const n = Math.max(1, Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1])); for (let i = 0; i < n; i++) out.push([p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n]) }; leg([0, 0], mid); leg(mid, to); out.push(to); return out }
  const bad = (r: P[]) => r.reduce((n, [x, y]) => n + others.filter(([ox, oy]) => { const dx = Math.abs(x - y - (ox - oy)) * a, dy = ((x + y - ox - oy) * a) / 2; return dx < 92 && dy > -110 && dy < 86 }).length, 0)
  const r1 = walk([to[0], 0]), r2 = walk([0, to[1]]); return bad(r1) <= bad(r2) ? r1 : r2
}
export function layout(n: number, w: number): Ground {
  if (w < 640) { // a phone: main on top, the sites below it two by two
    const a = 9, rows = Math.ceil(n / 2), main: P = [w / 2, 118], at = Array.from({ length: n }, (_, i) => tile(w * (i % 2 ? 0.74 : 0.26), 118 + 186 * (Math.floor(i / 2) + 1), w, 118, a))
    return { w, h: 118 + 186 * rows + 96, a, main, at, roads: at.map(([x, y]) => { const m = (x + y) / 2, n = Math.max(1, Math.round(m)), down: P[] = Array.from({ length: n + 1 }, (_, i) => [(m * i) / n, (m * i) / n]); return [...down, ...Array.from({ length: 6 }, (_, i): P => [m + ((x - m) * (i + 1)) / 6, m + ((y - m) * (i + 1)) / 6])] }) } // one road down the middle, and a short way to each side
  }
  const a = w < 900 ? 10.5 : 13, h = w < 900 ? 530 : 580, cy = h * 0.51, at = (n <= 4 ? WIDE4 : WIDE8).slice(0, n).map(([x, y]) => tile(x * w, y * h, w, cy, a))
  return { w, h, a, main: [w / 2, cy], at, roads: at.map((p, i) => road(p, at.filter((_, k) => k !== i), a)) }
}
/** The way from one place to another: back to main, then out again. -1 is main itself. */
export function wayOf(g: Ground, from: number, to: number): P[] {
  const end = (i: number): P => (i < 0 ? [HALF, -HALF] : [g.at[i][0] + HALF, g.at[i][1] - HALF]), back = from < 0 ? [] : [...g.roads[from]].reverse(), out = to < 0 ? [] : g.roads[to]
  return from === to ? [end(to)] : [end(from), ...back, ...out, end(to)]
}
/** The point at part `k` (0 to 1) of a way, by length. */
export function along(way: P[], k: number): P {
  if (way.length < 2) return way[0]; const l = way.slice(1).map((p, i) => Math.hypot(p[0] - way[i][0], p[1] - way[i][1])), all = l.reduce((x, y) => x + y, 0); let left = Math.max(0, Math.min(1, k)) * all
  for (let i = 0; i < l.length; i++) { if (left <= l[i] && l[i] > 0) { const f = left / l[i]; return [way[i][0] + (way[i + 1][0] - way[i][0]) * f, way[i][1] + (way[i + 1][1] - way[i][1]) * f] } left -= l[i] }
  return way[way.length - 1]
}
