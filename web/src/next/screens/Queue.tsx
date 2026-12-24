import { useMemo } from 'react'
import { clock, clockAfter, creditsOf, hm, minutesOf, planOf, when, type Clash, type Slot } from '../plan'
import { go, usePerson, useStore } from '../store'
import Hardy from '../Hardy'
import { Do, Face, Faces, Head, I, JOB_WORD, Panel, Tag, useAgent } from '../ui'

/** The time line: used on the Queue page and, smaller, on Home. */
export function Line({ slots }: { slots: Slot[] }) {
  const { data } = useStore(), person = usePerson(), start = clock(new Date())
  const span = Math.max(30, ...slots.map(s => s.end)), step = span > 1200 ? 240 : span > 600 ? 120 : 60, end = Math.ceil(span / step) * step, ticks = Array.from({ length: end / step + 1 }, (_, i) => i * step), x = (m: number) => (m / end) * 100 + '%'
  return (
    <div className="q-chart">
      <div className="q-row axis"><span /><div className="q-axis">{ticks.slice(0, -1).map(t => <span key={t} style={{ left: x(t) }}>{t ? clockAfter(start, t) : 'Now'}</span>)}</div></div>
      {slots.map(s => { const j = data.jobs.find(q => q.id === s.id)!; return (
        <a key={s.id} className="q-row" href={'#' + (j.state === 'draft' ? 'review-' : 'job-') + j.id}>
          <span className="q-who"><Face who={j.owner} /><span style={{ minWidth: 0 }}><b>{j.title}</b><Tag s={j.state}>{JOB_WORD[j.state]}</Tag></span></span>
          <span className="q-lane"><span className="grid" aria-hidden="true">{ticks.map(t => <i key={t} style={{ left: x(t) }} />)}</span><span className={'q-bar ' + j.state} style={{ left: x(s.start), width: x(s.end - s.start) }} title={`${person(j.owner).name}, ${hm(minutesOf(j))}`}>{hm(minutesOf(j))}</span></span>
        </a>) })}
    </div>)
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** Jobs that hand themselves over again. They are set on the job's own page. */
function Repeats() {
  const { data, act } = useStore(), person = usePerson(); if (!data.repeats.length) return null
  return <Panel title="Repeats by itself" flush><ul className="n-rows">{data.repeats.map(r => <li key={r.id}><Face who={r.owner} size={28} /><span className="grow"><b>{r.title}</b><span className="cap">{r.days.length === 7 ? 'Every day' : r.days.join() === '1,2,3,4,5' ? 'Monday to Friday' : r.days.map(d => DAYS[d]).join(', ')} at {r.time}. {r.on ? `Next ${when(r.next)}` : 'Paused'}{r.skipped ? `. Skipped last time: ${r.skipped}` : ''}</span></span>{r.owner === data.me ? <><Do className="n-btn sm" run={() => act.repeat({ repeat: r.id, on: !r.on })}>{r.on ? 'Pause' : 'Switch on'}</Do><Do className="n-btn sm quiet" ask="Press again" run={() => act.repeat({ repeat: r.id, remove: true })}>Remove</Do></> : <span className="cap">{person(r.owner).name}</span>}</li>)}</ul></Panel>
}

export default function Queue() {
  const { data, act } = useStore(), person = usePerson(), agent = useAgent()
  const plan = useMemo(() => planOf(data.jobs, data.areas), [data.jobs, data.areas]), job = (id: string) => data.jobs.find(j => j.id === id)!
  const head = <Head title="Queue" sub="Hardy sorts the order."><button className="n-btn go" onClick={() => go('handover')}>{I.plus} Hand over</button></Head>
  if (!plan.ok) return <>{head}<div className="n-panel n-pb" style={{ paddingTop: 20 }}><p className="n-say bad">These jobs wait on each other in a circle, so none of them can start: {plan.cycle.map(c => `"${job(c).title}"`).join(', ')}.</p><p style={{ margin: '16px 0' }}>Take one of yours out of the queue, or change its files, and the others start.</p>{plan.cycle.map(job).filter(j => j.owner === data.me && j.state === 'queued').map(j => <Do key={j.id} run={() => act.stop(j.id)}>Take out "{j.title}"</Do>)}</div></>
  if (plan.slots.length === 0) return <>{head}<div className="n-panel n-empty"><Hardy mood="sleep" size={96} /><b>The queue is empty.</b>Hand something over before you log off.<br /><button className="n-btn" onClick={() => go('handover')}>Hand over</button></div><Repeats /></>
  const why = (c: Clash) => { const a = job(c.first), b = job(c.second), n = person(a.owner).name; return c.why === 'reads' ? <>"{b.title}" uses <code>{c.on}</code>, which "{a.title}" changes. Going second means it is built on the finished version.</>
    : <>Both change <code>{c.on}</code>. {c.why === 'area_owner' ? `${n} owns that part of the code, so ${n}'s job goes first.` : c.why === 'swap' ? `${person(b.owner).name} agreed to let it go first.` : c.why === 'started' ? 'It has already started.' : `${n} handed over first.`} The second job starts from the first one's finished work.</> }
  return (<>
    {head}
    <Panel title="From now on" side={<span>All done by about {clockAfter(clock(new Date()), Math.max(...plan.slots.map(s => s.end)))}</span>} flush><Line slots={plan.slots} /></Panel>
    <div className="n-grid g-32">
      <Panel title="Clashes Hardy sorted out">
        {plan.clashes.length === 0 ? <p className="cap">None. Every job touches different files.</p> :
          <div className="n-col" style={{ gap: 26 }}>{plan.clashes.map(c => { const a = job(c.first), b = job(c.second); return (
            <div key={a.id + b.id}>
              <div className="q-clash"><div className="q-side"><Face who={a.owner} /><span><b>{a.title}</b><span className="cap">{person(a.owner).name}, goes first</span></span></div>{I.hand}<div className="q-side"><Face who={b.owner} /><span><b>{b.title}</b><span className="cap">{person(b.owner).name}, goes next</span></span></div></div>
              <p style={{ marginTop: 12 }}>{why(c)}</p>
              <div style={{ marginTop: 12 }}>{a.swap?.by === b.id ? (a.owner === data.me ? <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><span>{a.swap.from} asks to go first.</span><Do className="n-btn sm" run={() => act.answerSwap(a.id, true)}>Let them</Do><Do className="n-btn sm quiet" run={() => act.answerSwap(a.id, false)}>No</Do></div> : <span className="cap">{person(a.owner).name} has been asked. The order stays until they say yes.</span>)
                : b.owner === data.me && b.state === 'queued' && a.state === 'queued' && c.why !== 'reads' ? <Do className="n-btn sm" run={() => act.swap(b.id, a.id)}>{a.owner === data.me ? 'Let this one go first' : `Ask ${person(a.owner).name} to swap`}</Do> : null}</div>
            </div>) })}</div>}
      </Panel>
      <Panel title="Who is on it" flush><ul className="n-rows">{plan.slots.map(s => { const j = job(s.id); return (
        <li key={s.id}><Faces ids={[...new Set(j.steps.map(p => agent(p.agent)?.owner ?? '').filter(Boolean)), 'hardy']} /><span className="grow"><b style={{ fontWeight: 500 }}>{j.title}</b><span className="cap num">{creditsOf(j)} credits expected</span></span>
          {j.owner === data.me && j.state === 'queued' && <Do className="n-btn sm" run={() => act.stop(j.id)}>Take out</Do>}</li>) })}</ul></Panel>
    </div><Repeats />
  </>)
}
