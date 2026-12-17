import type { Task } from './types.js'

/** The six setup steps. A step is done only when the real thing exists; the two optional ones can also be skipped on purpose. */
export const STEP_IDS = ['team', 'repo', 'people', 'task', 'handover', 'review'] as const
export type StepId = (typeof STEP_IDS)[number]
export interface StepState { id: StepId; done: boolean; skipped: boolean; optional: boolean }

export function onboardingSteps(i: { repoLinked: boolean; skipped: string[]; memberCount: number; tasks: Pick<Task, 'status' | 'outcome'>[] }) {
  const sk = (id: string) => i.skipped.includes(id)
  const done: Record<StepId, boolean> = {
    team: true,                                                   // the team exists, or nobody could be asking
    repo: i.repoLinked,
    people: i.memberCount > 1,
    task: i.tasks.length > 0,
    handover: i.tasks.some(t => t.status !== 'proposed'),
    review: i.tasks.some(t => t.outcome === 'accepted' || t.outcome === 'rejected'),
  }
  const steps: StepState[] = STEP_IDS.map(id => ({ id, done: done[id], skipped: !done[id] && (id === 'repo' || id === 'people') && sk(id), optional: id === 'repo' || id === 'people' }))
  const next = steps.find(s => !s.done && !s.skipped)
  return { steps, current: next ? steps.indexOf(next) + 1 : null, total: steps.length, complete: !next }
}
