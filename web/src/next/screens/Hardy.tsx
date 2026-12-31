import { useMemo, useState } from 'react'
import Logo from '../../components/Logo'
import { NeedsList, useNeeds } from '../Top'
import { acts, dayOf, guiding, headline, waiting, type Act, type Did, type Guiding } from '../hardy'
import { Light, grain, soft } from '../light'
import { clock, hm, minutesOf, until, when } from '../plan'
import { go, usePerson, useStore } from '../store'
import { Face, I, Panel, Pick, useAgent } from '../ui'

const SAY: Record<Guiding['doing'], string> = { building: 'Building', testing: 'Running its tests', waiting: 'Waiting', asleep: 'Computer asleep' }
const DID: Record<Did, [string, string]> = { check: ['Checked a step', 'ok'], back: ['Sent it back', 'warn'], done: ['Finished a job', 'ok'], stop: ['Stopped it', 'warn'], answer: ['Answered', ''] }

/** One stream of light from Hardy to every job he guides. It is as bright as the job is far, and amber when the job cannot go on. */
function Streams({ g }: { g: Guiding[] }) {
  const n = g.length
  return <Light className="hd-st" draw={({ u, v, c, r, t }) => {
    let best = 0, amber = false
    for (let i = 0; i < n; i++) { const to = (i + 0.5) / n, y = 0.5 + (to - 0.5) * soft(u * 1.15), d = Math.abs(v - y) * n / 0.2; if (d > 1.4 && n > 1) continue; const dd = n > 1 ? d : Math.abs(v - y) / 0.09; if (dd > 1.4) continue
      const wave = Math.sin((u - t * 0.4 + i * 0.27) * 16) * 0.5 + 0.5, lit = soft(1.4 - dd) * (0.28 + 0.3 * g[i].part + 0.42 * wave) * (0.72 + 0.28 * grain(c, r)); if (lit > best) { best = lit; amber = g[i].doing === 'asleep' } }
    return amber ? [best, 'a'] : best
  }} />
}
function Live({ g }: { g: Guiding[] }) {
  const agent = useAgent(), person = usePerson()
  return <div className="hd-live"><div className="hd-me"><Logo size={60} /><b>Hardy</b></div><Streams g={g} /><ul>{g.map(x => { const a = agent(x.step.agent), off = x.doing === 'asleep'; return (
    <li key={x.job.id}><Face who={a?.owner ?? x.job.owner} size={34} /><div><a href={'#job-' + x.job.id}><b>{x.job.title}</b></a><p>{a?.name ?? 'No agent'}, step {x.n} of {x.of}: {x.step.title}</p><p className={off ? 'warn' : 'nx'}>{off ? `Goes on when ${person(a?.owner ?? x.job.owner).name}'s computer is back.` : x.doing === 'testing' ? 'Hardy checks the result next.' : x.n < x.of ? 'Hardy checks this step, then gives out the next one.' : 'Hardy checks this step, then brings the proof.'}</p></div><span className="hd-t"><span className={'n-tag ' + (off ? 'warn' : 'live')}>{SAY[x.doing]}</span><span className="cap num">{x.tries > 1 ? `Try ${x.tries}, ` : ''}{hm(minutesOf(x.job))} left</span></span></li>) })}</ul></div>
}
/** The last 24 hours, one column for each half hour. */
function Day({ l }: { l: Act[] }) {
  const d = dayOf(l), max = Math.max(3, ...d.map(x => x.n)), n = d.reduce((k, x) => k + x.n, 0), from = Date.now() - 864e5
  return <div className="hd-day"><Light h={63} move={false} label={`${n} things in the last 24 hours`} draw={({ u, v, c, r, cols }) => { const x = u * 48, i = Math.min(47, Math.floor(x)), f = x - i; if (cols > 144 && f > 0.78) return 0; const q = d[i], up = 1 - v; if (up > Math.max(0.12, q.n / max)) return 0; if (!q.n) return 0.12; return up <= (q.no / max) ? [0.85, 'a'] : 0.5 + 0.45 * grain(c, r) }} /><div className="cap num">{[0, 6, 12, 18].map(h => <span key={h}>{clock(new Date(from + h * 36e5))}</span>)}<span>Now</span></div></div>
}

const SHOW = 12
/** Hardy's own page: what he does now, what comes next, what waits for you and what he has done. */
export default function HardyPage() {
  const { all, act } = useStore(), n = useNeeds(), [span, setSpan] = useState<'day' | 'week' | 'all'>('day'), [more, setMore] = useState(false)
  const g = guiding(all), w = waiting(all), did = useMemo(() => acts(all), [all]), ready = all.jobs.filter(j => j.state === 'ready').length, next = all.repeats.filter(r => r.on).sort((a, b) => a.next.localeCompare(b.next))
  const since = span === 'all' ? 0 : Date.now() - (span === 'day' ? 1 : 7) * 864e5, mine = did.filter(a => Date.parse(a.at) >= since), count = (k: Did) => mine.filter(a => a.kind === k).length, shown = more ? mine : mine.slice(0, SHOW), asleep = g.filter(x => x.doing === 'asleep').length
  const sub = g.length ? [asleep ? `${asleep} ${asleep === 1 ? 'waits' : 'wait'} for a computer.` : 'All of them are moving.', w.length ? `${w.length} more in line.` : '', ready ? `${ready} ${ready === 1 ? 'waits' : 'wait'} for a yes.` : ''].filter(Boolean).join(' ') : 'He plans jobs, gives out the steps, checks every result and keeps agents out of the same files.'
  return (<>
    <section className="n-panel hd"><header><div><h1>{headline(g, w, ready)}</h1><p>{sub}</p></div><div className="n-head-act"><button className="n-btn" onClick={() => go('home')}>Ask Hardy</button></div></header>
      {g.length ? <Live g={g} /> : <div className="hd-idle"><Logo size={60} /><Light h={42} draw={({ u, v, c, r, t }) => { const y = 0.5 + 0.16 * Math.sin(u * 7 + t * 0.7), dd = Math.abs(v - y) / 0.2; return dd > 1 ? 0 : (1 - dd) * (0.35 + 0.3 * grain(c, r)) }} /></div>}</section>
    <div className="n-grid g-2">
      <Panel title="Up next" icon={I.queue} sub={w.length ? `${w.length} in line` : 'The line is empty'} side={<a className="n-btn sm" href="#queue">Open the queue</a>} flush>{w.length + next.length === 0 ? <div className="n-empty"><b>Nothing is planned.</b>Hand something over, or let a job repeat.</div> : <ul className="n-rows">{w.map(x => <li key={x.job.id}><Face who={x.job.owner} /><span className="grow"><a href={'#job-' + x.job.id}><b>{x.job.title}</b></a><span className="cap">{x.for.length ? <>After "{x.for[0].title}"{x.for.length > 1 ? ` and ${x.for.length - 1} more` : ''}. {x.reads ? 'It reads' : 'Both change'} <code>{x.on || 'the same files'}</code>.</> : 'Starts when its agent is free.'}</span></span></li>)}{next.slice(0, 3).map(r => <li key={r.id}><span className="n-pi">{I.again}</span><span className="grow"><a href="#schedule"><b>{r.title}</b></a><span className="cap">Starts by itself {until(r.next)}.</span></span></li>)}</ul>}</Panel>
      <Panel title="Needs you" icon={I.bell} sub={n.total ? `${n.total} to answer` : 'All answered'} flush>{n.total ? <NeedsList n={n} act={act} /> : <div className="n-empty"><b>Nothing waits for you.</b>Finished work and questions land here.</div>}</Panel></div>
    <Panel title="What Hardy did" icon={I.ledger} sub="Straight from the ledger" side={<Pick label="How far back" value={span} set={v => { setSpan(v); setMore(false) }} items={[['day', '24 hours'], ['week', '7 days'], ['all', 'All']]} />}>
      <dl className="hd-n"><div><dd className="num">{count('check')}</dd><dt>steps checked</dt></div><div><dd className="num">{count('done')}</dd><dt>jobs finished</dt></div><div className={count('back') ? 'a' : ''}><dd className="num">{count('back')}</dd><dt>sent back</dt></div><div><dd className="num">{w.filter(x => x.for.length).length}</dd><dt>kept apart now</dt></div></dl>
      {span === 'day' && <Day l={did} />}
      {mine.length === 0 ? <p className="cap hd-0">{span === 'day' ? 'Nothing in the last 24 hours.' : 'Nothing yet. His first check shows up here.'}</p> : <ol className="hd-log">{shown.map(a => <li key={a.seq}><time className="num" dateTime={a.at}>{when(a.at)}</time><span className={'n-tag ' + DID[a.kind][1]}>{DID[a.kind][0]}</span><span className="w">{a.job ? <a href={'#job-' + a.job.id}>{a.text}</a> : a.text}</span></li>)}</ol>}
      {mine.length > SHOW && <button type="button" className="n-btn sm" onClick={() => setMore(!more)}>{more ? 'Show less' : `Show all ${mine.length}`}</button>}</Panel>
  </>)
}
