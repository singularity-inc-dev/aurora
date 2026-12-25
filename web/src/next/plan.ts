import { planJobs, type Clash } from '../../api/_lib/plan'
import type { Data, Job } from './types'

export type { Clash }
export interface Slot { id: string; start: number; end: number; after: string[] }
export type Plan = { ok: true; slots: Slot[]; clashes: Clash[] } | { ok: false; cycle: string[]; clashes: Clash[] }

/** Agent time still to go. */
export const minutesOf = (j: Pick<Job, 'steps'>) => j.steps.filter(s => s.state !== 'done').reduce((n, s) => n + s.minutes, 0)
export const creditsOf = (j: Pick<Job, 'spend'>) => j.spend.reduce((n, s) => n + s.credits, 0)
export const OPEN: Job['state'][] = ['draft', 'queued', 'working']

/** The same planner the server starts jobs with (api/_lib/plan), turned into a time line. Drafts show where they would go. */
export function planOf(jobs: Job[], areas: Array<Pick<Data['areas'][number], 'path' | 'owner'>>): Plan {
  // Jobs that start from different branches never meet, so each branch is planned by itself, as on the server.
  const lanes = [...new Set(jobs.map(j => j.lane))]
  if (lanes.length > 1) { const all = lanes.map(l => planOf(jobs.filter(j => j.lane === l), areas)), bad = all.find(p => !p.ok); return bad ?? { ok: true, slots: all.flatMap(p => (p.ok ? p.slots : [])), clashes: all.flatMap(p => p.clashes) } }
  const open = jobs.filter(j => OPEN.includes(j.state)), by = new Map(open.map(j => [j.id, j]))
  const p = planJobs(open.map(j => ({ id: j.id, owner: j.owner, title: j.title, writes: j.writes, reads: j.reads, claimedAt: j.claimedAt, yields: j.yields, started: j.state === 'working' })), areas)
  if (!p.ok) return p
  const end = new Map<string, number>()
  const slots = p.order.map(id => { const after = [...new Set(p.before[id])], start = Math.max(0, ...after.map(a => end.get(a) ?? 0)), stop = start + minutesOf(by.get(id)!); end.set(id, stop); return { id, start, end: stop, after } })
  return { ok: true, slots, clashes: p.clashes }
}

export const hm = (m: number) => { const h = Math.floor(m / 60), r = Math.round(m % 60); return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min` }
/** A clock time `mins` after a start like "23:30". */
export const clockAfter = (from: string, mins: number) => {
  const [h, m] = from.split(':').map(Number), t = (h * 60 + m + Math.round(mins)) % 1440
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}
/** A moment still to come: "at 18:20", "tomorrow at 07:10", "on 28 Dec at 09:00". */
export function until(iso: string, now = new Date()) {
  const d = new Date(iso), days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000)
  return `${days <= 0 ? '' : days === 1 ? 'tomorrow ' : `on ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} `}at ${clock(d)}`
}
const two = (n: number) => String(n).padStart(2, '0')
export const clock = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`
/** "22:41" today, "Tue 22:41" this week, else "12 Dec". */
export function when(iso: string, now = new Date()) {
  const d = new Date(iso), days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000)
  if (days === 0) return clock(d)
  if (days < 0 && days > -7) return `${days === -1 ? 'tomorrow' : d.toLocaleDateString('en-GB', { weekday: 'short' })} ${clock(d)}`
  if (days > 0 && days < 7) return `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${clock(d)}`
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
