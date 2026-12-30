import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { hm } from '../plan'
import { modelName } from '../flow'
import { DotMatrix, Pointer, still } from '../motion'
import { usePresence } from '../presence'
import { go, usePerson, useStore } from '../store'
import { Do, Face, Faces, Head, I, Tag, useAgent } from '../ui'
import type { Job, Live as L } from '../types'

const shade = (n: number | string) => `var(--c${n})`
/** The last lines an agent wrote, typed in the order it wrote them. Lines that were there a moment ago stay where they are. */
function Lines({ code }: { code: NonNullable<L['code']> }) {
  const old = useRef<{ path: string; lines: string[] }>({ path: '', lines: [] }), [shown, setShown] = useState(1e6), box = useRef<HTMLDivElement>(null)
  const same = old.current.path === code.path ? code.lines.findIndex((l, i) => l !== old.current.lines[i]) : 0, from = same < 0 ? code.lines.length : same, key = code.path + code.lines.join('\n')
  useEffect(() => {
    const start = from, total = code.lines.slice(start).reduce((n, l) => n + l.length + 1, 0); old.current = { path: code.path, lines: code.lines }
    if (still() || !total) { setShown(1e6); return }
    const speed = Math.max(60, total / 2.2), t0 = performance.now(); let id = 0 // everything is on screen before the next look, 2.5 seconds later
    const step = (t: number) => { const n = ((t - t0) / 1000) * speed; setShown(n >= total ? 1e6 : n); if (n < total) id = requestAnimationFrame(step) }; setShown(0); id = requestAnimationFrame(step); return () => cancelAnimationFrame(id)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { box.current?.scrollTo(0, box.current.scrollHeight) }, [shown])
  const begin = useRef(0); useLayoutEffect(() => { begin.current = from }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  let left = shown
  return <div className="lv-code" ref={box}>{code.lines.map((l, i) => { let text = l; if (i >= begin.current && shown < 1e6) { if (left <= 0) return null; text = l.slice(0, Math.ceil(left)); left -= l.length + 1 } const last = shown < 1e6 && left <= 0; return <div key={i}><i className="num">{code.from + i}</i><span>{text || ' '}{last && <b className="lv-caret" />}</span></div> })}</div>
}

/** One agent at work: what it is on, and the lines it writes when its owner shows them. */
function Desk({ job, live, big, grow }: { job: Job; live?: L; big: boolean; grow: () => void }) {
  const { all, data, act } = useStore(), agent = useAgent(), person = usePerson(), s = job.steps.find(x => x.state === 'working') ?? job.steps.find(x => x.state !== 'done') ?? job.steps[0], a = agent(s.agent), own = a?.owner === data.me, off = a && (a.state === 'offline' || a.state === 'new')
  const files = live?.files ?? [], plus = files.reduce((n, f) => n + f.added, 0), minus = files.reduce((n, f) => n + f.removed, 0), n = job.steps.indexOf(s) + 1
  return (
    <section className={'lv-desk' + (big ? ' big' : '')} data-desk={job.id} style={{ '--who': shade(a ? person(a.owner).colour : 4) } as React.CSSProperties} aria-label={`${a?.name ?? 'An agent'} on ${job.title}`}>
      <header>{a && <Face who={a.owner} size={26} />}<div><b>{a?.name ?? 'No agent'}</b><span className="cap">{modelName(all, s.model, a?.tool)}{s.effort ? `, ${s.effort} effort` : ''}</span></div><Tag s={off ? 'plain' : 'working'}>{off ? 'Not running' : live?.doing === 'testing' ? 'Running tests' : live ? 'Building' : 'Starting'}</Tag><button type="button" className="n-icon" aria-label={big ? 'Make it small' : 'Make it big'} aria-pressed={big} onClick={grow}>{I.grow}</button></header>
      <a className="lv-job" href={'#job-' + job.id}><b>{job.title}</b><span className="cap">Step {n} of {job.steps.length}: {s.title}</span></a>
      {live?.code ? <><p className="lv-tab"><code>{live.code.path}</code></p><Lines code={live.code} /></>
        : <div className="lv-none"><DotMatrix glyph={off ? 'moon' : live?.doing === 'testing' ? 'check' : 'glass'} size={92} turn={!off} />
          {off ? <p>The helper is not running on that computer. <a href="#agents">How to start it</a></p> : own && a && !a.live ? <><p>Show the lines while they are written? Your team sees them too. They are deleted when the step ends.</p><Do className="n-btn go sm" run={() => act.show(a.id, true)}>Show the code live</Do></> : a && !a.live ? <p>{person(a.owner).name} has not switched on the code view. You see the files it changes.</p> : <p>Waiting for the first lines.</p>}</div>}
      <footer className="num">{files.length ? <><span>{files.length} {files.length === 1 ? 'file' : 'files'}</span><span className="add">+{plus}</span><span className="del">-{minus}</span></> : <span>{hm(s.minutes)} expected</span>}{own && a?.live && <Do className="n-a" run={() => act.show(a.id, false)}>Stop showing the code</Do>}</footer>
    </section>)
}

type Leaf = { path: string; name: string; who: string[]; added: number; removed: number; now: boolean }
/** The part of the project that is being changed, folder by folder. */
function useTree(live: L[]) {
  const { data } = useStore(), agent = useAgent()
  return useMemo(() => {
    const m = new Map<string, Leaf>(), put = (path: string, owner: string, added: number, removed: number, now: boolean) => { const o = m.get(path) ?? { path, name: path.split('/').pop()!, who: [], added: 0, removed: 0, now: false }; if (owner && !o.who.includes(owner)) o.who.push(owner); o.added += added; o.removed += removed; o.now ||= now; m.set(path, o) }
    for (const j of data.jobs.filter(x => ['working', 'ready', 'stuck'].includes(x.state))) { for (const s of j.steps) for (const f of s.files) put(f.path, agent(s.agent)?.owner ?? '', f.added, f.removed, false); if (j.state === 'working') for (const w of j.writes) if (![...m.keys()].some(k => k === w || k.startsWith(w + '/'))) put(w, j.owner, 0, 0, false) }
    for (const l of live) for (const f of l.files) put(f.path, agent(l.agent)?.owner ?? '', f.added, f.removed, true)
    const dirs = new Map<string, Leaf[]>(); for (const f of [...m.values()].sort((a, b) => a.path.localeCompare(b.path))) { const d = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : ''; dirs.set(d, [...(dirs.get(d) ?? []), f]) }
    return [...dirs]
  }, [data.jobs, live]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** Every agent of the project on one screen: the files on the left light up, the lines on the right are typed, and each agent has its own cursor. */
export default function LivePage() {
  const stage = useRef<HTMLDivElement>(null), { data, project } = useStore(), person = usePerson(), agent = useAgent(), { here, live } = usePresence('live', stage), [big, setBig] = useState<string | null>(null), tree = useTree(live)
  const on = data.jobs.filter(j => j.state === 'working'), [spots, setSpots] = useState<Record<string, { x: number; y: number }>>({}), key = live.map(l => l.job + l.at).join()
  // An agent's cursor goes to the file it changed last, then to the line it is writing.
  useEffect(() => {
    const box = stage.current; if (!box) return
    const spot = (sel: string, dx: number, dy: number) => { const e = box.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(), o = box.getBoundingClientRect(); return { x: r.left - o.left + Math.min(r.width * dx, r.width - 20), y: r.top - o.top + r.height * dy } }
    const go1 = (part: 'file' | 'line') => setSpots(s => { const n = { ...s }; for (const l of live) { const path = l.code?.path ?? l.files[0]?.path, p = part === 'file' && path ? spot(`[data-file="${CSS.escape(path)}"]`, 0.72, 0.5) : spot(`[data-desk="${CSS.escape(l.job)}"] .lv-code`, 0.5, 0.86) ?? spot(`[data-desk="${CSS.escape(l.job)}"]`, 0.6, 0.6); if (p) n[l.agent] = p } return n })
    go1('file'); const t = setTimeout(() => go1('line'), 1300); return () => clearTimeout(t)
  }, [key, big])
  const size = stage.current?.getBoundingClientRect(), people = here.filter(h => h.page === 'live' && h.x !== null && h.y !== null)
  if (!on.length) return <div ref={stage} className="lv-none"><Head title="Live" sub={project.name} /><div className="n-panel n-empty"><DotMatrix glyph="moon" size={120} /><b>No agent is working right now.</b>When one starts, you see here which files it changes and, if its owner shows them, the lines as they are written.<br /><button className="n-btn go" onClick={() => go('handover')}>Hand over</button></div></div>
  return (<>
    <Head title="Live" sub={`${on.length} ${on.length === 1 ? 'agent' : 'agents'} at work in ${project.name}.`}>{here.length > 0 && <span className="cap lv-with">Watching with you <Faces ids={[...new Set(here.map(h => h.who))]} size={26} /></span>}</Head>
    <div className="lv" ref={stage}>
      <aside className="n-panel lv-tree" aria-label="Files being changed"><h2>{I.folder}{project.name}</h2>{tree.map(([d, files]) => <div key={d}><p>{d || 'project folder'}</p><ul>{files.map(f => <li key={f.path} data-file={f.path} className={f.now ? 'now' : ''} style={{ '--who': shade(f.who[0] ? person(f.who[0]).colour : 4) } as React.CSSProperties}><span>{f.name}</span>{(f.added > 0 || f.removed > 0) && <span className="num"><span className="add">+{f.added}</span> <span className="del">-{f.removed}</span></span>}</li>)}</ul></div>)}</aside>
      <div className={'lv-desks' + (big ? ' one' : '')}>{on.map(j => <Desk key={j.id} job={j} live={live.find(l => l.job === j.id)} big={big === j.id} grow={() => setBig(big === j.id ? null : j.id)} />)}</div>
      <div className="lv-over" aria-hidden="true">{live.map(l => { const a = agent(l.agent), p = spots[l.agent]; return a && p ? <Pointer key={l.agent} name={a.name} colour={shade(person(a.owner).colour)} x={Math.min(p.x, (size?.width ?? 9999) - 145)} y={p.y} /> : null })}
        {size && people.map(h => <Pointer key={h.who} name={person(h.who).name} colour={shade(person(h.who).colour)} x={Math.min(h.x! * size.width, size.width - 90)} y={h.y! * size.height} />)}</div>
    </div></>)
}
