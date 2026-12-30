import { useState } from 'react'
import { Dropdown } from '../../components/Dropdown'
import { Light } from '../light'
import { when } from '../plan'
import { go, usePerson, useStore } from '../store'
import { Do, Face, Field, Form, Head, I, Panel, Pick, Tag } from '../ui'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], WEEK = [1, 2, 3, 4, 5, 6, 0]
export const saysDays = (d: number[]) => (d.length === 7 ? 'Every day' : [...d].sort().join() === '1,2,3,4,5' ? 'Monday to Friday' : WEEK.filter(x => d.includes(x)).map(x => DAYS[x]).join(', '))

/** Jobs that hand themselves over again: what runs next, what was skipped and why, and a new one from a job that already worked. */
export default function Schedule() {
  const { all, act, project } = useStore(), person = usePerson(), list = all.repeats.filter(r => r.project === project.id), can = all.jobs.filter(j => j.owner === all.me && j.project === project.id && j.state !== 'draft' && j.writes.length > 0 && !list.some(r => r.id === j.repeat || r.title === j.title))
  const [open, setOpen] = useState(false), [id, setId] = useState(''), [kind, setKind] = useState<'night' | 'week' | 'pick'>('night'), [days, setDays] = useState<number[]>([1]), [time, setTime] = useState('22:00'), pick = kind === 'night' ? [0, 1, 2, 3, 4, 5, 6] : kind === 'week' ? [1, 2, 3, 4, 5] : days
  return (<>
    <Head title="Schedule" sub={`Jobs in ${project.name} that hand themselves over.`}>{can.length > 0 && <button className="n-btn go" aria-expanded={open} onClick={() => { setOpen(!open); setId(can[0].id) }}>{I.plus} Repeat a job</button>}</Head>
    {open && can.length > 0 && <Panel title="Repeat a job" icon={I.again} sub="With the same card you already said yes to"><Form button="Put it on the schedule" disabled={!can.some(j => j.id === id) || !pick.length || !/^\d\d:\d\d$/.test(time)} extra={<button type="button" className="n-btn quiet" onClick={() => setOpen(false)}>Cancel</button>} run={async () => { if (await act.repeat({ id, days: pick, time, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }, 'It is on the schedule.')) setOpen(false) }}>
      <Field id="sj" label="Job"><Dropdown id="sj" label="Job" value={id} onChange={setId} options={can.map(j => ({ value: j.id, label: j.title }))} /></Field><Pick label="When" value={kind} set={setKind} items={[['night', 'Every day'], ['week', 'Monday to Friday'], ['pick', 'Pick days']]} />
      {kind === 'pick' && <div className="days" role="group" aria-label="Days">{WEEK.map(d => <button type="button" key={d} aria-pressed={days.includes(d)} onClick={() => setDays(days.includes(d) ? days.filter(x => x !== d) : [...days, d])}>{DAYS[d]}</button>)}</div>}
      <Field id="st" label="Time" hint="In your own time zone."><input id="st" type="time" className="n-in num" style={{ maxWidth: 150 }} value={time} onChange={e => setTime(e.target.value)} /></Field></Form></Panel>}
    {list.length === 0 ? <div className="n-panel n-empty"><b>Nothing runs by itself yet.</b>{can.length ? 'Pick a job that worked and let it run again every night.' : 'Hand a job over first. Then you can let it run again every night.'}<br />{!can.length && <button className="n-btn go" onClick={() => go('handover')}>Hand over</button>}</div> : <>
      <Panel title="A week" icon={I.again} sub="Each mark is one handover"><Light h={63} move={false} label={list.map(r => `${r.title}: ${saysDays(r.days)} at ${r.time}`).join('. ')} draw={({ u, r, cols }) => { const at = u * 7, d = Math.min(6, Math.floor(at)), hour = (at - d) * 24; if (Math.abs(at - Math.round(at)) * (cols / 7) < 0.5) return 0.3; return list.some(x => { const [h, m] = x.time.split(':').map(Number); return x.on && x.days.includes(WEEK[d]) && Math.abs(hour - h - m / 60) < 168 / cols }) ? 1 : r % 3 ? 0.08 : 0.12 }} /><div className="wk" aria-hidden="true">{WEEK.map(d => <span key={d}>{DAYS[d]}</span>)}</div></Panel>
      <Panel title="On the schedule" icon={I.queue} sub={`${list.filter(r => r.on).length} switched on`} flush><ul className="n-rows">{list.map(r => <li key={r.id}><Face who={r.owner} size={30} /><span className="grow"><b>{r.title}</b><span className="cap">{saysDays(r.days)} at {r.time}{r.on ? `. Next ${when(r.next)}` : ''}</span>{r.skipped && <span className="cap warn">Did not run last time: {r.skipped}</span>}</span><Tag s={r.on ? 'done' : 'plain'}>{r.on ? 'On' : 'Paused'}</Tag>
        {r.owner === all.me ? <><Do className="n-btn sm" run={() => act.repeat({ repeat: r.id, on: !r.on })}>{r.on ? 'Pause' : 'Switch on'}</Do><Do className="n-btn sm quiet" ask="Press again" run={() => act.repeat({ repeat: r.id, remove: true })}>Remove</Do></> : <span className="cap">{person(r.owner).name}'s</span>}</li>)}</ul></Panel></>}
  </>)
}
