import { useEffect, useState } from 'react'
import { Dropdown } from '../../components/Dropdown'
import { useStore } from '../store'
import { Do } from '../ui'
import type { Job } from '../types'

export const TIMES: Array<[number, string]> = [[2, '2 hours'], [4, '4 hours'], [8, '8 hours'], [16, 'By the morning (16 h)'], [84, 'Over the weekend (3.5 days)'], [336, 'Up to 2 weeks']]
export const timeWord = (h: number) => TIMES.find(t => t[0] === h)?.[1] ?? `${h} hours`
export function TimePick({ id, value, set }: { id: string; value: number; set: (h: number) => void }) {
  const list = TIMES.some(t => t[0] === value) ? TIMES : [[value, `${value} hours`] as [number, string], ...TIMES]
  return <Dropdown id={id} label="Time limit" value={String(value)} onChange={v => set(Number(v))} options={list.map(([h, label]) => ({ value: String(h), label }))} />
}
export function CreditBox({ id, value, save }: { id: string; value: number; save: (n: number) => Promise<boolean> | void }) {
  const [t, setT] = useState(String(value)); useEffect(() => setT(String(value)), [value])
  const done = async () => { const n = Number(t); if (n === value) return; if (!(n >= 10) || (await save(n)) === false) setT(String(value)) }
  return <input id={id} className="n-in num" inputMode="numeric" value={t} onChange={e => setT(e.target.value.replace(/\D/g, '').slice(0, 5))} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void done() } }} />
}
/** New limits for a job that is waiting, running or stopped. */
export function Limits({ job, done }: { job: Job; done: () => void }) {
  const { act } = useStore(), least = job.agentSpent >= job.cap ? job.agentSpent + 300 : job.cap, [h, setH] = useState(job.hours), [c, setC] = useState(String(least))
  return (
    <div className="lm"><div><label htmlFor={'lt' + job.id}>Time limit</label><TimePick id={'lt' + job.id} value={h} set={setH} /></div>
      <div><label htmlFor={'lc' + job.id}>Credit limit</label><input id={'lc' + job.id} className="n-in num" inputMode="numeric" value={c} onChange={e => setC(e.target.value.replace(/\D/g, '').slice(0, 5))} /></div>
      <Do className="n-btn go" disabled={!(Number(c) >= 10)} run={async () => { if (await act.limits(job.id, { hours: h, capCredits: Number(c) })) done() }}>Save</Do><button type="button" className="n-btn quiet" onClick={done}>Cancel</button></div>)
}
