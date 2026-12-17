import { describe, it, expect } from 'vitest'
import { onboardingSteps } from '../api/_lib/onboarding'

const base = { repoLinked: false, skipped: [] as string[], memberCount: 1, tasks: [] as any[] }

describe('onboarding steps only complete when the real thing happened', () => {
  it('a new team is on step 2 of 6', () => {
    const r = onboardingSteps(base)
    expect(r.current).toBe(2); expect(r.total).toBe(6); expect(r.complete).toBe(false)
  })
  it('linking the repo, adding a person, writing a task, handing over and a ruling move it on in order', () => {
    expect(onboardingSteps({ ...base, repoLinked: true }).current).toBe(3)
    expect(onboardingSteps({ ...base, repoLinked: true, memberCount: 2 }).current).toBe(4)
    expect(onboardingSteps({ ...base, repoLinked: true, memberCount: 2, tasks: [{ status: 'proposed', outcome: null }] }).current).toBe(5)
    expect(onboardingSteps({ ...base, repoLinked: true, memberCount: 2, tasks: [{ status: 'handed_over', outcome: null }] }).current).toBe(6)
    const all = onboardingSteps({ ...base, repoLinked: true, memberCount: 2, tasks: [{ status: 'handed_back', outcome: 'accepted' }] })
    expect(all.complete).toBe(true); expect(all.current).toBeNull()
  })
  it('saying "skip" does not complete a step, it only moves past it, and only the two optional ones can be skipped', () => {
    const r = onboardingSteps({ ...base, skipped: ['repo', 'people'] })
    expect(r.current).toBe(4)
    expect(r.steps.find(s => s.id === 'repo')).toMatchObject({ done: false, skipped: true })
    const bad = onboardingSteps({ ...base, skipped: ['task', 'handover', 'review'] })
    expect(bad.current).toBe(2)
    expect(bad.steps.filter(s => s.skipped).length).toBe(0)
  })
  it('a task that is only a note (not handed over) never counts as handed over, and nothing counts as reviewed without a ruling', () => {
    const r = onboardingSteps({ ...base, tasks: [{ status: 'proposed', outcome: null }] })
    expect(r.steps.find(s => s.id === 'handover')!.done).toBe(false)
    expect(r.steps.find(s => s.id === 'review')!.done).toBe(false)
  })
})
