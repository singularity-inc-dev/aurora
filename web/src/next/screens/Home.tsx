import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import gsap from 'gsap'
import { Dropdown } from '../../components/Dropdown'
import Hardy, { type Mood } from '../Hardy'
import { creditsOf, hm, minutesOf, planOf, until } from '../plan'
import { modelName } from '../flow'
import { DotMatrix, Stream, still } from '../motion'
import { useBranches } from './Projects'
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

/** What a person wrote, springing up from the box it was typed in. */
function Mine({ text, fresh }: { text: string; fresh?: boolean }) {
  const el = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (fresh && el.current && !still()) gsap.fromTo(el.current, { y: 150, x: -30, scale: 0.9, opacity: 0, transformOrigin: '100% 100%' }, { y: 0, x: 0, scale: 1, opacity: 1, duration: 0.85, ease: 'back.out(1.25)', clearProps: 'all' }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return <div className={'tk-me' + (fresh ? ' fresh' : '')} ref={el}><p>{text}</p></div>
}

/** What Hardy really did while reading, ticked off one after another. Then the card opens. */
function Readout({ job, done }: { job: Job; done: () => void }) {
  const { data, all, project } = useStore(), agent = useAgent(), box = useRef<HTMLOListElement>(null), end = useRef(done); end.current = done
  const clash = useMemo(() => { const p = planOf(data.jobs, data.areas); return p.clashes.filter(c => c.second === job.id || c.first === job.id).length }, []), s = job.steps[0], a = s && agent(s.agent) // eslint-disable-line react-hooks/exhaustive-deps
  const rows: Array<[ReactNode, string, string]> = [
    [I.note, 'Read your words', `${job.asked.length} ${job.asked.length === 1 ? 'thing' : 'things'} asked, ${job.guesses.length} filled in`],
    [I.folder, `Looked at ${project.name}`, job.seen ? `${job.seen} file names, from ${job.base ?? project.main ?? 'the main branch'}` : project.connected ? 'No file names came back' : 'File names are hidden until GitHub is connected'],
    [I.queue, 'Compared it with the open jobs', clash ? `${clash} share files, so I sorted the order` : 'No clash'],
    [I.check, 'Wrote the plan and the proof', `${job.steps.length} ${job.steps.length === 1 ? 'step' : 'steps'}, ${job.checks.length} checks${a ? `, ${a.name}, ${modelName(all, s.model, a.tool)}` : ''}`]]
  useLayoutEffect(() => {
    const el = box.current; if (!el) return
    if (still()) { const t = setTimeout(() => end.current(), 500); return () => clearTimeout(t) }
    const t = gsap.timeline({ onComplete: () => end.current() })
    ;[...el.children].forEach((li, i) => { const at = i * 0.36; t.fromTo(li, { y: 20, scale: 0.97, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.5, ease: 'expo.out' }, at).to(li.querySelector('.sp'), { rotation: 360, duration: 0.3, ease: 'none' }, at).set(li.querySelector('.sp'), { opacity: 0 }, at + 0.3).fromTo(li.querySelector('.ok'), { scale: 0 }, { scale: 1, duration: 0.4, ease: 'back.out(2.6)' }, at + 0.3) })
    t.to({}, { duration: 0.35 }); return () => { t.kill() }
  }, [])
  return <div className="tk-hardy"><Face who="hardy" size={34} /><div className="tk-b"><ol className="tk-tools" ref={box}>{rows.map(([icon, t, d]) => <li key={t}><span className="ic">{icon}</span><span className="grow"><b>{t}</b><span className="cap">{d}</span></span><span className="tk-mark"><i className="sp" /><span className="ok">{I.check}</span></span></li>)}</ol></div></div>
}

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

type Said = string | { q: string; a: string }
const PICKS = 'aurora-picks-'
export const EFFORT = [['auto', 'Effort: auto'], ['low', 'Effort: low'], ['medium', 'Effort: medium'], ['high', 'Effort: high'], ['xhigh', 'Effort: extra high']].map(([value, label]) => ({ value, label }))
/** Home is one conversation with Hardy. Write the job, check the card, press Go. `card` is the job whose card is open, `words` the draft whose words are being changed. */
export default function Home({ card, words }: { card?: string; words?: string }) {
  const { data, all, act, project, setProject } = useStore(), me = usePerson()(data.me), box = useRef<HTMLTextAreaElement>(null), end = useRef<HTMLDivElement>(null), gone = useRef(false)
  const [ids, setIds] = useState<Said[]>(() => { try { return JSON.parse(read(TALK + data.me) || '[]') } catch { return [] } }), [text, setText] = useState(read(KEEP)), [busy, setBusy] = useState<{ text: string; kind: 'job' | 'say' | 'ask' } | null>(null), [to, setTo] = useState(''), [reading, setReading] = useState<string | null>(null), [newest, setNewest] = useState(''), [nudge, setNudge] = useState('')
  // Branch, model and effort are remembered for each project in this browser.
  const [picks, setPicks] = useState<{ base?: string; model?: string; effort?: string }>({}), branch = useBranches(project.id), save = (p: typeof picks) => { setPicks(p); write(PICKS + project.id, JSON.stringify(p)) }
  useEffect(() => { try { setPicks(JSON.parse(read(PICKS + project.id) || '{}')) } catch { setPicks({}) } }, [project.id])
  const items = ids.map(x => (typeof x === 'string' ? data.jobs.find(j => j.id === x) : x)).filter((x): x is Job | { q: string; a: string } => !!x), talk = items.filter((x): x is Job => 'state' in x), draft = data.jobs.find(j => j.id === card && j.state === 'draft' && j.owner === data.me), change = data.jobs.find(j => j.id === words && j.state === 'draft' && j.owner === data.me)
  const add = (id: Said) => setIds(l => { const n = [...l.filter(x => x !== id), id].slice(-12); write(TALK + data.me, JSON.stringify(n)); return n })
  useEffect(() => { if (card && !ids.includes(card) && data.jobs.some(j => j.id === card && j.owner === data.me)) add(card) }, [card]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (change) { setTo(''); setText(change.ask); box.current?.focus() } }, [change?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!change) write(KEEP, text) }, [text, change])
  useEffect(() => { const b = box.current; if (b) { b.style.height = 'auto'; b.style.height = Math.min(b.scrollHeight, 220) + 'px' } }, [text])
  const key = talk.map(j => j.id + j.state).join() + ids.length + busy?.text + reading + card; useEffect(() => { const t = setTimeout(() => { if (items.length || busy) end.current?.scrollIntoView({ block: 'end' }) }, 60); return () => clearTimeout(t) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = talk.filter(j => ['queued', 'working', 'ready', 'stuck'].includes(j.state)), job = open.find(j => j.id === to), t = text.trim(), can = !busy && (job ? t.length > 0 : t.length >= 8), canAsk = !busy && !job && !change && t.length > 1
  const missing = (kind: 'job' | 'ask') => { if (busy) return; setNudge(kind === 'ask' ? 'Write your question here first.' : t ? 'Say a little more: what should be finished?' : 'Write here what should be finished, then press Hand over.'); box.current?.focus() }
  const ask = async () => {
    if (!canAsk) return missing('ask')
    setBusy({ text: t, kind: 'ask' }); setText('')
    const past = ids.filter((x): x is { q: string; a: string } => typeof x !== 'string').slice(-4).flatMap(x => [{ me: true, text: x.q }, { me: false, text: x.a }]), a = await act.ask(t, past); setBusy(null)
    if (a) { setNewest(t + a); add({ q: t, a }) } else setText(t)
  }
  const send = async () => {
    if (!can) return missing('job')
    gone.current = false; setBusy({ text: t, kind: job ? 'say' : 'job' }); setText('')
    if (job) { if (!(await act.say(job.id, t))) setText(t); setBusy(null); return }
    const id = await act.read({ ask: t, ...(change ? { id: change.id } : { base: picks.base || null, model: picks.model ?? 'auto', effort: picks.effort ?? 'auto' }) }); setBusy(null)
    if (gone.current) { if (id && !change) void act.drop(id); setText(t); return }
    if (id) { add(id); setNewest(id); setReading(id) } else setText(t)
  }
  const running = data.jobs.some(j => j.state === 'working' && j.owner === data.me), mood: Mood = talk.some(j => j.state === 'stuck') ? 'stuck' : running ? 'work' : 'idle'
  const start = useMemo(() => [{ done: data.agents.some(a => a.owner === data.me), to: 'agents', b: 'Connect your Claude Code or Codex' }, { done: !!data.repo, to: 'team', b: 'Link your GitHub project' }, { done: data.email.checked || !data.on.mail, to: 'preferences-account', b: 'Check your email address' }], [data]), left = start.filter(s => !s.done)
  return (
    <div className="hm">
      {items.length === 0 && !busy ? <div className="hm-empty"><Hardy mood={mood} size={104} /><h1>{part(new Date().getHours())}, {me.name}.</h1><p>Tell Hardy what should be finished in <b>{project.name}</b> when you come back.</p>
        {left.length > 0 && <ul className="hm-left">{left.map(s => <li key={s.b}><a href={'#' + s.to}>{s.b}{I.hand}</a></li>)}</ul>}</div>
        : <div className="hm-talk" aria-live="polite"><button className="n-btn sm quiet hm-new" onClick={() => { setIds([]); write(TALK + data.me, ''); setTo('') }}>{I.plus} New conversation</button>
          {items.map((x, i) => !('state' in x) ? <div key={'q' + i} className="tk-pair"><Mine text={x.q} /><div className="tk-hardy"><Face who="hardy" size={34} /><div className="tk-b"><p><Stream text={x.a} play={newest === x.q + x.a} /></p></div></div></div>
            : reading === x.id ? <div key={x.id} className="tk-pair"><Mine text={x.ask} /><Readout job={x} done={() => { setReading(null); go('review-' + x.id) }} /></div> : <Talk key={x.id} job={x} message={() => { setTo(x.id); box.current?.focus() }} />)}
          {busy && <div className="tk-pair"><Mine text={busy.text} fresh /><div className="tk-hardy think"><DotMatrix glyph={busy.kind === 'job' ? 'glass' : 'arrow'} size={46} turn /><div className="tk-b"><p className="tk-think">{busy.kind === 'say' ? 'Passing it on' : busy.kind === 'ask' ? 'Thinking' : 'Reading your job and working out exactly what you mean'}</p>{busy.kind === 'job' && <div className="tk-act"><button className="n-btn sm quiet" onClick={() => { gone.current = true; setText(busy.text); setBusy(null) }}>Cancel</button></div>}</div></div></div>}
          <div ref={end} className="hm-end" /></div>}
      <div className="hm-dock"><form className={`hm-box${nudge ? ' nudge' : ''}`} onSubmit={e => { e.preventDefault(); void send() }}>
        {change && <p className="hm-note cap">Changing the words of "{change.title}". <button type="button" className="n-a" onClick={() => { setText(''); go('home') }}>Cancel</button></p>}
        <label className="vh" htmlFor="hm">{job ? `Message about ${job.title}` : 'What should be finished when you come back?'}</label>
        <textarea id="hm" ref={box} rows={1} maxLength={job ? 2000 : 4000} value={text} onChange={e => { setText(e.target.value); setNudge('') }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() } }} placeholder={job ? `Tell Hardy something about "${job.title}"` : 'What should be finished when you come back?'} />
        <div className="hm-bar">{open.length > 0 && !change && <><label className="vh" htmlFor="to">This is</label><span className="n-dd"><Dropdown id="to" label="What is this about" value={job ? to : 'new'} onChange={v => setTo(v === 'new' ? '' : v)} options={[{ value: 'new', label: 'New job' }, ...open.map(j => ({ value: j.id, label: `About: ${j.title}` }))]} /></span></>}
          <span className={nudge ? 'cap hm-nudge' : 'cap'} role="status">{nudge ? nudge : job ? (job.state === 'working' ? 'The agent reads it before its next step.' : 'Hardy answers here.') : 'Nothing starts until you press Go.'}</span>
          {job ? <button className="hm-send" disabled={!can} aria-label="Send">{I.up}</button> : <>{!change && <button type="button" className="n-btn quiet hm-ask" disabled={!!busy} onClick={() => void ask()} title="Only ask Hardy something. No job is made.">{I.chat} Ask</button>}<button className="n-btn go hm-hand" disabled={!!busy}>{I.hand} {change ? 'Read again' : 'Hand over'}</button></>}</div>
      </form>
      {!change && <div className="hm-set" aria-label="Where and with what">
        <span className="n-dd ic">{I.folder}<label className="vh" htmlFor="h-p">Project</label><Dropdown id="h-p" label="Project" value={project.id} onChange={v => (v === '+' ? go('projects-new') : setProject(v))} options={[...all.projects.map(p => ({ value: p.id, label: p.name, hint: p.repo ?? undefined })), ...(all.admin ? [{ value: '+', label: 'New project…' }] : [])]} /></span>
        <span className="n-dd ic">{I.branch}<label className="vh" htmlFor="h-b">Start from and merge into this branch</label>{branch.names.length ? <Dropdown id="h-b" label="Start from and merge into this branch" value={picks.base || branch.main || ''} onChange={v => save({ ...picks, base: v === branch.main ? undefined : v })} options={branch.names.map(n => ({ value: n, label: n, hint: n === branch.main ? 'main branch' : undefined }))} /> : <a className="hm-none" href="#agents">Branches show once an agent is connected</a>}</span>
        <span className="n-dd ic">{I.chip}<label className="vh" htmlFor="h-m">Model</label><Dropdown id="h-m" label="Model" value={picks.model ?? 'auto'} onChange={v => save({ ...picks, model: v })} options={[{ value: 'auto', label: 'Auto', hint: 'Fits each step' }, ...all.models.map(m => ({ value: m.id, label: m.name, hint: m.hint }))]} /></span>
        <span className="n-dd"><label className="vh" htmlFor="h-e">How hard it thinks</label><Dropdown id="h-e" label="How hard it thinks" value={picks.effort ?? 'auto'} onChange={v => save({ ...picks, effort: v })} options={EFFORT} /></span></div>}</div>
      {draft && <HandCard key={draft.id} job={draft} close={() => go('home')} />}
    </div>)
}
