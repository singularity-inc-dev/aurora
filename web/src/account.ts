import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import { getSession, setSession, useSession } from './auth'
import { TICK_EVENT } from './useTick'
import { CHANGED_EVENT } from './onboarding'

/** The code that was emailed when the team was created, so the next screen can ask for it straight away. Lives in memory only. */
let pending: { challengeId: string; sentTo?: string } | null = null
export const setPendingChallenge = (c: typeof pending) => { pending = c }
export const hasPendingChallenge = () => !!pending
export const takePendingChallenge = () => { const c = pending; pending = null; return c }

export type Me = { name: string; role: 'admin' | 'member'; email: string | null; emailVerified: boolean; mailOn: boolean }
/** The one sentence used everywhere email is missing. */
export const EMAIL_OFF = 'Email is not switched on for this Aurora server yet.'
export const ME_EVENT = 'aurora:me'
/** The signed-in person as the database has them right now. A role changed by someone else shows up here, and the saved session follows it. */
export function useMe(): Me | null {
  const s = useSession(), [me, setMe] = useState<Me | null>(null)
  const load = useCallback(async () => {
    if (!getSession()) { setMe(null); return }
    const r = await api<Me>('/team?action=me')
    if (!r.ok) return
    setMe(r.data)
    const cur = getSession()
    if (cur && cur.role !== r.data.role) setSession({ ...cur, role: r.data.role })
  }, [])
  useEffect(() => { setMe(null); if (s) load() }, [s?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { for (const e of [TICK_EVENT, CHANGED_EVENT, ME_EVENT]) window.addEventListener(e, load); return () => { for (const e of [TICK_EVENT, CHANGED_EVENT, ME_EVENT]) window.removeEventListener(e, load) } }, [load])
  return me
}
export const refreshMe = () => window.dispatchEvent(new Event(ME_EVENT))
export const plain = (r: { down: boolean; message: string }) => (r.down ? 'The server could not be reached. Try again in a moment.' : r.message)
