import { useEffect, useState } from 'react'
import { api, hhmm } from '../api'
import { useSession } from '../auth'

export const TICK_EVENT = 'aurora:tick'
/** Calls Hardy's tick every 30 seconds while an owner is signed in, and tells screens to reload when it ran. */
export default function TickStatus() {
  const s = useSession()
  const [last, setLast] = useState<{ at: string; n: number } | null>(null)
  const [down, setDown] = useState(false)
  useEffect(() => {
    if (!s) return
    let stop = false
    const run = async () => {
      const r = await api<{ report: { actions: unknown[] } }>('/tick', { method: 'POST', body: {} }, 25000)
      if (stop) return
      if (r.ok) { setDown(false); setLast({ at: new Date().toISOString(), n: r.data.report.actions.length }); window.dispatchEvent(new Event(TICK_EVENT)) } else if (r.down) setDown(true)
    }
    run(); const id = setInterval(run, 30_000)
    return () => { stop = true; clearInterval(id) }
  }, [s?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  return <span style={{ marginLeft: 'auto' }}>{down ? 'Tick offline' : last ? `Tick ${hhmm(last.at)} · ${last.n} change${last.n === 1 ? '' : 's'}` : s ? 'Tick starting…' : 'Sign in to run ticks'}</span>
}
