import { useEffect, useRef, useState, type RefObject } from 'react'
import { useStore } from './store'
import type { Here, Live } from './types'

const EVERY_MS = 2500, ALONE_MS = 10_000
/** While a shared page is open: says where this person points, and learns who else is here and what agents are writing. Quiet in a hidden tab. */
export function usePresence(page: string, stage: RefObject<HTMLElement | null>) {
  const { data, act, project } = useStore(), [now, setNow] = useState<{ here: Here[]; live: Live[] }>({ here: data.here, live: data.live }), at = useRef<{ x: number | null; y: number | null }>({ x: null, y: null })
  const runs = useRef(false); runs.current = data.jobs.some(j => j.state === 'working')
  useEffect(() => {
    const el = stage.current; let on = true, busy = true
    const move = (e: PointerEvent) => { const r = el!.getBoundingClientRect(); at.current = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / Math.max(1, r.height) } }, out = () => { at.current = { x: null, y: null } }
    el?.addEventListener('pointermove', move); el?.addEventListener('pointerleave', out)
    const tell = async () => { if (document.hidden) return; const r = await act.here({ page, ...at.current }); if (on && r) { setNow(r); busy = r.here.length > 0 || r.live.length > 0 } }
    // Fast only while there is something to follow: another person here, or an agent that writes.
    let id: ReturnType<typeof setTimeout>; const again = async () => { await tell(); if (on) id = setTimeout(again, busy || runs.current ? EVERY_MS : ALONE_MS) }; void again()
    return () => { on = false; clearTimeout(id); el?.removeEventListener('pointermove', move); el?.removeEventListener('pointerleave', out); void act.here({ page, bye: true }) }
  }, [page, project.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const jobs = new Set(data.jobs.map(j => j.id))
  return { here: now.here.filter(h => h.project === project.id), live: now.live.filter(l => jobs.has(l.job)) }
}
