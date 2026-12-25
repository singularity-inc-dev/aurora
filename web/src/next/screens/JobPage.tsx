import { useEffect, useRef, useState } from 'react'
import { creditsOf, hm, when } from '../plan'
import { go, useJob, usePerson, useStore } from '../store'
import { Do, Donut, Face, Form, Head, I, JOB_WORD, Mark, Meter, Panel, Tabs, Tag, useAgent } from '../ui'
import { Limits } from './Limits'
import { Dropdown } from '../../components/Dropdown'
import { modelName } from '../flow'
import { WorkDots } from '../motion'
import { MiniFlow, doneOf, workOf } from './Flow'
import type { Changes as Ch, Job, Step } from '../types'

type T = 'chat' | 'steps' | 'changes' | 'checks'
const WORD: Record<Step['state'], string> = { waiting: 'Not started', working: 'Building', again: 'Sent back', done: 'Done' }

function Chat({ job }: { job: Job }) {
  const { data, act } = useStore(), person = usePerson(), agent = useAgent(), [text, setText] = useState(''), log = useRef<HTMLDivElement>(null)
  const list = data.messages.filter(m => m.job === job.id), open = ['queued', 'working'].includes(job.state)
  useEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight) }, [list.length])
  return (
    <section className="n-panel j-chat" aria-label="Job chat">
      <div className="j-log" aria-live="polite" ref={log}>
        <div className="j-m"><Face who={job.owner} /><div><span className="who">{person(job.owner).name}<span>handed this over</span></span><p>{job.ask}</p></div></div>
        {list.map(m => { const a = m.from.startsWith('agent:') ? agent(m.from.slice(6)) : null, who = a ? a.owner : m.from.startsWith('agent:') ? job.owner : m.from; return (
          <div key={m.id} className="j-m"><Face who={who} /><div><span className="who">{a ? a.name : m.from.startsWith('agent:') ? 'An agent' : person(who).name}<span>{when(m.at)}{m.typed && ', in Claude Code'}</span></span><p>{m.text}</p></div></div>) })}</div>
      <Form className="j-send" button="Send" wait="Sending" disabled={!text.trim()} run={async () => { if (await act.say(job.id, text.trim())) setText('') }}><label className="vh" htmlFor="say">Message Hardy</label><input id="say" className="n-in" maxLength={2000} value={text} onChange={e => setText(e.target.value)} placeholder={open ? 'Tell Hardy something. The agent reads it before its next step.' : 'Ask Hardy about this job'} /></Form>
    </section>)
}

export function Changes({ job }: { job: Job }) {
  const { act } = useStore(), agent = useAgent(), [got, setGot] = useState<Ch | null>(null), [at, setAt] = useState(0)
  const own = job.steps.flatMap(s => s.files.map(f => ({ ...f, by: s }))), key = job.steps.map(s => s.doneAt).join()
  useEffect(() => { let on = true; if (own.length) act.changes(job.id).then(r => { if (on) setGot(r) }); return () => { on = false } }, [job.id, key]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!own.length) return <div className="n-panel n-empty"><b>No changes yet.</b>Files show up here as soon as a step is accepted.</div>
  const files = got?.files ?? own.map(f => ({ path: f.path, added: f.added, removed: f.removed, diff: [] as string[] })), f = files[Math.min(at, files.length - 1)], s = own.find(o => o.path === f.path)?.by, a = s && agent(s.agent)
  return (
    <section className="n-panel j-files" aria-label="Changed files"><ul>{files.map((x, i) => <li key={x.path + i}><button className={x === f ? 'on' : ''} aria-pressed={x === f} onClick={() => setAt(i)}><code>{x.path}</code><span className="cap num"><span className="add">+{x.added}</span> <span className="del">-{x.removed}</span></span></button></li>)}</ul>
      <div style={{ minWidth: 0 }}><div className="n-ph" style={{ paddingBottom: 14, borderBottom: '1px solid var(--line)' }}><code>{f.path}</code><span className="n-ph-side">{s && `${s.title}${a ? `, ${a.name}` : ''}`}{got?.link && <a href={got.link} target="_blank" rel="noopener noreferrer">Open on GitHub</a>}</span></div>
        {f.diff.length ? <div className="j-diff">{f.diff.map((l, i) => <div key={i} className={l[0] === '+' ? 'a' : l[0] === '-' ? 'd' : l[0] === '@' ? 'h' : ''}>{l || ' '}</div>)}</div> : <p className="n-empty">{got ? got.why ?? 'GitHub shows no lines for this file.' : 'Reading the lines from GitHub'}</p>}</div></section>)
}

export const Checks = ({ job }: { job: Job }) => (
  <Panel flush><ul className="n-rows">{job.checks.map(c => <li key={c.id}><Mark s={c.state} /><span className="grow"><b>{c.text}</b><span className="cap">{c.proof ?? c.how}</span></span><Tag s={c.state}>{{ pass: 'Passed', fail: 'Failed', waiting: 'Not run yet', you: 'You decide' }[c.state]}</Tag></li>)}</ul></Panel>)

/** A job that stopped: by the person, or because it could not go on. What is finished is kept either way. */
export function Stuck({ job }: { job: Job }) {
  const { data, act } = useStore(), [lim, setLim] = useState(false), done = job.steps.filter(s => s.state === 'done').length, over = job.agentSpent >= job.cap
  return <div className={'n-say ' + (job.stopped ? '' : 'bad')}><b style={{ fontWeight: 600 }}>{job.stopped ? (job.owner === data.me ? 'You stopped it.' : job.why) : 'Hardy stopped.'}</b>{!job.stopped && ` ${job.why}`}{done > 0 && ` ${done} of ${job.steps.length} steps are done and kept.`}
    {job.owner === data.me && (lim ? <Limits job={job} done={() => setLim(false)} /> : <div className="tk-act">{over ? <button className="n-btn go sm" onClick={() => setLim(true)}>Raise the limit</button> : <Do className="n-btn go sm" run={() => act.retry(job.id)}>{job.stopped ? 'Continue' : 'Try again'}</Do>}{!over && <button className="n-btn sm quiet" onClick={() => setLim(true)}>Change limits</button>}<Do className="n-btn sm quiet" ask="Press again to drop it" run={() => act.decline(job.id, 'Declined')}>Drop this job</Do></div>)}</div>
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], EVERY: Record<string, number[]> = { night: [0, 1, 2, 3, 4, 5, 6], week: [1, 2, 3, 4, 5] }
const saysDays = (d: number[]) => (d.length === 7 ? 'Every day' : d.join() === '1,2,3,4,5' ? 'Monday to Friday' : d.map(x => DAYS[x]).join(', '))
/** The same agreed card, handed over again by itself. */
function Again({ job }: { job: Job }) {
  const { data, act } = useStore(), mine = data.repeats.find(r => r.id === job.repeat || r.title === job.title), [open, setOpen] = useState(false), [days, setDays] = useState('night'), [time, setTime] = useState('22:00'), tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  if (mine) return <Panel title="Repeats"><p>{saysDays(mine.days)} at <span className="num">{mine.time}</span>. {mine.on ? <>Next: {when(mine.next)}.</> : 'Paused.'}</p>{mine.skipped && <p className="cap" style={{ marginTop: 6 }}>Skipped last time: {mine.skipped}.</p>}{mine.owner === data.me && <div className="tk-act"><Do className="n-btn sm" run={() => act.repeat({ repeat: mine.id, on: !mine.on })}>{mine.on ? 'Pause' : 'Switch on'}</Do><Do className="n-btn sm quiet" ask="Press again" run={() => act.repeat({ repeat: mine.id, remove: true }, 'It no longer repeats.')}>Remove</Do></div>}</Panel>
  return <Panel title="Repeat">{!open ? <><p className="cap">Hand the same card over again by itself, for work that never ends: links, updates, small clean-ups.</p><button className="n-btn sm" style={{ marginTop: 12 }} onClick={() => setOpen(true)}>{I.again} Repeat this job</button></>
    : <Form button="Repeat it" extra={<button type="button" className="n-btn quiet" onClick={() => setOpen(false)}>Cancel</button>} run={async () => { if (await act.repeat({ id: job.id, days: EVERY[days] ?? [Number(days)], time, tz }, 'It repeats from now on.')) setOpen(false) }}><div className="jp-again"><label className="vh" htmlFor="rd">Days</label><span className="n-dd"><Dropdown id="rd" label="Days" value={days} onChange={setDays} options={[{ value: 'night', label: 'Every day' }, { value: 'week', label: 'Monday to Friday' }, ...[1, 2, 3, 4, 5, 6, 0].map(d => ({ value: String(d), label: `Every ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]}` }))]} /></span><label className="vh" htmlFor="rt">Time</label><input id="rt" type="time" className="n-in num" value={time} onChange={e => setTime(e.target.value)} /></div><p className="cap">It waits while the last one is still undecided. Each run costs Hardy's credits again. Your agent has to be running at that time.</p></Form>}</Panel>
}
/** For a shift change or a holiday: the job, its plan and everything done so far go to a teammate, once they say yes. */
function Pass({ job }: { job: Job }) {
  const { data, act } = useStore(), person = usePerson(), others = data.people.filter(p => p.id !== data.me), [to, setTo] = useState(others[0]?.id ?? '')
  if (!others.length || job.state === 'approved' || job.state === 'declined') return null
  return <Panel title="Pass it on">{job.pass ? <><p>Offered to {person(job.pass.to).name}. It stays yours until they say yes.</p><Do className="n-btn sm" run={() => act.pass(job.id, null)}>Take it back</Do></> : <><p className="cap">Going off shift? A teammate takes over the job, its plan and everything done so far.</p><div className="jp-again" style={{ marginTop: 12 }}><label className="vh" htmlFor="pt">Teammate</label><span className="n-dd"><Dropdown id="pt" label="Teammate" value={to} onChange={setTo} options={others.map(p => ({ value: p.id, label: p.name }))} /></span><Do className="n-btn sm" run={() => act.pass(job.id, to)}>Offer it</Do></div></>}</Panel>
}

export default function JobPage({ id }: { id: string }) {
  const job = useJob(id), { data, all, act, project } = useStore(), person = usePerson(), agent = useAgent(), [tab, setTab] = useState<T>('chat')
  if (!job) return <div className="n-panel n-empty"><b>This job does not exist.</b><button className="n-btn" onClick={() => go('queue')}>Open the queue</button></div>
  const done = job.steps.filter(s => s.state === 'done').length, pass = job.checks.filter(c => c.state === 'pass').length, hardy = job.spend.find(s => s.who === 'hardy')!.credits, mine = job.owner === data.me
  const told = [...new Set([job.owner, ...data.people.filter(p => p.role === 'admin').map(p => p.id)])], on = data.channels.filter(c => c.on && c.connected)
  return (<>
    <Head title={job.title} sub={job.outcome}>{mine && job.state === 'ready' && <button className="n-btn go" onClick={() => go('result-' + job.id)}>Decide</button>}{mine && job.state === 'draft' && <button className="n-btn go" onClick={() => go('review-' + job.id)}>Review</button>}{mine && ['working', 'queued'].includes(job.state) && <Do ask="Press again to stop" run={() => act.stop(job.id)}>{job.state === 'queued' ? 'Take out of the queue' : 'Stop this job'}</Do>}</Head>
    {job.state === 'stuck' && <Stuck job={job} />}
    <a className="jp-flow" href={'#flow-' + job.id} title="Open the whole workflow"><WorkDots state={workOf(job)} fill={doneOf(job)} size={40} /><MiniFlow job={job} /><span className="cap">{I.branch}<code>{job.branch}</code> from <code>{job.base ?? project.main ?? 'main branch'}</code></span><span className="fb-open">{I.grow}<span>Expand</span></span></a>
    <dl className="n-stats"><div><dt>Now</dt><dd style={{ fontSize: 15, lineHeight: '29px' }}><Tag s={job.state}>{JOB_WORD[job.state]}</Tag></dd></div><div><dt>Steps</dt><dd>{done}<small>of {job.steps.length} done</small></dd></div><div><dt>Checks</dt><dd>{pass}<small>of {job.checks.length} passed</small></dd></div><div><dt>Hardy's credits</dt><dd>{job.state === 'draft' ? 0 : hardy}<small>{creditsOf(job)} expected in all</small></dd></div></dl>
    <Tabs<T> label="Job" value={tab} onPick={setTab} items={[{ id: 'chat', label: 'Chat' }, { id: 'steps', label: 'Steps', count: job.steps.length }, { id: 'changes', label: 'Changes' }, { id: 'checks', label: 'Checks', count: job.checks.length }]} />
    {tab === 'changes' ? <Changes job={job} /> : <div className="n-grid g-32">
      {tab === 'chat' && <Chat job={job} />}
      {tab === 'checks' && <Checks job={job} />}
      {tab === 'steps' && <Panel flush><ul className="n-rows j-steps">{job.steps.map((p, i) => { const a = agent(p.agent); return (
        <li key={p.id}><span className={'j-n ' + p.state}>{p.state === 'done' ? I.check : i + 1}</span><span className="grow"><b>{p.title}</b><span className="cap">{a?.name ?? 'No agent'}, {modelName(all, p.model, a?.tool)}{p.effort ? `, ${p.effort} effort` : ''}, {hm(p.minutes)} expected{p.tries > 1 ? `, try ${p.tries}` : ''}</span>{(p.reason || p.summary) && <p style={{ marginTop: 6 }}>{p.reason ?? p.summary}</p>}</span><Tag s={p.state}>{p.state === 'working' && a?.state === 'offline' ? 'Agent is offline' : WORD[p.state]}</Tag></li>) })}</ul></Panel>}
      <div className="n-col">
        <Panel title="Agents' credits so far" className="tall"><div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }} className="num"><b>{job.agentSpent}</b><span className="cap">stops at {job.cap}</span></div><Meter value={job.agentSpent} of={job.cap} label="Credits used" /><p className="cap" style={{ marginTop: 10 }}>As reported by the agents. Codex does not report its use, so it shows as 0.</p><div style={{ marginTop: 24 }}><Donut rows={job.spend} size={128} label="Expected credits" /></div></Panel>
        {mine && <Pass job={job} />}{mine && job.writes.length > 0 && <Again job={job} />}
        <Panel title="Told about each step"><ul className="rv-people">{told.map(p => <li key={p}><Face who={p} /><span><b>{person(p).name}</b><span className="cap">{p === job.owner ? 'Handed it over' : 'Admin'}</span></span></li>)}</ul>
          <p className="cap" style={{ marginTop: 14 }}>{on.length ? `By ${on.map(c => c.name).join(', ')}.` : 'No place is connected yet, so reports only show in Aurora.'} <a href="#preferences">Change</a></p></Panel>
      </div></div>}
  </>)
}
