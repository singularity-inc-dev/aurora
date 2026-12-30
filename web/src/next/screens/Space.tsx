import { useEffect, useRef, useState } from 'react'
import { MiniFlow } from './Flow'
import { hm, minutesOf, when } from '../plan'
import { DotMatrix, Pointer, Stream } from '../motion'
import { usePresence } from '../presence'
import { go, usePerson, useStore } from '../store'
import { Do, Face, Faces, Field, Form, Head, I, Panel, Tag, useAgent } from '../ui'
import type { Job, Note } from '../types'

const LANES: Array<{ id: string; title: string; of: Job['state'][]; none: string }> = [
  { id: 'line', title: 'In line', of: ['draft', 'queued'], none: 'Nothing waits.' }, { id: 'work', title: 'Working', of: ['working'], none: 'No agent is working.' },
  { id: 'you', title: 'Needs a person', of: ['ready', 'stuck'], none: 'Nothing to decide.' }, { id: 'done', title: 'Done', of: ['approved', 'declined'], none: 'Nothing decided yet.' }]

function Card({ job }: { job: Job }) {
  const { data } = useStore(), person = usePerson(), agent = useAgent(), s = job.steps.find(x => x.state !== 'done'), a = s && agent(s.agent)
  return (
    <a className={'sp-card ' + job.state} data-card={job.id} href={'#' + (job.state === 'draft' && job.owner === data.me ? 'review-' : job.state === 'ready' && job.owner === data.me ? 'result-' : 'job-') + job.id}>
      <b>{job.title}</b>
      {job.state === 'working' && s && <span className="cap">{s.title}, {hm(minutesOf(job))} left</span>}{job.state === 'stuck' && <span className="cap">{job.stopped ? 'Stopped' : 'Stuck'}</span>}{job.state === 'ready' && <span className="cap">{job.checks.filter(c => c.state === 'pass').length} checks passed</span>}{job.state === 'draft' && <span className="cap">Waits for {job.owner === data.me ? 'your' : person(job.owner).name + "'s"} Go</span>}
      {['working', 'queued', 'stuck'].includes(job.state) && <MiniFlow job={job} />}
      <span className="sp-foot"><Faces ids={[...new Set([job.owner, ...(a && job.state === 'working' ? [a.owner] : [])])]} size={22} />{job.base && <span className="sp-br">{I.branch}{job.base}</span>}{job.pass && <Tag s="you">Offered to {person(job.pass.to).name}</Tag>}</span>
    </a>)
}

function Chat() {
  const { data, act } = useStore(), person = usePerson(), agent = useAgent(), [text, setText] = useState(''), log = useRef<HTMLDivElement>(null), first = useRef(new Set(data.chat.map(c => c.id)))
  useEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight) }, [data.chat.length])
  return (
    <section className="n-panel sp-chat" aria-label="Team chat"><div className="n-ph"><h2>Team chat</h2><div className="n-ph-side">Write "Hardy" to ask him</div></div>
      <div className="sp-log" ref={log} aria-live="polite">{data.chat.length === 0 && <p className="cap">Say hello. Everyone in {data.team ?? 'your space'} reads this, and Hardy answers when you write his name.</p>}
        {data.chat.map(c => { const a = c.from.startsWith('agent:') ? agent(c.from.slice(6)) : null, me = c.from === data.me; return <div key={c.id} className={'sp-say' + (me ? ' me' : '')}>{!me && <Face who={a ? a.owner : c.from.startsWith('agent:') ? 'someone' : c.from} size={26} />}<div><span className="cap">{me ? 'You' : a ? a.name : c.from.startsWith('agent:') ? 'An agent' : person(c.from).name}, {when(c.at)}</span><p>{c.from === 'hardy' ? <Stream text={c.text} play={!first.current.has(c.id)} /> : c.text}</p></div></div> })}</div>
      <Form className="j-send" button="Send" wait="Sending" disabled={!text.trim()} run={async () => { if (await act.chat(text.trim())) setText('') }}><label className="vh" htmlFor="sc">Message to the team</label><input id="sc" className="n-in" maxLength={2000} value={text} onChange={e => setText(e.target.value)} placeholder="Message your team" /></Form>
    </section>)
}

/** What every agent of this project reads before it starts. People write it; agents add what they find out. */
function Notes() {
  const { data, act } = useStore(), [open, setOpen] = useState<Note | 'new' | null>(null), [title, setTitle] = useState(''), [body, setBody] = useState('')
  const edit = (n: Note | 'new') => { setOpen(n); setTitle(n === 'new' ? '' : n.title); setBody(n === 'new' ? '' : n.body) }
  return (
    <Panel title="Shared notes" icon={I.note} sub="Every agent reads these first" side={open ? null : <button className="n-btn sm" onClick={() => edit('new')}>{I.plus} New note</button>}>
      {open ? <Form button="Save" disabled={title.trim().length < 2} extra={<><button type="button" className="n-btn quiet" onClick={() => setOpen(null)}>Cancel</button>{open !== 'new' && <Do className="n-btn quiet" ask="Press again to delete" run={async () => { if (await act.dropNote(open.id)) setOpen(null) }}>Delete</Do>}</>} run={async () => { if (await act.note({ ...(open === 'new' ? {} : { id: open.id, rev: open.rev }), title: title.trim(), body: body.trim() })) setOpen(null) }}>
        <Field id="nt" label="Title"><input id="nt" className="n-in" maxLength={80} value={title} onChange={e => setTitle(e.target.value)} placeholder="How we run the tests" /></Field><Field id="nb" label="Note" hint="Every agent in this project reads it before it starts. Never write passwords here."><textarea id="nb" className="n-in" rows={8} maxLength={6000} value={body} onChange={e => setBody(e.target.value)} /></Field></Form>
        : data.notes.length === 0 ? <p className="cap">Nothing yet. Write down what a new teammate would ask on the first day: how the tests run, where settings live, what never to touch. Agents add what they find out.</p>
          : <ul className="sp-notes">{data.notes.map(n => <li key={n.id}><button type="button" onClick={() => edit(n)}><b>{n.title}</b><p>{n.body}</p><span className="cap">{n.by}, {when(n.at)}</span></button></li>)}</ul>}</Panel>)
}

/** What this project knows about itself: the notes people and agents wrote, the rules, and who owns which files. */
export function Memory() {
  const { data, project } = useStore(), person = usePerson()
  return (<><Head title="Memory" sub={`What Hardy and every agent know about ${project.name} before they start.`} />
    <div className="n-grid g-32"><Notes /><div className="n-col"><Panel title="Rules" icon={I.ledger} sub="From you and from declined jobs" side={<a className="n-btn sm" href="#rules">Change</a>} flush><ul className="n-rows">{data.rules.map(r => <li key={r.id}><span className="grow">{r.text}<span className="cap">{r.from}, {when(r.at)}</span></span></li>)}{!data.rules.length && <li className="cap">No rules yet.</li>}</ul></Panel>
      <Panel title="File owners" icon={I.folder} sub="Their job goes first in a clash" side={<a className="n-btn sm" href="#team">Change</a>} flush><ul className="n-rows">{data.areas.map(a => <li key={a.path}><code className="grow">{a.path}</code><Face who={a.owner} size={24} /><span>{person(a.owner).name}</span></li>)}{!data.areas.length && <li className="cap">Nobody owns a folder yet.</li>}</ul></Panel></div></div></>)
}

/** The whole team and its agents around one project: the board, who is here, the chat and the notes. */
export default function Space() {
  const stage = useRef<HTMLDivElement>(null), { data, project } = useStore(), person = usePerson(), agent = useAgent(), { here, live } = usePresence('space', stage), [spots, setSpots] = useState<Record<string, { x: number; y: number }>>({}), working = data.jobs.filter(j => j.state === 'working'), key = working.map(j => j.id + j.steps.filter(s => s.state === 'done').length).join() + live.map(l => l.job).join()
  useEffect(() => { const box = stage.current; if (!box) return; const o = box.getBoundingClientRect(), n: typeof spots = {}; for (const l of live) { const r = box.querySelector(`[data-card="${CSS.escape(l.job)}"]`)?.getBoundingClientRect(); if (r) n[l.agent] = { x: r.left - o.left + r.width * 0.62, y: r.top - o.top + r.height * 0.62 } } setSpots(n) }, [key])
  const size = stage.current?.getBoundingClientRect(), on = new Set(here.map(h => h.who)), crew = data.agents.filter(a => a.state === 'working' || a.state === 'ready')
  return (<>
    <Head title={project.name} sub={data.team ? `${data.team}. ${on.size ? `${[...on].map(w => person(w).name).join(' and ')} ${on.size === 1 ? 'is' : 'are'} here with you.` : 'Only you are here right now.'}` : 'Your own space. Make a team to work here together.'}>
      <span className="sp-people">{data.people.map(p => <span key={p.id} className={on.has(p.id) || p.id === data.me ? 'on' : ''} title={`${p.name}${on.has(p.id) || p.id === data.me ? ', here now' : ''}`}><Face who={p.id} size={32} /></span>)}</span><button className="n-btn" onClick={() => go('team')}>{I.plus} {data.team ? 'Invite' : 'Make a team'}</button>{working.length > 0 && <button className="n-btn" onClick={() => go('live')}>{I.live} Watch live</button>}</Head>
    <div className="sp-board" ref={stage}>{LANES.map(l => { const jobs = data.jobs.filter(j => l.of.includes(j.state)); return <section key={l.id} aria-label={l.title}><h2>{l.title}<span className="num">{jobs.length}</span></h2>{jobs.length ? (l.id === 'done' ? jobs.slice(-6).reverse() : jobs).map(j => <Card key={j.id} job={j} />) : <p className="cap">{l.none}</p>}</section> })}
      <div className="lv-over" aria-hidden="true">{live.map(l => { const a = agent(l.agent), p = spots[l.agent]; return a && p ? <Pointer key={l.agent} name={a.name} colour={`var(--c${person(a.owner).colour})`} x={Math.min(p.x, (size?.width ?? 9999) - 145)} y={p.y} /> : null })}{size && here.filter(h => h.page === 'space' && h.x !== null).map(h => <Pointer key={h.who} name={person(h.who).name} colour={`var(--c${person(h.who).colour})`} x={Math.min(h.x! * size.width, size.width - 90)} y={h.y! * size.height} />)}</div></div>
    <div className="n-grid g-32"><Chat /><div className="n-col">
      <Panel title="Agents here" icon={I.agents} sub={`${crew.length} running`} flush side={<a href="#agents">Manage</a>}>{crew.length === 0 ? <div className="sp-none"><DotMatrix glyph="link" size={84} /><p className="cap">{data.agents.length ? 'No agent is running right now.' : 'No agent is connected to this project yet.'} <a href="#agents">Connect one</a></p></div> : <ul className="n-rows">{crew.map(a => <li key={a.id}><Face who={a.owner} size={28} /><span className="grow"><b>{agent(a.id)?.name}</b></span><Tag s={a.state === 'working' ? 'working' : 'done'}>{a.state === 'working' ? 'Working' : 'Ready'}</Tag></li>)}</ul>}</Panel></div></div>
  </>)
}
