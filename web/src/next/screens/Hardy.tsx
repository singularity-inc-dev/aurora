import { useEffect, useMemo, useRef, useState } from 'react'
import Mind from '../Hardy'
import HardyGround, { type Order } from './HardyGround'
import { NeedsList, useNeeds } from '../Top'
import { acts, dayOf, guiding, headline, waiting, type Act, type Did } from '../hardy'
import { Light, grain } from '../light'
import { clock, until, when } from '../plan'
import { replayOf, sitesOf } from '../site'
import { go, useStore } from '../store'
import { Face, I, Panel, Pick } from '../ui'

const DID: Record<Did, [string, string]> = { check: ['Checked a step', 'ok'], back: ['Sent it back', 'bad'], done: ['Finished a job', 'ok'], stop: ['Stopped it', 'bad'], answer: ['Answered', ''] }

/** The last 24 hours, one column for each half hour. The line shows where the replay is. */
function Day({ l, mark }: { l: Act[]; mark?: string }) {
  const d = dayOf(l), max = Math.max(3, ...d.map(x => x.n)), n = d.reduce((k, x) => k + x.n, 0), from = Date.now() - 864e5, at = mark ? Math.max(0, Math.min(1, (Date.parse(mark) - from) / 864e5)) : null
  return <div className="hd-day"><Light h={63} move={false} label={`${n} things in the last 24 hours`} draw={({ u, v, c, r, cols }) => { const x = u * 48, i = Math.min(47, Math.floor(x)), f = x - i; if (cols > 144 && f > 0.78) return 0; const q = d[i], up = 1 - v; if (up > Math.max(0.12, q.n / max)) return 0; if (!q.n) return 0.12; return up <= (q.no / max) ? [0.85, 'r'] : 0.5 + 0.45 * grain(c, r) }} />{at !== null && <i className="hd-mark" style={{ left: `${at * 100}%` }} />}<div className="cap num">{[0, 6, 12, 18].map(h => <span key={h}>{clock(new Date(from + h * 36e5))}</span>)}<span>Now</span></div></div>
}

const STAY = 6500, STAY_FAST = 2100, REST = '\u0000'
/** The ground, what Hardy says about the place he is at, and the day to walk through again. */
function Work({ l }: { l: Act[] }) {
  const { all } = useStore(), { sites, more } = sitesOf(all), merged = all.jobs.filter(j => j.state === 'approved').length, day = replayOf(l), ids = sites.map(s => s.id).join(REST)
  const [mode, setMode] = useState<'round' | 'stay' | 'replay'>('round'), [n, setN] = useState(0), [pick, setPick] = useState<string | null>(null), [here, setHere] = useState(''), news = useRef(l[0]?.seq ?? 0), [live, setLive] = useState<Act | null>(null)
  const round = sites.map(s => s.id), replay = mode === 'replay' ? day[n] : undefined, onMap = (a: Act) => (a.job && round.includes(a.job.id) ? a.job.id : null)
  const order: Order = live ? { key: 'live' + live.seq, to: onMap(live), what: live.kind } : replay ? { key: 'day' + replay.seq, to: onMap(replay), what: replay.kind, fast: true } : mode === 'stay' ? { key: 'pick' + (pick ?? ''), to: pick } : round.length ? { key: 'round' + n, to: round[n % round.length] } : { key: 'home', to: null }
  // Something new in the ledger: he drops his round and goes there.
  useEffect(() => { const top = l[0]; if (top && top.seq > news.current) { news.current = top.seq; if (mode !== 'replay') setLive(top) } }, [l, mode])
  // He stays a while after he has arrived, then goes on.
  useEffect(() => {
    if (here !== order.key) return
    if (live) { const t = setTimeout(() => setLive(null), 5000); return () => clearTimeout(t) }
    if (mode === 'stay' || (mode === 'round' && round.length < 1)) return
    const t = setTimeout(() => { if (mode === 'replay' && n + 1 >= day.length) { setMode('round'); setN(0) } else setN(n + 1) }, mode === 'replay' ? STAY_FAST : STAY); return () => clearTimeout(t)
  }, [here, order.key, mode, n, day.length, ids]) // eslint-disable-line react-hooks/exhaustive-deps
  const s = sites.find(x => x.id === order.to), told = live ?? replay, there = here === order.key
  const title = told ? DID[told.kind][0] : s ? s.job.title : 'main', say = told ? told.text : s ? s.say : merged ? `Everything that got a yes stands here: ${merged} ${merged === 1 ? 'job' : 'jobs'}.${sites.length ? '' : ' Hand something over and I start a new site.'}` : 'Nothing is merged yet. Hand something over and I start the first site.'
  return <div className="hw"><HardyGround sites={sites} merged={merged} order={order} onArrive={setHere} picked={there ? order.to : undefined} onPick={id => { setLive(null); setPick(id); setMode('stay') }}><ul className="hs-k"><li className="h">Hardy</li><li className="a">Your team's agents</li><li className="n">Waiting</li></ul></HardyGround>
    <div className="hw-b"><Mind size={92} live agents={s && (s.kind === 'build' || s.kind === 'test') ? 1 : 0} /><div><span className="cap num">{told ? when(told.at) : there ? 'Hardy is here' : 'Hardy is on his way'}{more ? `. ${more} more in the queue` : ''}</span><b>{title}</b><p key={order.key}>{say}</p></div>
      <div className="hw-a">{!told && s && <a className="n-btn sm" href={s.kind === 'ready' ? '#result-' + s.id : '#job-' + s.id}>{s.kind === 'ready' ? 'See the proof' : 'Open the job'}</a>}{mode === 'stay' ? <button type="button" className="n-btn sm" onClick={() => { setMode('round'); setN(Math.max(0, round.indexOf(pick ?? '')) + 1) }}>{I.play}Go on</button> : mode === 'round' && round.length > 0 && <button type="button" className="n-btn sm" onClick={() => { setPick(order.to); setMode('stay') }}>Stay here</button>}</div></div>
    <div className="hw-d"><Day l={l} mark={replay?.at} /><button type="button" className="n-btn" disabled={!day.length} onClick={() => { setLive(null); setN(0); setMode(mode === 'replay' ? 'round' : 'replay') }}>{mode === 'replay' ? I.stop : I.play}{mode === 'replay' ? `Stop, ${n + 1} of ${day.length}` : 'Replay the last 24 hours'}</button></div></div>
}

const SHOW = 12
/** Hardy's own page: the ground he works on, what comes next, what waits for you and what he has done. */
export default function HardyPage() {
  const { all, act } = useStore(), n = useNeeds(), [span, setSpan] = useState<'day' | 'week' | 'all'>('day'), [more, setMore] = useState(false)
  const g = guiding(all), w = waiting(all), did = useMemo(() => acts(all), [all]), ready = all.jobs.filter(j => j.state === 'ready').length, next = all.repeats.filter(r => r.on).sort((a, b) => a.next.localeCompare(b.next))
  const since = span === 'all' ? 0 : Date.now() - (span === 'day' ? 1 : 7) * 864e5, mine = did.filter(a => Date.parse(a.at) >= since), count = (k: Did) => mine.filter(a => a.kind === k).length, shown = more ? mine : mine.slice(0, SHOW), asleep = g.filter(x => x.doing === 'asleep').length
  const sub = g.length ? [asleep ? `${asleep} ${asleep === 1 ? 'waits' : 'wait'} for a computer.` : 'All of them are moving.', w.length ? `${w.length} more in line.` : '', ready ? `${ready} ${ready === 1 ? 'waits' : 'wait'} for a yes.` : ''].filter(Boolean).join(' ') : 'He plans jobs, gives out the steps, checks every result and keeps agents out of the same files.'
  return (<>
    <section className="n-panel hd"><header><div><h1>{headline(g, w, ready)}</h1><p>{sub}</p></div><div className="n-head-act"><button className="n-btn" onClick={() => go('home')}>Ask Hardy</button></div></header>
      <Work l={did} /></section>
    <div className="n-grid g-2">
      <Panel title="Up next" icon={I.queue} sub={w.length ? `${w.length} in line` : 'The line is empty'} side={<a className="n-btn sm" href="#queue">Open the queue</a>} flush>{w.length + next.length === 0 ? <div className="n-empty"><b>Nothing is planned.</b>Hand something over, or let a job repeat.</div> : <ul className="n-rows">{w.map(x => <li key={x.job.id}><Face who={x.job.owner} /><span className="grow"><a href={'#job-' + x.job.id}><b>{x.job.title}</b></a><span className="cap">{x.for.length ? <>After "{x.for[0].title}"{x.for.length > 1 ? ` and ${x.for.length - 1} more` : ''}. {x.reads ? 'It reads' : 'Both change'} <code>{x.on || 'the same files'}</code>.</> : 'Starts when its agent is free.'}</span></span></li>)}{next.slice(0, 3).map(r => <li key={r.id}><span className="n-pi">{I.again}</span><span className="grow"><a href="#schedule"><b>{r.title}</b></a><span className="cap">Starts by itself {until(r.next)}.</span></span></li>)}</ul>}</Panel>
      <Panel title="Needs you" icon={I.bell} sub={n.total ? `${n.total} to answer` : 'All answered'} flush>{n.total ? <NeedsList n={n} act={act} /> : <div className="n-empty"><b>Nothing waits for you.</b>Finished work and questions land here.</div>}</Panel></div>
    <Panel title="What Hardy did" icon={I.ledger} sub="Straight from the ledger" side={<Pick label="How far back" value={span} set={v => { setSpan(v); setMore(false) }} items={[['day', '24 hours'], ['week', '7 days'], ['all', 'All']]} />}>
      <dl className="hd-n"><div><dd className="num">{count('check')}</dd><dt>steps checked</dt></div><div><dd className="num">{count('done')}</dd><dt>jobs finished</dt></div><div><dd className="num">{count('back')}</dd><dt>sent back</dt></div><div><dd className="num">{w.filter(x => x.for.length).length}</dd><dt>kept apart now</dt></div></dl>
      {mine.length === 0 ? <p className="cap hd-0">{span === 'day' ? 'Nothing in the last 24 hours.' : 'Nothing yet. His first check shows up here.'}</p> : <ol className="hd-log">{shown.map(a => <li key={a.seq}><time className="num" dateTime={a.at}>{when(a.at)}</time><span className={'n-tag ' + DID[a.kind][1]}>{DID[a.kind][0]}</span><span className="w">{a.job ? <a href={'#job-' + a.job.id}>{a.text}</a> : a.text}</span></li>)}</ol>}
      {mine.length > SHOW && <button type="button" className="n-btn sm" onClick={() => setMore(!more)}>{more ? 'Show less' : `Show all ${mine.length}`}</button>}</Panel>
  </>)
}
