import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import gsap from 'gsap'
import { Dropdown } from '../../components/Dropdown'
import Mind, { WorkSign } from '../Hardy'
import { type Work } from '../motion'
import { creditsOf, hm, minutesOf, until, when } from '../plan'
import { allGraph, extent, jobGraph, wire, type Fact, type GNode, type Graph, type Icon } from '../graph'
import { ringOf, stagesOf, watched } from '../flow'
import { DotMatrix, Ring, still } from '../motion'
import { usePresence } from '../presence'
import { go, usePage, usePerson, useStore } from '../store'
import { Do, Face, Head, I, JOB_WORD, Mark, Tag, useAgent } from '../ui'
import type { Job } from '../types'

const STATE = { done: 'done', now: 'now', wait: 'still to come', bad: 'needs you' } as const
/** The stops of one job on a line. A light runs from the last finished stop to the one being worked on. */
export function MiniFlow({ job }: { job: Job }) {
  const s = stagesOf(job)
  return <ol className="fb-line" aria-label={s.map(x => `${x.label}: ${STATE[x.state]}`).join(', ')}>{s.map((x, i) => <li key={x.id} className={x.state + (x.state === 'now' && job.state !== 'working' ? ' rest' : '')} title={x.label}>{i > 0 && <i className="ln" />}<b /></li>)}</ol>
}
/** What the work sign shows for a job. */
export const workOf = (j: Job): Work => ({ draft: 'rest', queued: 'rest', working: 'work', ready: 'done', stuck: 'stuck', approved: 'done', declined: 'rest' } as const)[j.state]
export const doneOf = (j: Job) => j.steps.filter(s => s.state === 'done').length / Math.max(1, j.steps.length)
const saying = (j: Job) => { const s = stagesOf(j).find(x => x.state === 'now' || x.state === 'bad'); return j.state === 'working' ? `Step ${j.steps.indexOf(s?.step ?? j.steps[0]) + 1} of ${j.steps.length}: ${s?.label ?? ''}` : JOB_WORD[j.state] }

/** Under the top line of every page while something is on its way. One press opens the whole picture. */
export function FlowBar() {
  const { all } = useStore(), page = usePage(), list = watched(all), [at, setAt] = useState<string | null>(null), i = Math.max(0, list.findIndex(j => j.id === at)), j = list[i]
  if (!j || !/^(result|review|chat|handover)(-|\/|$)/.test(page)) return null
  const turn = (d: number) => setAt(list[(i + d + list.length) % list.length].id)
  return (
    <section className={'fb ' + j.state} aria-label="Where your handovers are">
      <a className="fb-in" href={'#flow-' + j.id} aria-label={`${j.title}. ${saying(j)}. Open the whole workflow`}><WorkSign state={workOf(j)} fill={doneOf(j)} size={30} /><span className="fb-txt"><b>{j.title}</b><span key={saying(j)}>{saying(j)}</span></span><MiniFlow job={j} />{j.state === 'working' && <span className="fb-left num">{hm(minutesOf(j))} left</span>}</a>
      {list.length > 1 && <span className="fb-more num"><button type="button" aria-label="The one before" onClick={() => turn(-1)}>{I.left}</button>{i + 1}/{list.length}<button type="button" aria-label="The next one" onClick={() => turn(1)}>{I.right}</button></span>}
      <a className="fb-open" href={'#flow-' + j.id} title="Open the whole workflow">{I.grow}<span>Expand</span></a>
    </section>)
}


const PIC: Record<Exclude<Icon, 'hardy'>, ReactNode> = { chat: I.chat, order: I.queue, go: I.hand, step: I.live, check: I.shield, proof: I.check, you: I.eye, merge: I.branch, no: I.x, ledger: I.ledger, files: I.folder, notes: I.note, rules: I.prefs, model: I.chip, agent: I.agents, report: I.report, job: I.flow, branch: I.branch, together: I.space }
const WORD = { done: 'done', now: 'working now', rest: 'waits for a person', wait: 'still to come', bad: 'needs a person' } as const

/** One box on the canvas. The words stand under it, as the line runs through the middle of the box. */
function Box({ n, i, on, pick }: { n: GNode; i: number; on: boolean; pick: () => void }) {
  const inside = n.icon === 'hardy' ? <Mind size={40} live={n.state === 'now'} /> : n.shape === 'wide' || (n.shape === 'dot' && n.who) ? <Face who={n.who ?? 'someone'} size={n.shape === 'dot' ? 30 : 34} /> : PIC[n.icon as Exclude<Icon, 'hardy'>]
  return (
    <button type="button" className={`wf-n ${n.shape} ${n.state}${n.shape === 'wide' ? ' ag' : ''}${on ? ' on' : ''}`} data-node={n.id} aria-pressed={on} aria-label={`${n.label}. ${n.sub ?? ''}. ${WORD[n.state]}`} onClick={pick} style={{ left: n.x, top: n.y, width: n.w, height: n.h, '--i': i } as CSSProperties}>
      <span className="wf-ic">{inside}{n.state === 'now' && n.shape !== 'dot' && <i className="wf-spin" />}</span>
      {n.shape === 'wide' && <span className="wf-in"><b>{n.label}</b><span className="cap">{n.sub}</span>{n.bar !== undefined && <span className="wf-bar"><i style={{ width: n.bar * 100 + '%' }} /></span>}</span>}
      {n.shape !== 'dot' && (n.state === 'done' || n.state === 'bad') && <span className="wf-mark">{n.state === 'done' ? I.check : I.x}</span>}
      {n.shape !== 'wide' && <span className="wf-cap"><b>{n.label}</b>{n.sub && <span className="cap">{n.sub}</span>}</span>}
    </button>)
}

const MIN = 0.28, MAX = 1.6, clamp = (k: number) => Math.min(MAX, Math.max(MIN, k))
/** The canvas: drag to move, pinch or Ctrl and the wheel to zoom, a press on a box to look inside. */
function Canvas({ g, id, on, pick, replay, stopReplay }: { g: Graph; id: string; on: string | null; pick: (id: string | null) => void; replay: number; stopReplay: () => void }) {
  const box = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null), view = useRef({ x: 0, y: 0, k: 1 }), eye = useRef<SVGRectElement>(null), [pct, setPct] = useState(100), [whole, setWhole] = useState(true), free = useRef(false), [upto, setUpto] = useState<number | null>(null), close = useRef(false), graph = useRef(g); graph.current = g
  const ext = useMemo(() => extent(g), [g]), at = (nid: string) => graph.current.nodes.find(n => n.id === nid)
  const paint = () => { const { x, y, k } = view.current, b = box.current; if (sheet.current) sheet.current.style.transform = `translate(${x}px,${y}px) scale(${k})`; if (b) { b.style.setProperty('--gx', x + 'px'); b.style.setProperty('--gy', y + 'px'); b.style.setProperty('--gs', 24 * k + 'px'); const e = eye.current; if (e) { e.setAttribute('x', String(-x / k)); e.setAttribute('y', String(-y / k)); e.setAttribute('width', String(b.clientWidth / k)); e.setAttribute('height', String(b.clientHeight / k)) }  setWhole(ext.x * k + x > -30 && ext.y * k + y > -30 && (ext.x + ext.w) * k + x < b.clientWidth + 30 && (ext.y + ext.h) * k + y < b.clientHeight + 30) } setPct(Math.round(k * 100)) }
  const move = (to: { x: number; y: number; k: number }, soft = true) => { gsap.killTweensOf(view.current); if (!soft || still()) { view.current = to; paint() } else gsap.to(view.current, { ...to, duration: 0.55, ease: 'power3.out', onUpdate: paint }) }
  const fitTo = () => { const b = box.current!, k = clamp(Math.min(b.clientWidth / ext.w, b.clientHeight / ext.h, 1.1)); return { k, x: (b.clientWidth - ext.w * k) / 2 - ext.x * k, y: (b.clientHeight - ext.h * k) / 2 - ext.y * k } }
  /** Puts one box in the middle, but never leaves empty space on a side where the drawing could still be seen. */
  const centre = (nid: string, k: number) => { const b = box.current!, n = at(nid) ?? graph.current.nodes[0], lim = (v: number, room: number, from: number, len: number) => (len * k <= room ? (room - len * k) / 2 - from * k : Math.min(-from * k, Math.max(room - (from + len) * k, v))); return { k, x: lim(b.clientWidth / 2 - (n.x + n.w / 2) * k, b.clientWidth, ext.x, ext.w), y: lim(b.clientHeight / 2 - (n.y + n.h / 2) * k, b.clientHeight, ext.y, ext.h) } }
  const zoom = (f: number, cx?: number, cy?: number, soft = true) => { const b = box.current!, v = view.current, px = cx ?? b.clientWidth / 2, py = cy ?? b.clientHeight / 2, k = clamp(v.k * f); free.current = true; move({ k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k }, soft) }
  // It opens where the work stands: everything at once when that can be read, else close to the box that matters now.
  const start = () => { if (close.current) return centre(graph.current.now, 1); const f = fitTo(); return f.k >= 0.5 ? f : centre(graph.current.now, 0.86) }
  useLayoutEffect(() => { free.current = false; close.current = false; move(start(), false) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!free.current) move(start()) }, [g.now, ext.w, ext.h]) // eslint-disable-line react-hooks/exhaustive-deps
  const fresh = useRef(() => {}); fresh.current = () => { if (free.current) paint(); else move(start(), false) }
  useEffect(() => { if (typeof ResizeObserver !== 'function') return; let first = true; const o = new ResizeObserver(() => { if (first) { first = false; return } fresh.current() }); o.observe(box.current!); return () => o.disconnect() }, [])
  useEffect(() => {
    const b = box.current!, down = new Map<number, { x: number; y: number }>(); let far = 0, wide = 0
    const wheel = (e: WheelEvent) => { e.preventDefault(); const r = b.getBoundingClientRect(); if (e.ctrlKey || e.metaKey) zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.005), e.clientX - r.left, e.clientY - r.top, false); else { free.current = true; const v = view.current; move({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) }, false) } }
    const pd = (e: PointerEvent) => { if ((e.target as HTMLElement).closest('.wf-tools,.wf-mini')) return; down.set(e.pointerId, { x: e.clientX, y: e.clientY }); far = 0; wide = 0 }
    const pm = (e: PointerEvent) => {
      const p = down.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y
      if (down.size === 1) { far += Math.hypot(dx, dy); if (far > 5) { if (!b.hasPointerCapture(e.pointerId)) b.setPointerCapture(e.pointerId); free.current = true; b.classList.add('drag'); const v = view.current; move({ ...v, x: v.x + dx, y: v.y + dy }, false) } }
      down.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (down.size === 2) { const [q, w] = [...down.values()], d = Math.hypot(q.x - w.x, q.y - w.y), r = b.getBoundingClientRect(); far = 99; if (wide) zoom(d / wide, (q.x + w.x) / 2 - r.left, (q.y + w.y) / 2 - r.top, false); wide = d }
    }
    const pu = (e: PointerEvent) => { down.delete(e.pointerId); wide = 0; b.classList.remove('drag') }
    const click = (e: MouseEvent) => { if (far > 5) { e.stopPropagation(); e.preventDefault(); far = 0 } else if (!(e.target as HTMLElement).closest('button,.wf-mini')) pick(null) }
    b.addEventListener('wheel', wheel, { passive: false }); b.addEventListener('pointerdown', pd); b.addEventListener('pointermove', pm); b.addEventListener('pointerup', pu); b.addEventListener('pointercancel', pu); b.addEventListener('click', click, true)
    return () => { b.removeEventListener('wheel', wheel); b.removeEventListener('pointerdown', pd); b.removeEventListener('pointermove', pm); b.removeEventListener('pointerup', pu); b.removeEventListener('pointercancel', pu); b.removeEventListener('click', click, true) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Replay: the same boxes light up one after another, in the order they really happened, up to where the work stands now.
  useEffect(() => {
    if (!replay) return
    const o = graph.current.order, end = Math.max(0, o.indexOf(graph.current.now)); let i = 0; free.current = true; setUpto(0); move(centre(o[0], Math.max(0.7, view.current.k)))
    const t = setInterval(() => { i++; if (i > end) { clearInterval(t); setUpto(null); free.current = false; stopReplay(); return } setUpto(i); move(centre(o[i], Math.max(0.7, view.current.k))) }, 750)
    return () => { clearInterval(t); setUpto(null) }
  }, [replay]) // eslint-disable-line react-hooks/exhaustive-deps
  const late = (nid: string): number => { const i = g.order.indexOf(nid); if (i >= 0) return i; const e = g.edges.find(x => x.a === nid || x.b === nid); return e ? g.order.indexOf(e.a === nid ? e.b : e.a) : 0 }
  const shown = <T extends { state: GNode['state'] }>(x: T, i: number): T => (upto === null ? x : { ...x, state: i > upto ? 'wait' : i === upto ? 'now' : x.state === 'now' ? 'done' : x.state }), byId = new Map(g.nodes.map(n => [n.id, n]))
  const keys = (e: React.KeyboardEvent) => { const v = view.current, s = 70, m: Record<string, () => void> = { '+': () => zoom(1.2), '=': () => zoom(1.2), '-': () => zoom(1 / 1.2), '0': () => { free.current = true; move(fitTo()) }, Escape: () => pick(null), ...(e.target === box.current ? { ArrowLeft: () => move({ ...v, x: v.x + s }), ArrowRight: () => move({ ...v, x: v.x - s }), ArrowUp: () => move({ ...v, y: v.y + s }), ArrowDown: () => move({ ...v, y: v.y - s }) } : {}) }; if (m[e.key] && !e.ctrlKey && !e.metaKey) { e.preventDefault(); m[e.key]() } }
  const see = (e: React.FocusEvent) => { const nid = (e.target as HTMLElement).dataset.node, b = box.current!; b.scrollTo(0, 0); if (!nid || !(e.target as HTMLElement).matches(':focus-visible')) return; const n = at(nid)!, v = view.current, l = n.x * v.k + v.x, t = n.y * v.k + v.y; if (l < 20 || t < 20 || l + n.w * v.k > b.clientWidth - 20 || t + n.h * v.k > b.clientHeight - 20) { free.current = true; move(centre(nid, v.k)) } }
  return (
    <div className="wf-box" ref={box} tabIndex={0} role="group" aria-label="Workflow. Drag to move, plus and minus to zoom, Tab to go from box to box." onKeyDown={keys} onFocus={see}>
      <div className="wf-sheet" ref={sheet} key={id}>
        {g.bands.map(b => <div key={b.label + b.y} className={'wf-band ' + (upto === null ? b.state : 'wait')} style={{ left: b.x, top: b.y, width: b.w, height: b.h }}><span>{b.label}</span></div>)}
        <svg className="wf-wires" width="1" height="1" aria-hidden="true">{g.edges.map(e => { const a = byId.get(e.a), b = byId.get(e.b); if (!a || !b) return null; const s = shown(e, e.kind === 'part' ? late(b.id) : late(b.id)).state, w = wire(a, b, e), hide = e.kind === 'back' && upto !== null && late(a.id) > upto; return hide ? null : <g key={e.id} className={`wf-w ${s} ${e.kind}`} style={{ '--i': late(b.id) } as CSSProperties}><path d={w.d} pathLength={1} />{(e.kind === 'main' || e.kind === 'turn') && <circle className="wf-end" cx={w.end[0]} cy={w.end[1]} r="4.5" />}{s === 'now' && !still() && <><circle className="wf-dot" r="5"><animateMotion dur="1.9s" repeatCount="indefinite" path={w.d} calcMode="spline" keyTimes="0;1" keySplines=".45 0 .55 1" /></circle></>}</g> })}</svg>
        {g.edges.map(e => { const a = byId.get(e.a), b = byId.get(e.b); if (!e.label || !a || !b || (upto !== null && late(b.id) > upto)) return null; const w = wire(a, b, e); return <span key={'t' + e.id} className={`wf-say ${e.kind} ${e.state}${e.near ? ' near' : ''}`} style={{ left: w.at[0], top: w.at[1] }}>{e.label}</span> })}
        {g.nodes.map(n => <Box key={n.id} n={shown(n, late(n.id))} i={late(n.id)} on={on === n.id} pick={() => pick(on === n.id ? null : n.id)} />)}
      </div>
      <div className="wf-tools"><button type="button" aria-label="Zoom out" onClick={() => zoom(1 / 1.2)}>{I.minus}</button><button type="button" className="num" aria-label={`${pct} percent. Show everything`} title="Show everything" onClick={() => { free.current = false; close.current = false; move(fitTo()) }}>{pct}%</button><button type="button" aria-label="Zoom in" onClick={() => zoom(1.2)}>{I.plus}</button><button type="button" className="wf-to" onClick={() => { free.current = false; close.current = true; move(start()) }}>Go to now</button></div>
      {!whole && <svg className="wf-mini" viewBox={`${ext.x} ${ext.y} ${ext.w} ${ext.h}`} aria-hidden="true" onPointerDown={e => { const r = e.currentTarget.getBoundingClientRect(), s = Math.min(r.width / ext.w, r.height / ext.h), px = (e.clientX - r.left - (r.width - ext.w * s) / 2) / s + ext.x, py = (e.clientY - r.top - (r.height - ext.h * s) / 2) / s + ext.y, b = box.current!, k = view.current.k; free.current = true; move({ k, x: b.clientWidth / 2 - px * k, y: b.clientHeight / 2 - py * k }) }}>{g.nodes.map(n => <rect key={n.id} className={n.state} x={n.x} y={n.y} width={n.w} height={n.h} rx="14" />)}<rect ref={eye} className="eye" rx="10" /></svg>}
    </div>)
}

const Facts = ({ title, list }: { title: string; list: Fact[] }) => (list.length ? <section><h3>{title}</h3><ul>{list.map((f, i) => <li key={i}>{f.s && <Mark s={f.s} />}{f.code && f.t.includes('\n') ? <div><span className="cap">{f.d}</span><pre>{f.t}</pre></div> : <div>{f.code ? <code>{f.t}</code> : <span>{f.t}</span>}{f.d && <span className={'cap' + (f.code ? ' num' : '')}>{f.d}</span>}</div>}</li>)}</ul></section> : null)

/** Every handover as one drawing: what goes into what, where it stands, and what each part got and gave. */
export default function Flow({ id }: { id?: string }) {
  const { all, data, act, project } = useStore(), person = usePerson(), agent = useAgent(), stage = useRef<HTMLDivElement>(null), { live } = usePresence('flow', stage), list = watched(data), rest = data.jobs.filter(j => (j.state === 'draft' && j.owner === data.me) || ['approved', 'declined'].includes(j.state)).slice(-8).reverse(), every = [...list, ...rest]
  const wantAll = id === 'all', job = wantAll ? undefined : every.find(j => j.id === id) ?? data.jobs.find(j => j.id === id) ?? list[0] ?? rest[0], [on, setOn] = useState<string | null>(null), [sum, setSum] = useState(false), [play, setPlay] = useState(0), main = project.main ?? 'the main branch', key = job?.id ?? 'all'
  useEffect(() => { setOn(null); setPlay(0) }, [key])
  const names = { person: (p: string) => (p === data.me ? 'You' : person(p).name), agent }, l = job && live.find(x => x.job === job.id), g = job ? jobGraph(job, data, names, l, main, project.connected) : allGraph(every, data, names, main), n = g.nodes.find(x => x.id === on), mine = job?.owner === all.me
  if (!every.length) return <div ref={stage}><Head title="Workflow" sub={project.name} /><div className="n-panel n-empty"><DotMatrix glyph="arrow" size={120} /><b>Nothing is on its way.</b>Hand something over and you see here what goes into what, step by step.<br /><button className="n-btn go" onClick={() => go('handover')}>Hand over</button></div></div>
  const step = n && job?.steps.find(s => 's-' + s.id === n.id || 'c-' + s.id === n.id), other = n?.job && n.job !== job?.id ? data.jobs.find(j => j.id === n.job) : undefined
  return (
    <div className="wf" ref={stage}>
      <header className="wf-head"><h1>Workflow</h1><span className="n-dd"><label className="vh" htmlFor="wf-w">Which handover</label><Dropdown id="wf-w" label="Which handover" value={key} onChange={v => go('flow-' + v)} options={[{ value: 'all', label: `Everything in ${project.name}`, hint: `${every.length}` }, ...every.map(j => ({ value: j.id, label: j.title, hint: JOB_WORD[j.state] }))]} /></span>{job && <Tag s={job.state}>{JOB_WORD[job.state]}</Tag>}
        <span className="grow" />{job && <button type="button" className="n-btn quiet" aria-pressed={sum && !n} onClick={() => { setOn(null); setSum(!(sum && !n)) }}>Summary</button>}{job && <button type="button" className="n-btn" aria-pressed={play > 0} onClick={() => { setOn(null); setPlay(p => (p > 0 ? 0 : p + 1)) }}>{play > 0 ? <>{I.stop} End replay</> : <>{I.play} Replay</>}</button>}{job ? <button type="button" className="n-btn wf-every" onClick={() => go('flow-all')}>{I.space} Everything</button> : null}{job && <button className="n-btn" onClick={() => go('job-' + job.id)}>Open the job</button>}{job && mine && job.state === 'working' && <Do className="n-btn stop" wait="Stopping" run={() => act.stop(job.id)}>{I.stop} Stop</Do>}</header>
      <div className={'wf-body' + (n || (job && sum) ? '' : ' one')}><Canvas g={g} id={key} on={on} pick={setOn} replay={play} stopReplay={() => setPlay(0)} />
        {n ? <aside className="wf-side" aria-label={n.label} key={n.id}><header><span className={'wf-ic ' + n.state}>{n.icon === 'hardy' ? <Mind size={24} live={n.state === 'now'} /> : PIC[n.icon as Exclude<Icon, 'hardy'>]}</span><div className="grow"><h2>{n.label}</h2><span className="cap">{WORD[n.state]}{n.at ? `, ${when(n.at)}` : ''}</span></div><button type="button" className="rv-x" aria-label="Close" onClick={() => setOn(null)}>{I.x}</button></header>
          <div className="wf-facts"><Facts title="What went in" list={n.inn} />{n.did && <section><h3>What happens here</h3><p>{n.did}</p></section>}<Facts title="What came out" list={n.out} /></div>
          <footer>{other && <><button className="n-btn go sm" onClick={() => go('flow-' + other.id)}>Look inside</button><button className="n-btn sm" onClick={() => go((other.state === 'draft' && other.owner === data.me ? 'review-' : other.state === 'ready' && other.owner === data.me ? 'result-' : 'job-') + other.id)}>{other.state === 'draft' && other.owner === data.me ? 'Open the card' : other.state === 'ready' && other.owner === data.me ? 'See the proof' : 'Open the job'}</button></>}
            {job && mine && n.id === 'go' && job.state === 'draft' && <button className="n-btn go sm" onClick={() => go('review-' + job.id)}>Open the card</button>}{job && ['proof', 'you'].includes(n.id) && ['ready', 'approved', 'declined'].includes(job.state) && <button className={'n-btn sm' + (job.state === 'ready' && mine ? ' go' : '')} onClick={() => go('result-' + job.id)}>See the proof</button>}
            {job && step && n.state === 'now' && <button className="n-btn sm" onClick={() => go('live')}>Watch it live</button>}{job && step && mine && n.state === 'bad' && <Do className="n-btn go sm" wait="Starting" run={() => act.retry(job.id)}>Try again</Do>}{n.id === 'in-files' && !project.connected && <button className="n-btn sm" onClick={() => go('projects')}>Connect GitHub</button>}{n.id === 'in-notes' && <button className="n-btn sm" onClick={() => go('space')}>Open the notes</button>}{n.id === 'in-rules' && <button className="n-btn sm" onClick={() => go('preferences-rules')}>Open the rules</button>}{n.icon === 'agent' && <button className="n-btn sm" onClick={() => go('agents')}>Agents</button>}{n.id === 'ledger' && <button className="n-btn sm" onClick={() => go('ledger')}>Open the ledger</button>}{n.id === 'report' && data.reports.some(r => r.job === job?.id) && <button className="n-btn sm" onClick={() => go('reports-' + data.reports.find(r => r.job === job?.id)!.id)}>Read the report</button>}</footer></aside>
          : job && sum && <aside className="wf-side over" aria-label="This handover"><Ring stops={ringOf(job)} size={128}><b className="num">{Math.round((stagesOf(job).filter(x => x.state === 'done').length / stagesOf(job).length) * 100)}%</b></Ring><h2>{job.title}</h2><dl><div><dt>Now</dt><dd>{saying(job)}</dd></div><div><dt>Left</dt><dd>{hm(minutesOf(job))}</dd></div><div><dt>Branch</dt><dd><code>{job.branch}</code></dd></div><div><dt>Credits</dt><dd className="num">{job.agentSpent} of {job.cap}, {creditsOf(job)} expected</dd></div>{job.endsAt && <div><dt>Ends</dt><dd>{until(job.endsAt)} at the latest</dd></div>}</dl><p className="cap">Press any box to see what went in and what came out.</p></aside>}</div>
    </div>)
}
