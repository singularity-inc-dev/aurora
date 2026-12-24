import type { Data, Job } from './types'
import type { Stop } from './motion'

/** The way every handover goes, worked out from the job itself. The small bar, the big picture and the ring all read this. */
export interface Stage { id: string; kind: 'words' | 'plan' | 'step' | 'proof' | 'you'; label: string; state: Stop['state']; step?: Job['steps'][number] }
export function stagesOf(j: Job): Stage[] {
  const going = ['working', 'ready', 'approved', 'declined', 'stuck'].includes(j.state), at = j.steps.findIndex(s => s.state !== 'done'), decided = j.state === 'approved' || j.state === 'declined'
  return [
    { id: 'words', kind: 'words', label: 'Your words', state: 'done' },
    { id: 'plan', kind: 'plan', label: j.state === 'draft' ? 'Your go' : j.state === 'queued' ? 'In line' : 'Plan', state: going ? 'done' : 'now' },
    ...j.steps.map((s, i): Stage => ({ id: s.id, kind: 'step', label: s.title, step: s, state: s.state === 'done' ? 'done' : j.state === 'stuck' && i === at ? 'bad' : j.state === 'working' && i === at ? 'now' : 'wait' })),
    { id: 'proof', kind: 'proof', label: 'Proof', state: j.state === 'ready' || decided ? (j.checks.some(c => c.state === 'fail') ? 'bad' : 'done') : 'wait' },
    { id: 'you', kind: 'you', label: j.state === 'approved' ? 'Merged' : j.state === 'declined' ? 'Declined' : 'Your yes', state: decided ? 'done' : j.state === 'ready' ? 'now' : 'wait' },
  ]
}
export function ringOf(j: Job): Stop[] {
  const s = stagesOf(j), steps = s.filter(x => x.kind === 'step'), st = (id: string) => s.find(x => x.id === id)!.state
  return [{ id: 'read', label: 'Agree', state: st('plan') }, { id: 'build', label: 'Build', state: steps.every(x => x.state === 'done') ? 'done' : steps.find(x => x.state === 'now' || x.state === 'bad')?.state ?? 'wait' }, { id: 'check', label: 'Prove', state: st('proof') }, { id: 'you', label: 'Decide', state: st('you') }]
}
/** What is worth watching, most urgent first: your own running ones, then what waits for you, then the rest. */
export const watched = (all: Data) => { const o = { working: 0, stuck: 1, ready: 2, queued: 3 } as Record<string, number>; return all.jobs.filter(j => j.state in o).sort((a, b) => Number(b.owner === all.me) - Number(a.owner === all.me) || o[a.state] - o[b.state] || a.claimedAt - b.claimedAt) }
export const modelName = (all: Pick<Data, 'models'>, id: string | null | undefined, tool?: string) => (id && id !== 'auto' ? all.models.find(m => m.id === id)?.name ?? id : tool === 'Codex' ? "Codex's own model" : 'Auto')
