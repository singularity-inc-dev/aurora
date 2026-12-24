import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Dropdown } from '../../components/Dropdown'
import { Hop } from '../motion'
import { go, usePage, usePerson, useStore } from '../store'
import { Do, Face, Faces, Field, Form, Head, I, Panel, Tag } from '../ui'
import type { Branches, Proj } from '../types'

const hue = (n: number) => `var(--p${((n - 1) % 6) + 1})`
/** The small square that stands for a project, with its first letter. */
export const Tile = ({ p, size = 26 }: { p: Pick<Proj, 'name' | 'colour'>; size?: number }) => <span className="pj-tile" style={{ '--hue': hue(p.colour), width: size, height: size, fontSize: Math.round(size * 0.46) } as CSSProperties} aria-hidden="true">{p.name.slice(0, 1).toUpperCase()}</span>

/** Branch names of a project, asked once it is needed. */
export function useBranches(id: string, on = true) {
  const { act, all } = useStore(), p = all.projects.find(x => x.id === id), [got, setGot] = useState<Record<string, Branches>>({})
  useEffect(() => { if (on && p && !got[id]) act.branches(id).then(b => { if (b) setGot(g => ({ ...g, [id]: b })) }) }, [id, on, p?.connected]) // eslint-disable-line react-hooks/exhaustive-deps
  const b = got[id], main = p?.base ?? b?.main ?? p?.main ?? null
  return { main, names: [...new Set([...(main ? [main] : []), ...(b?.names ?? []), ...(p?.branches ?? [])])] }
}

/** Name, repo and main branch, for a new project and for changing one. */
function Edit({ p, close }: { p?: Proj; close: () => void }) {
  const { act, setProject, all } = useStore(), box = useRef<HTMLDialogElement>(null), [name, setName] = useState(p?.name ?? ''), [url, setUrl] = useState(p?.repo ?? ''), b = useBranches(p?.id ?? '', !!p), [base, setBase] = useState(p?.base ?? ''), [colour, setColour] = useState(p?.colour ?? (all.projects.length % 6) + 1)
  useEffect(() => { const d = box.current; if (d && !d.open) d.showModal(); return () => d?.close() }, [])
  return (
    <dialog ref={box} className="hc pj-edit" aria-labelledby="pe-t" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === box.current) close() }}><div className="hc-wrap"><div className="hc-in">
      <header><h2 id="pe-t">{p ? `Change ${p.name}` : 'New project'}</h2><button className="n-icon" aria-label="Close" onClick={close}>{I.x}</button></header>
      <div className="hc-body"><Form button={p ? 'Save' : 'Add project'} disabled={name.trim().length < 2} run={async () => { const id = await act.project({ ...(p ? { id: p.id } : {}), name: name.trim(), colour, ...(url.trim() && url.trim() !== p?.repo ? { url: url.trim() } : {}), ...(p ? { base: base || null } : {}) }); if (id) { if (!p) { setProject(id); go('projects') } close() } }}
        extra={p && p.id !== 'first' ? <Do className="n-btn quiet" ask="Press again to remove" run={async () => { if (await act.dropProject(p.id)) { setProject('first'); close() } }}>Remove</Do> : undefined}>
        <Field id="pn" label="Name"><input id="pn" autoFocus className="n-in" maxLength={40} value={name} onChange={e => setName(e.target.value)} placeholder="Website" /></Field>
        <Field id="pu" label="GitHub repo" hint={p ? 'Changing it means GitHub has to be connected again.' : 'You can also add it later.'}><input id="pu" className="n-in n-mono" value={url} onChange={e => setUrl(e.target.value)} placeholder="your-name/your-project" /></Field>
        {p && <Field id="pb" label="Main branch" hint="New jobs start from it and are merged into it. Each job can still pick another one.">{b.names.length ? <Dropdown id="pb" label="Main branch" value={base || b.main || ''} onChange={setBase} options={b.names.map(n => ({ value: n, label: n }))} /> : <input id="pb" className="n-in n-mono" value={base} onChange={e => setBase(e.target.value)} placeholder="main" />}</Field>}
        <div className="n-field"><label>Colour</label><div className="pj-hues" role="radiogroup" aria-label="Colour">{[1, 2, 3, 4, 5, 6].map(n => <button type="button" key={n} role="radio" aria-checked={colour === n} aria-label={`Colour ${n}`} style={{ '--hue': hue(n) } as CSSProperties} onClick={() => setColour(n)} />)}</div></div></Form></div></div></div></dialog>)
}

/** All projects of the team. Point at one and the frame hops to it, in its own colour. */
export default function Projects() {
  const { all, project, setProject, act } = useStore(), person = usePerson(), [edit, setEdit] = useState<Proj | 'new' | null>(null), page = usePage()
  useEffect(() => { if (page === 'projects-new' && all.admin) setEdit('new') }, [page]) // eslint-disable-line react-hooks/exhaustive-deps
  const [team, setTeam] = useState(''), [making, setMaking] = useState(page === 'projects-team'); useEffect(() => { if (page === 'projects-team') setMaking(true) }, [page])
  const open = (id: string) => { setProject(id); go('space') }
  return (<>
    <Head title="Projects" sub={all.team ? `Everything ${all.team} works on.` : 'Everything you work on.'}>{all.admin && <button className="n-btn go" onClick={() => setEdit('new')}>{I.plus} New project</button>}</Head>
    <Hop className="pj-grid" at={project.id}>{all.projects.map(p => { const jobs = all.jobs.filter(j => j.project === p.id), run = jobs.filter(j => j.state === 'working').length, you = jobs.filter(j => ['ready', 'stuck'].includes(j.state)).length, agents = all.agents.filter(a => a.project === p.id); return (
      <article key={p.id} className="pj-card" data-hop={hue(p.colour)} data-id={p.id}><button type="button" className="pj-open" onClick={() => open(p.id)} aria-label={`Open ${p.name}`}><Tile p={p} size={40} /><span className="grow"><b>{p.name}</b><span className="cap">{p.repo ?? 'No GitHub repo yet'}</span></span>{p.id === project.id && <Tag s="done">Open now</Tag>}</button>
        <div className="pj-facts"><span>{I.branch}{p.main ?? 'main branch'}</span><span className="num">{run ? `${run} working` : 'Nothing running'}</span>{you > 0 && <span className="num warn">{you} to decide</span>}</div>
        <footer>{agents.length ? <Faces ids={[...new Set(agents.map(a => a.owner))]} size={24} /> : <span className="cap">No agent connected</span>}<span className="grow" />{all.admin && p.repo && !p.connected && all.github.app && <button className="n-btn sm" onClick={async () => { setProject(p.id); await new Promise(r => setTimeout(r)); const r = await act.team('github-connect', { project: p.id }); if (r?.url) location.href = r.url }}>Connect GitHub</button>}{all.admin && <button type="button" className="n-icon" aria-label={`Change ${p.name}`} onClick={() => setEdit(p)}>{I.gear}</button>}</footer></article>) })}
      {all.admin && <button type="button" className="pj-card pj-new" data-hop="var(--accent)" data-id="new" onClick={() => setEdit('new')}>{I.plus}<b>New project</b><span className="cap">Another repo, with its own agents, notes and jobs</span></button>}</Hop>
    <Panel title="Your teams" flush side={!making && <button className="n-btn sm" onClick={() => setMaking(true)}>{I.plus} New team</button>}>
      {making && <div className="n-pb" style={{ maxWidth: 440 }}>{all.team === null ? <p className="n-say">You work alone in this space. <a href="#team">Turn it into a team</a>, and your projects come along.</p> : <Form button="Create team" disabled={team.trim().length < 2} extra={<button type="button" className="n-btn quiet" onClick={() => setMaking(false)}>Cancel</button>} run={async () => { if (await act.team('team-new', { name: team.trim() }, 'Your new team is ready.')) { setMaking(false); go('projects') } }}><Field id="nt2" label="Team name" hint="A separate team with its own people, projects and credits. You become its admin."><input id="nt2" autoFocus className="n-in" maxLength={40} value={team} onChange={e => setTeam(e.target.value)} /></Field></Form>}</div>}
      <ul className="n-rows"><li><span className="pj-tile team" aria-hidden="true">{I.team}</span><span className="grow"><b>{all.team ?? 'Just you'}</b><span className="cap">{all.people.length === 1 ? 'Only you' : all.people.map(p => person(p.id).name).join(', ')}</span></span><Tag s="done">Open now</Tag></li>
        {all.spaces.map(s => <li key={s.id}><span className="pj-tile team" aria-hidden="true">{I.team}</span><span className="grow"><b>{s.name}</b></span><Do className="n-btn sm" wait="Opening" run={async () => { if (await act.team('switch', { space: s.id })) go('home') }}>Switch</Do></li>)}</ul></Panel>
    {edit && <Edit key={edit === 'new' ? 'new' : edit.id} p={edit === 'new' ? undefined : edit} close={() => { setEdit(null); if (page !== 'projects') go('projects') }} />}
  </>)
}

type Hit = { id: string; name: string; hint: string; icon: ReactNode; hue: string; run: () => void; words: string }
/** Search over everything: pages, projects, jobs, notes and teams. Ctrl K or Cmd K. The frame hops to the line Enter would open. */
export function Find({ close, pages }: { close: () => void; pages: Array<readonly [string, string, ReactNode]> }) {
  const { all, setProject, act } = useStore(), person = usePerson(), box = useRef<HTMLDialogElement>(null), [q, setQ] = useState(''), [at, setAt] = useState(0), list = useRef<HTMLDivElement>(null)
  useEffect(() => { const d = box.current; if (d && !d.open) d.showModal(); return () => d?.close() }, [])
  const to = (page: string) => () => { close(); go(page) }, proj = (id: string) => all.projects.find(p => p.id === id)!
  const every: Hit[] = [
    { id: 'do-hand', name: 'Hand over a job', hint: 'Start', icon: I.hand, hue: 'var(--accent)', run: to('home'), words: 'new task handover' }, ...(all.admin ? [{ id: 'do-proj', name: 'New project', hint: 'Start', icon: I.plus, hue: 'var(--accent)', run: to('projects-new'), words: 'add create' }] : []),
    ...all.projects.map(p => ({ id: 'p' + p.id, name: p.name, hint: 'Project', icon: <Tile p={p} size={22} />, hue: hue(p.colour), run: () => { setProject(p.id); to('space')() }, words: p.repo ?? '' })),
    ...all.talks.slice(0, 40).map(t => ({ id: 'k' + t.id, name: t.title, hint: 'Chat', icon: I.chat, hue: 'var(--mute)', run: to('chat-' + t.id), words: '' })),
    ...all.jobs.filter(j => j.state !== 'draft' || j.owner === all.me).slice(-60).reverse().map(j => ({ id: 'j' + j.id, name: j.title, hint: `${person(j.owner).name}, ${proj(j.project)?.name ?? ''}`, icon: <Face who={j.owner} size={22} />, hue: `var(--c${person(j.owner).colour})`, run: to((j.state === 'draft' ? 'review-' : 'job-') + j.id), words: j.ask + j.branch })),
    ...all.notes.map(n => ({ id: 'n' + n.id, name: n.title, hint: `Note, ${proj(n.project)?.name ?? ''}`, icon: I.note, hue: 'var(--c4)', run: () => { setProject(n.project); to('space')() }, words: n.body })),
    ...pages.map(([id, name, icon]) => ({ id: 'g' + id, name, hint: 'Page', icon, hue: 'var(--mute)', run: to(id), words: '' })), ...all.spaces.map(s => ({ id: 's' + s.id, name: s.name, hint: 'Switch team', icon: I.team, hue: 'var(--c2)', run: async () => { close(); if (await act.team('switch', { space: s.id })) go('home') }, words: 'team' }))]
  const t = q.trim().toLowerCase(), hits = (t ? every.filter(h => (h.name + ' ' + h.hint + ' ' + h.words).toLowerCase().includes(t)).sort((a, b) => Number(b.name.toLowerCase().startsWith(t)) - Number(a.name.toLowerCase().startsWith(t))) : every).slice(0, 40), i = Math.min(at, hits.length - 1)
  useEffect(() => { list.current?.querySelector(`[data-id="${CSS.escape(hits[i]?.id ?? '')}"]`)?.scrollIntoView({ block: 'nearest' }) }, [i, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const key = (e: React.KeyboardEvent) => { const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (d && hits.length) { e.preventDefault(); setAt((i + d + hits.length) % hits.length) } else if (e.key === 'Enter') { e.preventDefault(); hits[i]?.run() } }
  return (
    <dialog ref={box} className="fi" aria-label="Search" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === box.current) close() }}><div className="fi-in">
      <div className="fi-q">{I.find}<input autoFocus value={q} onChange={e => { setQ(e.target.value); setAt(0) }} onKeyDown={key} placeholder="Search jobs, projects, notes and pages" aria-label="Search" role="combobox" aria-expanded="true" aria-controls="fi-l" aria-activedescendant={hits[i] ? 'fi-' + hits[i].id : undefined} /><kbd>Esc</kbd></div>
      <div className="fi-list" ref={list}><Hop at={hits[i]?.id} role="listbox" id="fi-l">{hits.map((h, n) => <div key={h.id} id={'fi-' + h.id} role="option" aria-selected={n === i} data-hop={h.hue} data-id={h.id} className="fi-row" onPointerMove={() => { if (n !== i) setAt(n) }} onClick={h.run}><span className="fi-ic">{h.icon}</span><b>{h.name}</b><span className="cap">{h.hint}</span></div>)}</Hop>{hits.length === 0 && <p className="cap fi-none">Nothing is called that.</p>}</div></div></dialog>)
}
