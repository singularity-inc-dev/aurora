import { useEffect } from 'react'
import { api } from './api'
import { useSession } from './auth'

export const TICK_EVENT = 'aurora:tick'
/**
 * Hardy's tick does real work on the server (it moves handovers forward, enforces caps and time-outs, and hands finished work back).
 * While someone is signed in the app calls it every 30 seconds, then tells the screens to reload. It shows nothing on screen.
 */
export function useTick() {
  const s = useSession()
  useEffect(() => {
    if (!s) return
    let stop = false
    const run = async () => {
      const r = await api<{ report: { actions: unknown[] } }>('/tick', { method: 'POST', body: {} }, 25000)
      if (!stop && r.ok) window.dispatchEvent(new Event(TICK_EVENT))
    }
    run(); const id = setInterval(run, 30_000)
    return () => { stop = true; clearInterval(id) }
  }, [s?.token]) // eslint-disable-line react-hooks/exhaustive-deps
}
