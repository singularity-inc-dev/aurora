import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Dropdown } from '../../components/Dropdown'
import { chartOf } from '../dots'
import { Dots } from '../dotfont'
import { DotMatrix } from '../motion'
import { usePresence } from '../presence'
import { go, usePerson, useStore } from '../store'
import { Do, Face, I } from '../ui'
import { useAgent } from '../ui'
import type { CodeMap as MapData, MapEvent } from '../types'
import { landHue, Seg, Stage, useTheme, type Tale } from './Stage'
export { Sketch } from './Stage'

const exact = (iso: string) => { const d = new Date(iso), y = d.getFullYear() !== new Date().getFullYear(); return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', ...(y ? { year: 'numeric' } : {}), hour: '2-digit', minute: '2-digit' }) }
export const ago = (iso: string) => { const m = Math.max(0, (Date.now() - Date.parse(iso)) / 60_000); return m < 1.5 ? 'just now' : m < 60 ? `${Math.round(m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 43_200 ? `${Math.round(m / 1440)} ${Math.round(m / 1440) === 1 ? 'day' : 'days'} ago` : m < 525_600 ? `${Math.round(m / 43_200)} ${Math.round(m / 43_200) === 1 ? 'month' : 'months'} ago` : `${Math.round(m / 525_600)} ${Math.round(m / 525_600) === 1 ? 'year' : 'years'} ago` }
const size = (n: number) => (n < 1000 ? `${n} bytes` : n < 1e6 ? `${(n / 1000).toFixed(n < 1e4 ? 1 : 0)} KB` : `${(n / 1e6).toFixed(1)} MB`)
const many = (n: number, one: string) => `${n.toLocaleString('en-GB')} ${one}${n === 1 ? '' : 's'}`
/** New is hot and bright, old is cold and dark. The second colour is for the light theme. */
const HEAT: Record<string, [string, string]> = { Today: ['#34D982', '#12B061'], 'This week': ['#4AA8FF', '#1E86EA'], 'This month': ['#7D8DFF', '#5568F2'], 'This half year': ['#A97DFF', '#8653F0'], Older: ['#5E6470', '#A9ADB6'] }
const LIST = <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M8 5.500h8M8 10h8M8 14.500h8M4 5.500h.01M4 10h.01M4 14.500h.01" /></svg>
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

/** A whole project on one page. Every file is a dot, every part of the code stands on a tray of its own. */
export default function CodeMap({ id }: { id: string }) {
  const { all, data, act, project } = useStore(), person = usePerson(), agent = useAgent(), p = all.projects.find(x => x.id === id) ?? project, page = useRef<HTMLDivElement>(null), { live } = usePresence('map', page), theme = useTheme()
  const [map, setMap] = useState<MapData | null>(null), [failed, setFailed] = useState(false), [mode, setMode] = useState<Mode>('part'), [days, setDays] = useState('0'), [q, setQ] = useState(''), [only, setOnly] = useState<string | null>(null), [file, setFile] = useState<number | null>(null), [part, setPart] = useState<number | null>(null), [open, setOpen] = useState(true), [asked, setAsked] = useState<Record<string, MapEvent[]>>({})
  const load = useCallback(async () => { const m = await act.map(p.id); if (m) { setMap(m); setFailed(false) } else setFailed(true) }, [p.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const done = data.jobs.reduce((n, j) => n + j.steps.filter(s => s.state === 'done').length + (j.state === 'approved' ? 1 : 0), 0); useEffect(() => { void load() }, [load, done])
  const paths = useMemo(() => map?.files.map(f => f[0]) ?? [], [map]), key = paths.join('\n'), chart = useMemo(() => chartOf(paths, 1.1), [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const touches = useCallback((i: number): Touch[] => { if (!map) return []; const h = map.files[i][2], out: Touch[] = []; for (let k = 0; k + 2 < h.length; k += 3) out.push({ ...map.events[h[k]], added: h[k + 1], removed: h[k + 2] }); return [...out, ...(asked[paths[i]] ?? []).filter(e => !out.some(o => o.sha === e.sha)).map(e => ({ ...e, added: null, removed: null }))].sort((a, b) => (a.at < b.at ? 1 : -1)) }, [map, asked, paths])
  const last = useMemo(() => paths.map((_, i) => touches(i)[0] as Touch | undefined), [touches, paths])
  useEffect(() => { setFile(null); setPart(null); setOnly(null) }, [key])
  useEffect(() => { if (file === null || !map || map.from !== 'github' || asked[paths[file]]) return; let on = true; void act.touched(p.id, paths[file]).then(e => { if (on) setAsked(a => ({ ...a, [paths[file]]: e })) }); return () => { on = false } }, [file, map?.from]) // eslint-disable-line react-hooks/exhaustive-deps

  // Colours and the small key. Pressing a line of the key leaves only those dots lit.
  const nameWho = (e?: Touch) => (e ? (e.person ? person(e.person).name : e.who) : NONE), nameAgent = (e?: Touch) => (e ? e.agent ?? HAND : NONE)
  const group = useCallback((i: number): string => (mode === 'part' ? String(chart.land[i]) : mode === 'who' ? nameWho(last[i]) : mode === 'agent' ? nameAgent(last[i]) : (() => { const e = last[i]; if (!e) return NONE; const d = (Date.now() - Date.parse(e.at)) / 864e5; return d < 1 ? 'Today' : d < 7 ? 'This week' : d < 30 ? 'This month' : d < 183 ? 'This half year' : 'Older' })()), [mode, chart, last]) // eslint-disable-line react-hooks/exhaustive-deps
  const legend = useMemo(() => { const m = new Map<string, number>(); paths.forEach((_, i) => { const g = group(i); m.set(g, (m.get(g) ?? 0) + 1) }); const order = ['Today', 'This week', 'This month', 'This half year', 'Older', NONE]; return [...m].sort((a, b) => (mode === 'time' ? order.indexOf(a[0]) - order.indexOf(b[0]) : a[0] === NONE ? 1 : b[0] === NONE ? -1 : b[1] - a[1])) }, [group, paths, mode])
  const colours = useMemo(() => { const css = getComputedStyle(document.documentElement), v = (n: string) => css.getPropertyValue(n).trim(), acc = v('--accent') || '#2BE05E', mute = v('--mute') || '#888', m = new Map<string, [string, number]>()
    legend.forEach(([g], i) => { m.set(g, g === NONE ? [mute, 0.35] : mode === 'part' ? [landHue(Number(g)), 1] : mode === 'time' ? [HEAT[g]?.[theme ? 1 : 0] ?? mute, 1] : mode === 'agent' && g === HAND ? [mute, 0.8] : [landHue(mode === 'who' ? (all.people.findIndex(x => x.name === g) + 1 || i + 5) : i), 1]) }); return { m, acc, text: v('--text') || '#fff', mute, bg: v('--bg') || '#000' } }, [legend, mode, theme]) // eslint-disable-line react-hooks/exhaustive-deps
  const word = q.trim().toLowerCase(), lit = useCallback((i: number) => (only === null || group(i) === only) && (part === null || chart.land[i] === part) && (!word || paths[i].toLowerCase().includes(word)) && (days === '0' || (!!last[i] && Date.now() - Date.parse(last[i]!.at) < Number(days) * 864e5)), [only, group, part, chart, word, paths, days, last])
  const now = useMemo(() => { const m = new Map<number, string>(), by = new Map(paths.map((x, i) => [x, i])); for (const l of live) for (const f of l.files) { const i = by.get(f.path); if (i !== undefined) m.set(i, agent(l.agent)?.name ?? 'An agent') } return m }, [live, key]) // eslint-disable-line react-hooks/exhaustive-deps
  const found = useMemo(() => (word ? paths.map((_, i) => i).filter(lit) : []), [word, lit, paths])

  // A file floats a little higher the more often it changed.
  const grown = useMemo(() => paths.some((_, i) => touches(i).length > 0), [touches, paths]), heights = useMemo(() => paths.map((_, i) => Math.min(1, Math.max(0, touches(i).length - 1) * 0.2)), [touches, paths])
  // The same changes, oldest first, for playing how the project was built.
  const tales = useMemo((): Tale[] => { const m = new Map<string, { e: Touch; files: number[] }>(); paths.forEach((_, i) => { for (const e of touches(i)) { const x = m.get(e.id); if (x) x.files.push(i); else m.set(e.id, { e, files: [i] }) } }); return [...m.values()].sort((a, b) => (a.e.at < b.e.at ? -1 : 1)).slice(-160).map(({ e, files }) => ({ files, who: e.person ?? e.who, name: `${nameWho(e)}${e.agent ? ` with ${e.agent}` : ''}`, what: e.what, when: new Date(e.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) })) }, [touches, paths]) // eslint-disable-line react-hooks/exhaustive-deps
  const recent = (within: number[] | null, n: number) => { const m = new Map<string, { e: Touch; files: number[] }>(); (within ?? paths.map((_, i) => i)).forEach(i => { for (const e of touches(i)) { const x = m.get(e.id); if (x) x.files.push(i); else m.set(e.id, { e, files: [i] }) } }); return [...m.values()].sort((a, b) => (a.e.at < b.e.at ? 1 : -1)).slice(0, n) }
  const owner = (path: string) => { const a = data.areas.filter(x => path === x.path || path.startsWith(x.path + '/')).sort((x, y) => y.path.length - x.path.length)[0]; return a && person(a.owner) }
  const handHere = (where: string) => { try { localStorage.setItem('aurora-unsent-job', `In ${where}: `) } catch { /* private window */ } go('handover') }
  const land = part === null ? undefined : chart.lands[part], f = file === null || !map ? undefined : map.files[file]
  const head = (
    <header className="wf-head cm-head"><button type="button" className="n-icon" aria-label="Back to all projects" onClick={() => go('projects')}>{I.left}</button><span className="n-dd"><label className="vh" htmlFor="cm-p">Project</label><Dropdown id="cm-p" label="Project" value={p.id} onChange={v => go('map-' + v)} options={all.projects.map(x => ({ value: x.id, label: x.name }))} /></span>
      {map && paths.length > 0 && <><span className="grow" /><label className="cm-find">{I.find}<span className="vh">Find a file</span><input value={q} maxLength={80} placeholder="Find a file" onChange={e => { setQ(e.target.value); setFile(null) }} onKeyDown={e => { if (e.key === 'Escape') setQ(''); if (e.key === 'Enter' && found.length) setFile(found[0]) }} /></label><span className="n-dd"><label className="vh" htmlFor="cm-d">Changed</label><Dropdown id="cm-d" label="Changed" value={days} onChange={setDays} options={[['0', 'Changed any time'], ['1', 'Changed today'], ['7', 'Last 7 days'], ['30', 'Last 30 days']].map(([value, label]) => ({ value, label }))} /></span></>}</header>)
  if (!map) return <div className="cm" ref={page}>{head}<div className="n-panel n-empty" role="status">{failed ? <><b>The map did not come.</b><button className="n-btn" onClick={() => void load()}>Try again</button></> : <><DotMatrix glyph="glass" size={96} turn /><b>Drawing the map</b></>}</div></div>
  if (!paths.length) return <div className="cm" ref={page}>{head}<div className="n-panel n-empty"><DotMatrix glyph="link" size={110} /><b>There is no map of {p.name} yet.</b>Start the Aurora helper in this project's folder, or connect GitHub. The map then draws itself.<br /><span className="cm-row"><button className="n-btn go" onClick={() => go('agents')}>Connect an agent</button><button className="n-btn" onClick={() => go('projects')}>Back</button></span></div></div>
  return (
    <div className="cm" ref={page}>{head}
      {map.from === 'jobs' && <p className="n-say warn">You only see files that Aurora's jobs changed. Start the helper in this project's folder, or connect GitHub, to see all of it.</p>}
      <div className="cm-body"><Stage tales={tales} open={open || file !== null || part !== null} chart={chart} paths={paths} heights={heights} colour={i => colours.m.get(group(i)) ?? [colours.mute, 0.4]} lit={lit} live={now} file={file} part={part} pickFile={setFile} pickPart={i => { setPart(i); setFile(null) }} tell={i => ({ title: paths[i], sub: now.has(i) ? `${now.get(i)} is changing it now` : last[i] ? `${nameWho(last[i])}${last[i]!.agent ? ` with ${last[i]!.agent}` : ''}, ${ago(last[i]!.at)}` : 'No change known' })} redraw={mode + only + days + word + theme + key.length + (last[0]?.id ?? '')} tint={mode === 'part'}
        top={<>{part !== null && <button type="button" className="cm-chip" onClick={() => { setPart(null); setFile(null) }}>{I.left}All parts</button>}<Seg label="Colour the dots by" value={mode} set={v => { setMode(v); setOnly(null) }} items={[['part', 'Parts'], ['time', 'Last change'], ['who', 'People'], ['agent', 'Agents']]} />{!open && file === null && part === null && <button type="button" className="cm-chip info" aria-label="Show the list" onClick={() => setOpen(true)}>{LIST}</button>}</>}
        side={<aside className="cm-side cm-glass" key={file !== null ? 'f' + file : part !== null ? 'p' + part : 'all'} aria-label={f ? f[0] : land ? land.part.name : 'About this map'}>
          {f && file !== null ? <><header><div className="grow"><h2>{f[0].split('/').pop()}</h2><p className="cap cm-path">{f[0]}</p></div><button type="button" className="rv-x" aria-label="Close" onClick={() => setFile(null)}>{I.x}</button></header>
              <div className="cm-scroll">{now.has(file) && <p className="n-say ok">{now.get(file)} is changing it right now.</p>}<dl className="cm-dl"><div><dt>Part</dt><dd><button type="button" className="n-a" onClick={() => { setPart(chart.land[file]); setFile(null) }}>{chart.lands[chart.land[file]].part.name}</button></dd></div>{f[1] > 0 && <div><dt>Size</dt><dd className="num">{size(f[1])}</dd></div>}{owner(f[0]) && <div><dt>Owner</dt><dd>{owner(f[0])!.name}</dd></div>}</dl>
                <h3>Who changed it</h3>{touches(file).length ? <ul>{touches(file).map(e => <Change key={e.id} e={e} repo={p.repo} />)}</ul> : <p className="cap">{map.from === 'github' && !asked[f[0]] ? 'Asking GitHub' : 'No change is known for this file.'}</p>}</div>
              <footer><button type="button" className="n-btn sm" onClick={() => handHere(f[0])}>{I.hand} Hand over a job here</button></footer></>
            : land && part !== null ? <><header><i className="cm-sw" style={{ background: landHue(part) }} /><div className="grow"><h2 title={land.part.name}><Dots text={land.part.name} px={2.3} max={200} /></h2><p className="cap num">{many(land.part.files.length, 'file')}{owner(land.part.name) ? `, owned by ${owner(land.part.name)!.name}` : ''}</p></div><button type="button" className="rv-x" aria-label="Show the whole map" onClick={() => setPart(null)}>{I.x}</button></header>
              <div className="cm-scroll"><Shares title="Last touched by" rows={land.part.files.map(i => nameWho(last[i]))} /><Shares title="With" rows={land.part.files.map(i => nameAgent(last[i]))} /><Latest title="Latest changes here" list={recent(land.part.files, 6)} open={setFile} paths={paths} who={nameWho} />
                <h3>Files</h3><ul className="cm-files">{land.part.files.slice(0, 200).map(i => <li key={i}><button type="button" onClick={() => setFile(i)}>{land.part.id.length > 1 && paths[i].startsWith(land.part.id + '/') ? paths[i].slice(land.part.id.length + 1) : paths[i]}</button></li>)}</ul>{land.part.files.length > 200 && <p className="cap">and {land.part.files.length - 200} more</p>}</div>
              <footer><button type="button" className="n-btn sm" onClick={() => handHere(land.part.name)}>{I.hand} Hand over a job here</button></footer></>
            : word ? <><header><div className="grow"><h2>{many(found.length, 'file')}</h2><p className="cap">with "{q.trim()}"</p></div></header><div className="cm-scroll"><ul className="cm-files">{found.slice(0, 200).map(i => <li key={i}><button type="button" onClick={() => setFile(i)}>{paths[i]}</button></li>)}</ul></div></>
            : <><header><div className="grow"><h2><Dots text={p.name} px={2.6} max={220} /></h2><p className="cap num">{many(map.total, 'file')}{map.total > paths.length ? `, ${paths.length.toLocaleString('en-GB')} shown` : ''}{map.base ? `, branch ${map.base}` : ''}</p></div><Do className="n-icon" wait="" run={load}><span className="vh">Look again</span>{I.past}</Do><button type="button" className="rv-x cm-hide" aria-label="Hide the list" onClick={() => setOpen(false)}>{I.x}</button></header>
              <div className="cm-scroll"><h3>{{ part: 'Parts of the code', time: 'Last change', who: 'Last touched by', agent: 'Last agent' }[mode]}</h3><ul className="cm-key">{legend.map(([g, n]) => { const [c, a] = colours.m.get(g)!; return <li key={g}><button type="button" aria-pressed={only === g} onClick={() => (mode === 'part' ? setPart(Number(g)) : setOnly(only === g ? null : g))}><i style={{ background: c, opacity: a }} /><span className="grow">{mode === 'part' ? chart.lands[Number(g)].part.name : g}</span><span className="num cap">{n}</span></button></li> })}</ul>
                <Latest title="Latest changes" list={recent(null, 7)} open={setFile} paths={paths} who={nameWho} /><p className="cap cm-src">{grown ? 'One dot is one file. The more often it changed, the higher it floats.' : 'One dot is one file.'} {map.from === 'git' ? `Read from git ${map.at ? ago(map.at) : ''} by a helper.` : map.from === 'github' ? 'Files from GitHub. History comes when you press a file.' : 'From the jobs in Aurora.'}</p></div></>}</aside>} /></div>
    </div>)
}

function Shares({ title, rows }: { title: string; rows: string[] }) {
  const m = new Map<string, number>(); for (const r of rows) m.set(r, (m.get(r) ?? 0) + 1); const list = [...m].sort((a, b) => b[1] - a[1]).slice(0, 5)
  return <><h3>{title}</h3><ul className="cm-share">{list.map(([n, k]) => <li key={n}><span className="grow">{n}</span><span className="cm-bar"><i style={{ width: (k / rows.length) * 100 + '%' }} /></span><span className="num cap">{Math.round((k / rows.length) * 100)}%</span></li>)}</ul></>
}
function Latest({ title, list, open, paths, who }: { title: string; list: Array<{ e: Touch; files: number[] }>; open: (i: number) => void; paths: string[]; who: (e: Touch) => string }) {
  return list.length ? <><h3>{title}</h3><ul className="cm-late">{list.map(({ e, files }) => <li key={e.id}><button type="button" title={paths[files[0]]} onClick={() => open(files[0])}><Face who={e.person ?? e.who} size={26} /><span className="grow"><b>{e.what}</b><span className="cap">{who(e)}{e.agent ? ` with ${e.agent}` : ''}, {files.length} {files.length === 1 ? 'file' : 'files'}, {ago(e.at)}</span></span></button></li>)}</ul></> : null
}
