import { planOf } from './plan'
import type { Data, Job, Step } from './types'

/** What Hardy does now, what waits for him and what he did. Worked out from the real jobs and the ledger, never made up. */
export interface Guiding { job: Job; step: Step; n: number; of: number; doing: 'building' | 'testing' | 'waiting' | 'asleep'; part: number; tries: number }
export interface Waiting { job: Job; for: Job[]; on: string; /** it only reads what the other one changes */ reads: boolean }
export type Did = 'check' | 'back' | 'done' | 'stop' | 'answer'
export interface Act { seq: number; at: string; kind: Did; text: string; job: Job | null; proof: string }

export function guiding(d: Data): Guiding[] {
  return d.jobs.filter(j => j.state === 'working').map(job => {
    const done = job.steps.filter(s => s.state === 'done').length, step = job.steps.find(s => s.state === 'working') ?? job.steps.find(s => s.state !== 'done') ?? job.steps[job.steps.length - 1], a = d.agents.find(x => x.id === step?.agent), l = d.live.find(x => x.job === job.id)
    return { job, step, n: Math.min(done + 1, job.steps.length), of: job.steps.length, doing: l ? l.doing : a && ['offline', 'new'].includes(a.state) ? 'asleep' as const : 'building' as const, part: job.steps.length ? Math.min(1, (done + 0.5) / job.steps.length) : 0, tries: step?.tries ?? 0 }
  }).filter(g => !!g.step)
}
const meets = (a: string, b: string) => a === b || a.startsWith(b + '/') || b.startsWith(a + '/')
/** Jobs in line, and the job each one is kept away from because both change the same files. */
export function waiting(d: Data): Waiting[] {
  const p = planOf(d.jobs, d.areas), by = new Map(d.jobs.map(j => [j.id, j]))
  return d.jobs.filter(j => j.state === 'queued').map(job => { const c = p.clashes.filter(x => x.second === job.id && by.get(x.first)?.state !== 'draft'); return { job, for: [...new Set(c.map(x => x.first))].flatMap(id => by.get(id) ?? []), on: c[0]?.on ?? '', reads: !!c[0] && !job.writes.some(p => meets(p, c[0].on)) } })
}
const kindOf = (what: string): Did => (/^Took step/.test(what) ? 'check' : /^Sent back/.test(what) ? 'back' : /^(Finished|Handed back)/.test(what) ? 'done' : /^(Stopped|Ended|Did not|Locked|Branch moved|Refused)/.test(what) ? 'stop' : 'answer')
export function acts(d: Data): Act[] {
  return d.ledger.filter(r => r.who === 'Hardy').map(r => { const t = /"([^"]+)"/.exec(r.what)?.[1]; return { seq: r.seq, at: r.at, kind: kindOf(r.what), text: r.what, job: (t && d.jobs.find(j => j.title === t)) || null, proof: r.proof } })
}
/** The line at the top of his page. */
export function headline(g: Guiding[], w: Waiting[], ready: number): string {
  const n = (k: number, one: string, many: string) => `${k === 1 ? one : `${k} ${many}`}`
  if (g.length) return `Hardy is guiding ${n(g.length, 'one job', 'jobs')}`
  if (ready) return `Hardy is done. ${n(ready, 'One job waits', 'jobs wait')} for your yes`
  if (w.length) return `Hardy has ${n(w.length, 'one job', 'jobs')} in line`
  return 'Hardy is free'
}
/** The last 24 hours in half hours, oldest first: how much he did, and how much of it was a no. */
export function dayOf(l: Act[], now = Date.now()): Array<{ n: number; no: number }> {
  const out = Array.from({ length: 48 }, () => ({ n: 0, no: 0 }))
  for (const a of l) { const i = 47 - Math.floor((now - Date.parse(a.at)) / 18e5); if (i >= 0 && i < 48) { out[i].n++; if (a.kind === 'back' || a.kind === 'stop') out[i].no++ } }
  return out
}
