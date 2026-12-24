import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import gsap from 'gsap'
import { Dropdown } from '../../components/Dropdown'
import { chartOf, sketchOf, type Chart } from '../dots'
import { DotMatrix, still } from '../motion'
import { usePresence } from '../presence'
import { go, usePerson, useStore } from '../store'
import { Do, Face, I, Pick } from '../ui'
import { useAgent } from '../ui'
import type { CodeMap as MapData, MapEvent } from '../types'

const HUES = [142, 212, 268, 36, 176, 2, 92, 322, 236, 20, 192, 290], light = () => document.documentElement.dataset.theme === 'light'
/** The colour of a land. The same number is the same colour on the box, on the map and in the callout. */
export const landHue = (i: number) => `hsl(${HUES[i % HUES.length]} ${light() ? '62% 38%' : '58% 62%'})`
/** The theme as a value, so what is painted by hand is painted again when it changes. */
const useTheme = () => { const [t, set] = useState(light()); useEffect(() => { const h = () => set(light()); window.addEventListener('aurora:theme', h); return () => window.removeEventListener('aurora:theme', h) }, []); return t }

/** The small dotted picture on a project's box. */
export function Sketch({ parts }: { parts: Array<[string, number]> }) {
  const c = useMemo(() => sketchOf(parts), [parts]); useTheme()
  return <svg className="pm-sketch" viewBox={`-1 -1 ${c.w + 1} ${c.h + 1}`} aria-hidden="true">{c.lands.map((l, i) => <g key={l.part.id} fill={landHue(i)}>{l.cells.map(x => <circle key={x} cx={x % c.w} cy={Math.floor(x / c.w)} r=".34" />)}</g>)}</svg>
}

const exact = (iso: string) => { const d = new Date(iso), y = d.getFullYear() !== new Date().getFullYear(); return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', ...(y ? { year: 'numeric' } : {}), hour: '2-digit', minute: '2-digit' }) }
export const ago = (iso: string) => { const m = Math.max(0, (Date.now() - Date.parse(iso)) / 60_000); return m < 1.5 ? 'just now' : m < 60 ? `${Math.round(m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 43_200 ? `${Math.round(m / 1440)} ${Math.round(m / 1440) === 1 ? 'day' : 'days'} ago` : m < 525_600 ? `${Math.round(m / 43_200)} ${Math.round(m / 43_200) === 1 ? 'month' : 'months'} ago` : `${Math.round(m / 525_600)} ${Math.round(m / 525_600) === 1 ? 'year' : 'years'} ago` }
const size = (n: number) => (n < 1000 ? `${n} bytes` : n < 1e6 ? `${(n / 1000).toFixed(n < 1e4 ? 1 : 0)} KB` : `${(n / 1e6).toFixed(1)} MB`)
const many = (n: number, one: string) => `${n.toLocaleString('en-GB')} ${one}${n === 1 ? '' : 's'}`
type Mode = 'part' | 'time' | 'who' | 'agent'
const HAND = 'No agent named', NONE = 'Not known'
type Touch = MapEvent & { added: number | null; removed: number | null }

/** One change: who, with which agent and model, what, when, and how much. */
function Change({ e, repo }: { e: Touch; repo: string | null }) {
  const { all } = useStore(), person = usePerson(), job = e.job ? all.jobs.find(j => j.id === e.job) : undefined
  return (
    <li className="cm-ev"><Face who={e.person ?? e.who} size={30} /><div><p><b>{e.person ? (e.person === all.me ? 'You' : person(e.person).name) : e.who}</b> {e.agent ? <>with <b>{e.agent}</b></> : <span className="cap">(no agent named)</span>}</p>{e.model && <span className="cap">{e.model}</span>}<p className="cm-what">{e.what}</p>
      <p className="cap num">{exact(e.at)}, {ago(e.at)}{e.added !== null && <> <span className="add">+{e.added}</span> <span className="del">-{e.removed}</span></>}</p>{!e.merged && <span className="cm-open">Not in the main branch yet</span>}
      <p className="cm-links">{job && <button type="button" className="n-a" onClick={() => go('job-' + job.id)}>Open the job</button>}{repo && e.sha && <a className="n-a" href={`https://github.com/${repo}/commit/${e.sha}`} target="_blank" rel="noreferrer">See the lines on GitHub</a>}</p></div></li>)
}

/** A whole project on one page. Every file is a dot, every part of the code is a land of its own. */
export default function CodeMap({ id }: { id: string }) {
  const { all, data, act, project } = useStore(), person = usePerson(), agent = useAgent(), p = all.projects.find(x => x.id === id) ?? project, page = useRef<HTMLDivElement>(null), { live } = usePresence('map', page), theme = useTheme()
  const [map, setMap] = useState<MapData | null>(null), [failed, setFailed] = useState(false), [mode, setMode] = useState<Mode>('part'), [days, setDays] = useState('0'), [q, setQ] = useState(''), [only, setOnly] = useState<string | null>(null), [file, setFile] = useState<number | null>(null), [part, setPart] = useState<number | null>(null), [asked, setAsked] = useState<Record<string, MapEvent[]>>({})
  const load = useCallback(async () => { const m = await act.map(p.id); if (m) { setMap(m); setFailed(false) } else setFailed(true) }, [p.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const done = data.jobs.reduce((n, j) => n + j.steps.filter(s => s.state === 'done').length + (j.state === 'approved' ? 1 : 0), 0); useEffect(() => { void load() }, [load, done])
  const paths = useMemo(() => map?.files.map(f => f[0]) ?? [], [map]), key = paths.join('\n'), [shape, setShape] = useState(1.3), chart = useMemo(() => chartOf(paths, shape), [key, shape]) // eslint-disable-line react-hooks/exhaustive-deps
  const touches = useCallback((i: number): Touch[] => { if (!map) return []; const h = map.files[i][2], out: Touch[] = []; for (let k = 0; k + 2 < h.length; k += 3) out.push({ ...map.events[h[k]], added: h[k + 1], removed: h[k + 2] }); return [...out, ...(asked[paths[i]] ?? []).filter(e => !out.some(o => o.sha === e.sha)).map(e => ({ ...e, added: null, removed: null }))].sort((a, b) => (a.at < b.at ? 1 : -1)) }, [map, asked, paths])
  const last = useMemo(() => paths.map((_, i) => touches(i)[0] as Touch | undefined), [touches, paths])
  useEffect(() => { setFile(null); setPart(null); setOnly(null) }, [key])
  useEffect(() => { if (file === null || !map || map.from !== 'github' || asked[paths[file]]) return; let on = true; void act.touched(p.id, paths[file]).then(e => { if (on) setAsked(a => ({ ...a, [paths[file]]: e })) }); return () => { on = false } }, [file, map?.from]) // eslint-disable-line react-hooks/exhaustive-deps

  // Colours and the small key. Pressing a line of the key leaves only those dots lit.
  const nameWho = (e?: Touch) => (e ? (e.person ? person(e.person).name : e.who) : NONE), nameAgent = (e?: Touch) => (e ? e.agent ?? HAND : NONE)
  const group = useCallback((i: number): string => (mode === 'part' ? String(chart.land[i]) : mode === 'who' ? nameWho(last[i]) : mode === 'agent' ? nameAgent(last[i]) : (() => { const e = last[i]; if (!e) return NONE; const d = (Date.now() - Date.parse(e.at)) / 864e5; return d < 1 ? 'Today' : d < 7 ? 'This week' : d < 30 ? 'This month' : d < 183 ? 'This half year' : 'Older' })()), [mode, chart, last]) // eslint-disable-line react-hooks/exhaustive-deps
  const legend = useMemo(() => { const m = new Map<string, number>(); paths.forEach((_, i) => { const g = group(i); m.set(g, (m.get(g) ?? 0) + 1) }); const order = ['Today', 'This week', 'This month', 'This half year', 'Older', NONE]; return [...m].sort((a, b) => (mode === 'time' ? order.indexOf(a[0]) - order.indexOf(b[0]) : a[0] === NONE ? 1 : b[0] === NONE ? -1 : b[1] - a[1])) }, [group, paths, mode])
  const colours = useMemo(() => { const css = getComputedStyle(document.documentElement), v = (n: string) => css.getPropertyValue(n).trim(), acc = v('--accent') || '#2BE05E', mute = v('--mute') || '#888', m = new Map<string, [string, number]>()
    legend.forEach(([g], i) => { m.set(g, g === NONE ? [mute, 0.35] : mode === 'part' ? [landHue(Number(g)), 1] : mode === 'time' ? [acc, { Today: 1, 'This week': 0.72, 'This month': 0.48, 'This half year': 0.32, Older: 0.2 }[g] ?? 0.2] : mode === 'agent' && g === HAND ? [mute, 0.8] : [landHue(mode === 'who' ? (all.people.findIndex(x => x.name === g) + 1 || i + 5) : i), 1]) }); return { m, acc, text: v('--text') || '#fff', mute, bg: v('--bg') || '#000' } }, [legend, mode, theme]) // eslint-disable-line react-hooks/exhaustive-deps
  const word = q.trim().toLowerCase(), lit = useCallback((i: number) => (only === null || group(i) === only) && (part === null || chart.land[i] === part) && (!word || paths[i].toLowerCase().includes(word)) && (days === '0' || (!!last[i] && Date.now() - Date.parse(last[i]!.at) < Number(days) * 864e5)), [only, group, part, chart, word, paths, days, last])
  const now = useMemo(() => { const m = new Map<number, string>(), by = new Map(paths.map((x, i) => [x, i])); for (const l of live) for (const f of l.files) { const i = by.get(f.path); if (i !== undefined) m.set(i, agent(l.agent)?.name ?? 'An agent') } return m }, [live, key]) // eslint-disable-line react-hooks/exhaustive-deps
  const found = useMemo(() => (word ? paths.map((_, i) => i).filter(lit) : []), [word, lit, paths])

  const recent = (within: number[] | null, n: number) => { const m = new Map<string, { e: Touch; files: number[] }>(); (within ?? paths.map((_, i) => i)).forEach(i => { for (const e of touches(i)) { const x = m.get(e.id); if (x) x.files.push(i); else m.set(e.id, { e, files: [i] }) } }); return [...m.values()].sort((a, b) => (a.e.at < b.e.at ? 1 : -1)).slice(0, n) }
  const owner = (path: string) => { const a = data.areas.filter(x => path === x.path || path.startsWith(x.path + '/')).sort((x, y) => y.path.length - x.path.length)[0]; return a && person(a.owner) }
  const handHere = (where: string) => { try { localStorage.setItem('aurora-unsent-job', `In ${where}: `) } catch { /* private window */ } go('handover') }
  const land = part === null ? undefined : chart.lands[part], f = file === null || !map ? undefined : map.files[file]
  const head = (
    <header className="wf-head cm-head"><button type="button" className="n-icon" aria-label="Back to all projects" onClick={() => go('projects')}>{I.left}</button><span className="n-dd"><label className="vh" htmlFor="cm-p">Project</label><Dropdown id="cm-p" label="Project" value={p.id} onChange={v => go('map-' + v)} options={all.projects.map(x => ({ value: x.id, label: x.name }))} /></span>
      {map && paths.length > 0 && <><Pick label="Colour the dots by" value={mode} set={v => { setMode(v); setOnly(null) }} items={[['part', 'Parts'], ['time', 'Last change'], ['who', 'People'], ['agent', 'Agents']]} /><span className="grow" /><label className="cm-find">{I.find}<span className="vh">Find a file</span><input value={q} maxLength={80} placeholder="Find a file" onChange={e => { setQ(e.target.value); setFile(null) }} onKeyDown={e => { if (e.key === 'Escape') setQ(''); if (e.key === 'Enter' && found.length) setFile(found[0]) }} /></label><span className="n-dd"><label className="vh" htmlFor="cm-d">Changed</label><Dropdown id="cm-d" label="Changed" value={days} onChange={setDays} options={[['0', 'Changed any time'], ['1', 'Changed today'], ['7', 'Last 7 days'], ['30', 'Last 30 days']].map(([value, label]) => ({ value, label }))} /></span></>}</header>)
  if (!map) return <div className="cm" ref={page}>{head}<div className="n-panel n-empty" role="status">{failed ? <><b>The map did not come.</b><button className="n-btn" onClick={() => void load()}>Try again</button></> : <><DotMatrix glyph="glass" size={96} turn /><b>Drawing the map</b></>}</div></div>
  if (!paths.length) return <div className="cm" ref={page}>{head}<div className="n-panel n-empty"><DotMatrix glyph="link" size={110} /><b>There is no map of {p.name} yet.</b>Start the Aurora helper in this project's folder, or connect GitHub. The map then draws itself.<br /><span className="cm-row"><button className="n-btn go" onClick={() => go('agents')}>Connect an agent</button><button className="n-btn" onClick={() => go('projects')}>Back</button></span></div></div>
  return (
    <div className="cm" ref={page}>{head}
      {map.from === 'jobs' && <p className="n-say warn">You only see files that Aurora's jobs changed. Start the helper in this project's folder, or connect GitHub, to see all of it.</p>}
      <div className="cm-body"><Stage chart={chart} fit={setShape} paths={paths} colour={i => colours.m.get(group(i)) ?? [colours.mute, 0.4]} base={colours} lit={lit} now={now} file={file} part={part} last={last} pickFile={i => setFile(i)} pickPart={i => { setPart(i); setFile(null) }} tell={i => ({ title: paths[i], sub: now.has(i) ? `${now.get(i)} is changing it now` : last[i] ? `${nameWho(last[i])}${last[i]!.agent ? ` with ${last[i]!.agent}` : ''}, ${ago(last[i]!.at)}` : 'No change known' })} redraw={mode + only + days + word + theme} note={i => { const l = recent(chart.lands[i].part.files, 1)[0]?.e; return l ? { when: ago(l.at), text: `${nameWho(l)}${l.agent ? ` with ${l.agent}` : ''}` } : null }} />
        <aside className="cm-side" aria-label={f ? f[0] : land ? land.part.name : 'About this map'}>
          {f && file !== null ? <><header><div className="grow"><h2>{f[0].split('/').pop()}</h2><p className="cap cm-path">{f[0]}</p></div><button type="button" className="rv-x" aria-label="Close" onClick={() => setFile(null)}>{I.x}</button></header>
              <div className="cm-scroll">{now.has(file) && <p className="n-say ok">{now.get(file)} is changing it right now.</p>}<dl className="cm-dl"><div><dt>Part</dt><dd><button type="button" className="n-a" onClick={() => { setPart(chart.land[file]); setFile(null) }}>{chart.lands[chart.land[file]].part.name}</button></dd></div>{f[1] > 0 && <div><dt>Size</dt><dd className="num">{size(f[1])}</dd></div>}{owner(f[0]) && <div><dt>Owner</dt><dd>{owner(f[0])!.name}</dd></div>}</dl>
                <h3>Who changed it</h3>{touches(file).length ? <ul>{touches(file).map(e => <Change key={e.id} e={e} repo={p.repo} />)}</ul> : <p className="cap">{map.from === 'github' && !asked[f[0]] ? 'Asking GitHub' : 'No change is known for this file.'}</p>}</div>
              <footer><button type="button" className="n-btn sm" onClick={() => handHere(f[0])}>{I.hand} Hand over a job here</button></footer></>
            : land && part !== null ? <><header><i className="cm-sw" style={{ background: landHue(part) }} /><div className="grow"><h2>{land.part.name}</h2><p className="cap num">{many(land.part.files.length, 'file')}{owner(land.part.name) ? `, owned by ${owner(land.part.name)!.name}` : ''}</p></div><button type="button" className="rv-x" aria-label="Show the whole map" onClick={() => setPart(null)}>{I.x}</button></header>
              <div className="cm-scroll"><Shares title="Last touched by" rows={land.part.files.map(i => nameWho(last[i]))} /><Shares title="With" rows={land.part.files.map(i => nameAgent(last[i]))} /><Latest title="Latest changes here" list={recent(land.part.files, 6)} open={setFile} paths={paths} who={nameWho} />
                <h3>Files</h3><ul className="cm-files">{land.part.files.slice(0, 200).map(i => <li key={i}><button type="button" onClick={() => setFile(i)}>{land.part.id.length > 1 && paths[i].startsWith(land.part.id + '/') ? paths[i].slice(land.part.id.length + 1) : paths[i]}</button></li>)}</ul>{land.part.files.length > 200 && <p className="cap">and {land.part.files.length - 200} more</p>}</div>
              <footer><button type="button" className="n-btn sm" onClick={() => handHere(land.part.name)}>{I.hand} Hand over a job here</button></footer></>
            : word ? <><header><div className="grow"><h2>{many(found.length, 'file')}</h2><p className="cap">with "{q.trim()}"</p></div></header><div className="cm-scroll"><ul className="cm-files">{found.slice(0, 200).map(i => <li key={i}><button type="button" onClick={() => setFile(i)}>{paths[i]}</button></li>)}</ul></div></>
            : <><header><div className="grow"><h2>{p.name}</h2><p className="cap num">{many(map.total, 'file')}{map.total > paths.length ? `, ${paths.length.toLocaleString('en-GB')} shown` : ''}{map.base ? `, branch ${map.base}` : ''}</p></div><Do className="n-icon" wait="" run={load}><span className="vh">Look again</span>{I.past}</Do></header>
              <div className="cm-scroll"><h3>{{ part: 'Parts of the code', time: 'Last change', who: 'Last touched by', agent: 'Last agent' }[mode]}</h3><ul className="cm-key">{legend.map(([g, n]) => { const [c, a] = colours.m.get(g)!; return <li key={g}><button type="button" aria-pressed={only === g} onClick={() => (mode === 'part' ? setPart(Number(g)) : setOnly(only === g ? null : g))}><i style={{ background: c, opacity: a }} /><span className="grow">{mode === 'part' ? chart.lands[Number(g)].part.name : g}</span><span className="num cap">{n}</span></button></li> })}</ul>
                <Latest title="Latest changes" list={recent(null, 7)} open={setFile} paths={paths} who={nameWho} /><p className="cap cm-src">{map.from === 'git' ? `Read from git ${map.at ? ago(map.at) : ''} by a helper.` : map.from === 'github' ? 'Files from GitHub. History comes when you press a file.' : 'From the jobs in Aurora.'}</p></div></>}</aside></div>
    </div>)
}

function Shares({ title, rows }: { title: string; rows: string[] }) {
  const m = new Map<string, number>(); for (const r of rows) m.set(r, (m.get(r) ?? 0) + 1); const list = [...m].sort((a, b) => b[1] - a[1]).slice(0, 5)
  return <><h3>{title}</h3><ul className="cm-share">{list.map(([n, k]) => <li key={n}><span className="grow">{n}</span><span className="cm-bar"><i style={{ width: (k / rows.length) * 100 + '%' }} /></span><span className="num cap">{Math.round((k / rows.length) * 100)}%</span></li>)}</ul></>
}
function Latest({ title, list, open, paths, who }: { title: string; list: Array<{ e: Touch; files: number[] }>; open: (i: number) => void; paths: string[]; who: (e: Touch) => string }) {
  return list.length ? <><h3>{title}</h3><ul className="cm-late">{list.map(({ e, files }) => <li key={e.id}><button type="button" title={paths[files[0]]} onClick={() => open(files[0])}><Face who={e.person ?? e.who} size={26} /><span className="grow"><b>{e.what}</b><span className="cap">{who(e)}{e.agent ? ` with ${e.agent}` : ''}, {files.length} {files.length === 1 ? 'file' : 'files'}, {ago(e.at)}</span></span></button></li>)}</ul></> : null
}

interface StageProps { chart: Chart; /** says which shape of map fills this window best */ fit: (ratio: number) => void; paths: string[]; colour: (i: number) => [string, number]; base: { acc: string; text: string; mute: string; bg: string }; lit: (i: number) => boolean; now: Map<number, string>; file: number | null; part: number | null; last: Array<Touch | undefined>; pickFile: (i: number | null) => void; pickPart: (i: number | null) => void; tell: (i: number) => { title: string; sub: string }; note: (i: number) => { when: string; text: string } | null; redraw: string }
/** The dots themselves, painted by hand so thousands of them stay smooth. Around them the callouts, each with a line to its land. */
function Stage({ chart, fit, paths, colour, base, lit, now, file, part, pickFile, pickPart, tell, note, redraw }: StageProps) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), view = useRef({ x: 0, y: 0, p: 10 }), wave = useRef({ r: still() ? 9 : 0 }), [dim, setDim] = useState({ w: 0, h: 0 }), [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null), [, place] = useState(0), sides = dim.w >= 760 && part === null
  useLayoutEffect(() => { const b = box.current!, m = () => setDim({ w: b.clientWidth, h: b.clientHeight }); m(); if (typeof ResizeObserver !== 'function') return; const o = new ResizeObserver(m); o.observe(b); return () => o.disconnect() }, [])
  useEffect(() => { if (!dim.w) return; const r = (dim.w - (dim.w >= 760 ? 416 : 60)) / Math.max(1, dim.h - 60); fit([0.7, 0.85, 1.05, 1.3, 1.6, 2, 2.6].reduce((a, b) => (Math.abs(Math.log(b / r)) < Math.abs(Math.log(a / r)) ? b : a))) }, [dim]) // eslint-disable-line react-hooks/exhaustive-deps
  const aim = useMemo(() => { const l = part === null ? null : chart.lands[part], x0 = l ? l.x0 : 0, y0 = l ? l.y0 : 0, w = l ? l.x1 - l.x0 + 1 : chart.w, h = l ? l.y1 - l.y0 + 1 : chart.h, mx = sides ? 208 : 30, my = l ? 46 : 30, p = Math.max(2, Math.min(l ? 40 : 30, (dim.w - mx * 2) / w, (dim.h - my * 2) / h)); return { p, x: (dim.w - w * p) / 2 - x0 * p, y: (dim.h - h * p) / 2 - y0 * p } }, [chart, part, dim, sides])
  const draw = useRef(() => {}); draw.current = () => {
    const c = cv.current, g = c?.getContext('2d'); if (!c || !g || !dim.w) return; const k = Math.min(2.5, devicePixelRatio || 1); if (c.width !== Math.round(dim.w * k) || c.height !== Math.round(dim.h * k)) { c.width = Math.round(dim.w * k); c.height = Math.round(dim.h * k) }
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, dim.w, dim.h); const { x, y, p } = view.current, r = Math.max(0.9, p * 0.36), mx = chart.w / 2, my = chart.h / 2, far = Math.hypot(mx, my), t = performance.now() / 1000
    for (let i = 0; i < paths.length; i++) {
      const cell = chart.of[i]; if (cell < 0) continue; const X = cell % chart.w, Y = Math.floor(cell / chart.w), px = x + (X + 0.5) * p, py = y + (Y + 0.5) * p; if (px < -p || py < -p || px > dim.w + p || py > dim.h + p) continue
      const grow = Math.max(0, Math.min(1, (wave.current.r - Math.hypot(X - mx, Y - my) / far) * 4)); if (!grow) continue
      const [col, a] = colour(i), on = lit(i); g.globalAlpha = on ? a : 0.09; g.fillStyle = col; g.beginPath(); g.arc(px, py, r * grow * (i === hover?.i ? 1.25 : 1), 0, 7); g.fill()
      if (now.has(i)) { const s = (t * 0.8 + (i % 7) / 7) % 1; g.globalAlpha = still() ? 0.9 : 1 - s; g.strokeStyle = base.acc; g.lineWidth = 1.5; g.beginPath(); g.arc(px, py, still() ? r + 3 : r + s * Math.max(9, p * 0.9), 0, 7); g.stroke() }
      if (i === file) { g.globalAlpha = 1; g.strokeStyle = base.text; g.lineWidth = 2; g.beginPath(); g.arc(px, py, r + 4, 0, 7); g.stroke() }
    }
    g.globalAlpha = 1
  }
  useEffect(() => { if (!dim.w) return; gsap.killTweensOf(view.current); if (view.current.p === 10 && view.current.x === 0 || still()) { Object.assign(view.current, aim); draw.current(); place(n => n + 1) } else gsap.to(view.current, { ...aim, duration: 0.6, ease: 'power3.inOut', onUpdate: () => draw.current(), onComplete: () => place(n => n + 1) }) }, [aim]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (still()) { draw.current(); return } wave.current.r = 0; const t = gsap.to(wave.current, { r: 1.3, duration: 1.1, ease: 'power2.out', onUpdate: () => draw.current() }); return () => { t.kill(); wave.current.r = 9 } }, [chart])
  useEffect(() => { draw.current() }, [redraw, hover?.i, file, part, now, lit, dim])
  useEffect(() => { if (!now.size || still()) return; let id = 0; const step = () => { draw.current(); id = requestAnimationFrame(step) }; id = requestAnimationFrame(step); return () => cancelAnimationFrame(id) }, [now.size > 0]) // eslint-disable-line react-hooks/exhaustive-deps
  const under = (e: { clientX: number; clientY: number }) => { const b = box.current!.getBoundingClientRect(), { x, y, p } = view.current, X = Math.floor((e.clientX - b.left - x) / p), Y = Math.floor((e.clientY - b.top - y) / p); return X < 0 || Y < 0 || X >= chart.w || Y >= chart.h ? -1 : chart.at[Y * chart.w + X] }
  // Callouts: every land goes to the nearer side, and the ones on a side stand under each other in the order of their lands.
  const notes = useMemo(() => {
    if (!sides) return []; const H = 60, at = (c: number) => ({ x: aim.x + ((c % chart.w) + 0.5) * aim.p, y: aim.y + (Math.floor(c / chart.w) + 0.5) * aim.p })
    const spots = chart.lands.map((l, i) => ({ i, cells: l.cells, x: aim.x + (l.x + 0.5) * aim.p, y: aim.y + (l.y + 0.5) * aim.p })).sort((a, b) => a.x - b.x), cut = Math.ceil(spots.length / 2)
    return ([['l', spots.slice(0, cut)], ['r', spots.slice(cut)]] as const).flatMap(([side, l]) => {
      // The line ends at the shore that faces the callout, at the height of the land's middle.
      const s = l.map(n => { let best = { x: n.x, y: n.y }, low = Infinity; for (const c of n.cells) { const q = at(c), d = (side === 'l' ? q.x : -q.x) + Math.abs(q.y - n.y) * 1.4; if (d < low) { low = d; best = q } } return { i: n.i, side, ...best } }).sort((a, b) => a.y - b.y), G = Math.min(H + 14, (dim.h - 16) / Math.max(1, s.length)), top = s.map(n => n.y - 20)
      for (let k = 0; k < top.length; k++) top[k] = Math.max(top[k], k ? top[k - 1] + G : 8)
      for (let k = top.length - 1; k >= 0; k--) top[k] = Math.min(top[k], k === top.length - 1 ? dim.h - H - 6 : top[k + 1] - G)
      return s.map((n, k) => ({ ...n, top: top[k] }))
    })
  }, [chart, aim, dim, sides])
  const step = (d: number) => { const l = part === null ? null : chart.lands[part].part.files, list = l ?? paths.map((_, i) => i), i = file === null ? -1 : list.indexOf(file); pickFile(list[(i + d + list.length) % list.length]) }
  const folders = useMemo(() => { if (part === null) return []; const l = chart.lands[part], n = l.part.id.length > 1 ? l.part.id.split('/').length : l.part.id === '*' ? 0 : 1, m = new Map<string, number[]>(); for (const i of l.part.files) { const s = paths[i].split('/'); if (s.length > n + 1 || l.part.id === '*') { const k = s[n] ?? s[0]; m.set(k, [...(m.get(k) ?? []), chart.of[i]]) } } return [...m].filter(([, c]) => c.length >= 3).sort((a, b) => b[1].length - a[1].length).slice(0, 14).map(([name, c]) => ({ name, n: c.length, x: c.reduce((s, q) => s + (q % chart.w), 0) / c.length, y: Math.min(...c.map(q => Math.floor(q / chart.w))) })) }, [chart, part, paths])
  return (
    <div className={'cm-stage' + (part !== null ? ' near' : '')} ref={box} tabIndex={0} role="application" aria-label="Map of the files. Arrow keys go from file to file, Enter opens a part, Escape goes back." onKeyDown={e => { if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); step(1) } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); step(-1) } else if (e.key === 'Enter' && file !== null && part === null && e.target === box.current) pickPart(chart.land[file]); else if (e.key === 'Escape') { if (file !== null) pickFile(null); else pickPart(null) } }}
      onPointerMove={e => { if (e.pointerType === 'touch') return; const i = (e.target as HTMLElement).closest('button') ? -1 : under(e); if (i < 0) { if (hover) setHover(null) } else { const b = box.current!.getBoundingClientRect(); if (hover?.i !== i) setHover({ i, x: e.clientX - b.left, y: e.clientY - b.top }) } }} onPointerLeave={() => setHover(null)}
      onClick={e => { if ((e.target as HTMLElement).closest('button')) return; const i = under(e); if (i >= 0) pickFile(i); else { pickFile(null) } }} onDoubleClick={e => { const i = under(e); if (i >= 0 && part === null) pickPart(chart.land[i]) }} style={{ cursor: hover ? 'pointer' : 'default' }}>
      <canvas ref={cv} style={{ width: dim.w, height: dim.h }} />
      {sides && <svg className="cm-lines" width={dim.w} height={dim.h} aria-hidden="true">{notes.map(n => { const x = n.side === 'l' ? 190 : dim.w - 190, y = n.top + 20, m = n.side === 'l' ? Math.min(x + 26, n.x) : Math.max(x - 26, n.x); return <g key={n.i} style={{ color: landHue(n.i) }}><path d={`M${x} ${y}H${m}L${n.x} ${n.y}`} /><circle cx={n.x} cy={n.y} r="4.5" /></g> })}</svg>}
      {notes.map(n => { const l = chart.lands[n.i], t = note(n.i); return <button type="button" key={n.i} className={'cm-note ' + n.side} style={{ top: n.top, '--hue': landHue(n.i) } as CSSProperties} onClick={() => pickPart(n.i)} title={l.part.name}><b>{l.part.name}</b><span className="cap num">{many(l.part.files.length, 'file')}{t ? `, ${t.when}` : ''}</span>{t && <span className="cap cm-by">{t.text}</span>}</button> })}
      {!sides && part === null && <div className="cm-chips">{chart.lands.map((l, i) => <button type="button" key={l.part.id} style={{ '--hue': landHue(i) } as CSSProperties} onClick={() => pickPart(i)}><i />{l.part.name}<span className="num cap">{l.part.files.length}</span></button>)}</div>}
      {part !== null && <><button type="button" className="n-btn sm cm-back" onClick={() => pickPart(null)}>{I.left} Whole map</button>{folders.map(d => <span key={d.name} className="cm-folder" style={{ left: aim.x + (d.x + 0.5) * aim.p, top: aim.y + d.y * aim.p - 4 }}>{d.name}</span>)}</>}
      {hover && <Tip {...tell(hover.i)} x={hover.x} y={hover.y} w={dim.w} />}
    </div>)
}
const Tip = ({ title, sub, x, y, w }: { title: string; sub: string; x: number; y: number; w: number }): ReactNode => <div className="cm-tip" style={{ left: Math.max(150, Math.min(w - 150, x)), top: y }}><b>{title}</b><span>{sub}</span></div>
