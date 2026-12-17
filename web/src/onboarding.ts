import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import { useSession } from './auth'
import { TICK_EVENT } from './useTick'

export type StepId = 'team' | 'repo' | 'people' | 'task' | 'handover' | 'review'
export type StepState = { id: StepId; done: boolean; skipped: boolean; optional: boolean }
export type Onboarding = { steps: StepState[]; current: number | null; total: number; complete: boolean }

export const STEP_TITLES: Record<StepId, string> = {
  team: 'Create your team', repo: 'Link your GitHub repo', people: 'Add teammates and their agent tool',
  task: 'Write the first task note', handover: 'Hand it over', review: 'Review the handback',
}
export const CHANGED_EVENT = 'aurora:onboarding'
/** Where the team is in the guided setup, worked out on the server from what really exists. */
export function useOnboarding() {
  const s = useSession()
  const [state, setState] = useState<Onboarding | null>(null)
  const [down, setDown] = useState(false)
  const load = useCallback(async () => {
    if (!s) return
    const r = await api<Onboarding>('/team/onboarding')
    if (r.ok) { setState(r.data); setDown(false) } else if (r.down) setDown(true)
  }, [s?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setState(null); load() }, [load])
  useEffect(() => { window.addEventListener(TICK_EVENT, load); window.addEventListener(CHANGED_EVENT, load); return () => { window.removeEventListener(TICK_EVENT, load); window.removeEventListener(CHANGED_EVENT, load) } }, [load])
  return { state, down, reload: load }
}
