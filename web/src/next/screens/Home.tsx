import { useEffect, useMemo, useRef, useState } from 'react'
import { Dropdown } from '../../components/Dropdown'
import Hardy, { type Mood } from '../Hardy'
import { creditsOf, hm, minutesOf, until } from '../plan'
import { go, usePerson, useStore } from '../store'
import { Do, Face, I, useAgent } from '../ui'
import { HandCard } from './Review'
import { Stuck } from './JobPage'
import { Limits } from './Limits'
import type { Job } from '../types'

const part = (h: number) => (h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 18 ? 'Good afternoon' : 'Good evening')
const KEEP = 'aurora-unsent-job', TALK = 'aurora-talk-'
const read = (k: string) => { try { return localStorage.getItem(k) ?? '' } catch { return '' } }
const write = (k: string, v: string) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k) } catch { /* private window */ } }
/** Puts the same words in the box on Home again, for a job that was declined or clashed. */
export const handOverAgain = (job: Job) => { write(KEEP, job.ask); go('home') }

/** One job in the conversation: what the person said, then where it stands, then what Hardy and the agents said last. */
function Talk({ job, message }: { job: Job; message: () => void }) {
  const { data, act } = useStore(), person = usePerson(), agent = useAgent(), [lim, setLim] = useState(false)
  const at = job.steps.findIndex(s => s.state !== 'done'), step = job.steps[at], done = job.steps.filter(s => s.state === 'done').length, a = step && agent(step.agent), first = job.after.length ? data.jobs.find(j => j.id === job.after[0]) : undefined
  const pass = job.checks.filter(c => c.state === 'pass').length, you = job.checks.filter(c => c.state === 'you').length, said = data.messages.filter(m => m.job === job.id), tail = said.slice(-4), off = a && (a.state === 'offline' || a.state === 'new')
  const dots = <span className="tk-dots" role="img" aria-label={`${done} of ${job.steps.length} steps done`}>{job.steps.map(s => <i key={s.id} className={s.state} />)}</span>
  return (<>
    <div className="tk-me"><p>{job.ask}</p></div>
    <div className="tk-hardy">{job.state === 'working' ? <Hardy mood={off ? 'sleep' : 'work'} fill={done / job.steps.length} size={46} label={`${done} of ${job.steps.length} steps done`} /> : <Face who="hardy" size={34} />}<div className="tk-b">
      {job.state === 'draft' && <><p>I have read it. About {hm(minutesOf(job))} of work and {creditsOf(job)} credits. Nothing has started.</p><div className="tk-act"><button className="n-btn go sm" onClick={() => go('review-' + job.id)}>Open the card</button></div></>}
      {job.state === 'queued' && <><p><b>{job.title}</b> is in line{first ? ` behind "${first.title}"` : ''}. It starts by itself.</p><div className="tk-act"><Do className="n-btn sm" run={() => act.stop(job.id)}>Take it out</Do><button className="n-btn sm quiet" onClick={() => go('queue')}>See the queue</button></div></>}
      {job.state === 'working' && <section className="tk-run" aria-label={`${job.title}, running`}><header><b>{job.title}</b>{dots}</header>
        <p>Step {at + 1} of {job.steps.length}: {step?.title}{a && <span className="cap"> with {a.name.replace(/^Your/, 'your')}</span>}</p>
        <p className="cap num">{job.agentSpent} of {job.cap} credits used{job.endsAt && `. Stops ${until(job.endsAt)} at the latest`}</p>
        {off && <p className="n-say warn">{a.name} is not running, so the job waits. Start the helper on that computer. <a href="#agents">How</a></p>}
        {lim ? <Limits job={job} done={() => setLim(false)} /> : <div className="tk-act"><Do className="n-btn sm stop" wait="Stopping" run={() => act.stop(job.id)}>{I.stop} Stop</Do><button className="n-btn sm quiet" onClick={message}>Message</button><button className="n-btn sm quiet" onClick={() => setLim(true)}>Change limits</button><button className="n-btn sm quiet" onClick={() => go('job-' + job.id)}>Details</button></div>}</section>}
      {job.state === 'ready' && <><p><b>{job.title}</b> is done. {pass} checks passed{you ? ` and ${you} ${you === 1 ? 'is' : 'are'} for you to judge` : ''}.</p><div className="tk-act"><button className="n-btn go sm" onClick={() => go('result-' + job.id)}>See the proof</button></div></>}
      {job.state === 'stuck' && <><p style={{ marginBottom: 10 }}><b>{job.title}</b></p><Stuck job={job} /></>}
      {job.state === 'approved' && <p className="cap">Approved: {job.title}.</p>}{job.state === 'declined' && <p className="cap">Declined: {job.title}. <button className="n-a" onClick={() => handOverAgain(job)}>Hand it over again</button></p>}
      {tail.length > 0 && <ul className="tk-said">{said.length > tail.length && <li><a className="cap" href={'#job-' + job.id}>See the whole chat</a></li>}{tail.map(m => { const g = m.from.startsWith('agent:') ? agent(m.from.slice(6))?.name ?? 'An agent' : m.from === data.me ? 'You' : person(m.from).name; return <li key={m.id}><b>{m.from === 'hardy' ? 'Hardy' : g}</b> {m.text}</li> })}</ul>}
    </div></div></>)
}

/** Home is one conversation with Hardy. Write the job, check the card, press Go. `card` is the job whose card is open, `words` the draft whose words are being changed. */
export default function Home({ card, words }: { card?: string; words?: string }) {
  const { data, act } = useStore(), me = usePerson()(data.me), box = useRef<HTMLTextAreaElement>(null), end = useRef<HTMLDivElement>(null), gone = useRef(false)
  const [ids, setIds] = useState<string[]>(() => { try { return JSON.parse(read(TALK + data.me) || '[]') } catch { return [] } }), [text, setText] = useState(read(KEEP)), [busy, setBusy] = useState<string | null>(null), [to, setTo] = useState('')
  const talk = ids.map(id => data.jobs.find(j => j.id === id)).filter((j): j is Job => !!j), draft = data.jobs.find(j => j.id === card && j.state === 'draft' && j.owner === data.me), change = data.jobs.find(j => j.id === words && j.state === 'draft' && j.owner === data.me)
  const add = (id: string) => setIds(l => { const n = [...l.filter(x => x !== id), id].slice(-8); write(TALK + data.me, JSON.stringify(n)); return n })
  useEffect(() => { if (card && !ids.includes(card) && data.jobs.some(j => j.id === card && j.owner === data.me)) add(card) }, [card]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (change) { setTo(''); setText(change.ask); box.current?.focus() } }, [change?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!change) write(KEEP, text) }, [text, change])
  useEffect(() => { const b = box.current; if (b) { b.style.height = 'auto'; b.style.height = Math.min(b.scrollHeight, 220) + 'px' } }, [text])
  const key = talk.map(j => j.id + j.state).join() + busy + card; useEffect(() => { const t = setTimeout(() => { if (talk.length || busy) end.current?.scrollIntoView({ block: 'end' }) }, 60); return () => clearTimeout(t) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = talk.filter(j => ['queued', 'working', 'ready', 'stuck'].includes(j.state)), job = open.find(j => j.id === to), t = text.trim(), can = !busy && (job ? t.length > 0 : t.length >= 8)
  const send = async () => {
    if (!can) return
    gone.current = false; setBusy(t); setText('')
    if (job) { if (!(await act.say(job.id, t))) setText(t); setBusy(null); return }
    const id = await act.read({ ask: t, ...(change ? { id: change.id } : {}) }); setBusy(null)
    if (gone.current) { if (id && !change) void act.drop(id); setText(t); return }
    if (id) { add(id); go('review-' + id) } else setText(t)
  }
  const running = data.jobs.some(j => j.state === 'working' && j.owner === data.me), mood: Mood = talk.some(j => j.state === 'stuck') ? 'stuck' : running ? 'work' : 'idle'
  const start = useMemo(() => [{ done: data.agents.some(a => a.owner === data.me), to: 'agents', b: 'Connect your Claude Code or Codex' }, { done: !!data.repo, to: 'team', b: 'Link your GitHub project' }, { done: data.email.checked || !data.on.mail, to: 'preferences-account', b: 'Check your email address' }], [data]), left = start.filter(s => !s.done)
  return (
    <div className="hm">
      {talk.length === 0 && !busy ? <div className="hm-empty"><Hardy mood={mood} size={104} /><h1>{part(new Date().getHours())}, {me.name}.</h1><p>Tell Hardy what should be finished when you come back.</p>
        {left.length > 0 && <ul className="hm-left">{left.map(s => <li key={s.b}><a href={'#' + s.to}>{s.b}{I.hand}</a></li>)}</ul>}</div>
        : <div className="hm-talk" aria-live="polite"><button className="n-btn sm quiet hm-new" onClick={() => { setIds([]); write(TALK + data.me, ''); setTo('') }}>{I.plus} New conversation</button>
          {talk.map(j => <Talk key={j.id} job={j} message={() => { setTo(j.id); box.current?.focus() }} />)}
          {busy && <><div className="tk-me"><p>{busy}</p></div><div className="tk-hardy"><Face who="hardy" size={34} /><div className="tk-b"><p className="tk-wait">{job ? 'Passing it on' : 'Reading your job and working out exactly what you mean'}<i /><i /><i /></p>{!job && <div className="tk-act"><button className="n-btn sm quiet" onClick={() => { gone.current = true; setBusy(null); setText(busy) }}>Cancel</button></div>}</div></div></>}
          <div ref={end} className="hm-end" /></div>}
      <form className="hm-box" onSubmit={e => { e.preventDefault(); void send() }}>
        {change && <p className="hm-note cap">Changing the words of "{change.title}". <button type="button" className="n-a" onClick={() => { setText(''); go('home') }}>Cancel</button></p>}
        <label className="vh" htmlFor="hm">{job ? `Message about ${job.title}` : 'What should be finished when you come back?'}</label>
        <textarea id="hm" ref={box} rows={1} maxLength={job ? 2000 : 4000} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() } }} placeholder={job ? `Tell Hardy something about "${job.title}"` : 'What should be finished when you come back?'} />
        <div className="hm-bar">{open.length > 0 && !change && <><label className="vh" htmlFor="to">This is</label><span className="n-dd"><Dropdown id="to" label="What is this about" value={job ? to : 'new'} onChange={v => setTo(v === 'new' ? '' : v)} options={[{ value: 'new', label: 'New job' }, ...open.map(j => ({ value: j.id, label: `About: ${j.title}` }))]} /></span></>}
          <span className="cap">{job ? (job.state === 'working' ? 'The agent reads it before its next step.' : 'Hardy answers here.') : 'Nothing starts until you press Go.'}</span><button className="hm-send" disabled={!can} aria-label="Send">{I.up}</button></div>
      </form>
      {draft && <HandCard key={draft.id} job={draft} close={() => go('home')} />}
    </div>)
}
