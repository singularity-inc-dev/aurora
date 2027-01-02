import NextUp from '../Next'
import { WorkSign } from '../Hardy'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import gsap from 'gsap'
import { Dropdown } from '../../components/Dropdown'
import { creditsOf, hm, minutesOf, planOf, until } from '../plan'
import { modelName } from '../flow'
import { Stream, still } from '../motion'
import { useBranches } from './Projects'
import { go, usePerson, useStore } from '../store'
import { Do, Face, I, useAgent } from '../ui'
import { HandCard } from './Review'
import { workOf } from './Flow'
import { Stuck } from './JobPage'
import { Limits } from './Limits'
import { Sources } from '../light'
import Chats, { useChatPanel } from './Chats'
import type { Job, Line } from '../types'

const part = (h: number) => (h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 18 ? 'Good afternoon' : 'Good evening')
const KEEP = 'aurora-unsent-job', MODE = 'aurora-unsent-hand'
const read = (k: string) => { try { return localStorage.getItem(k) ?? '' } catch { return '' } }
const write = (k: string, v: string) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k) } catch { /* private window */ } }
/** Puts the same words in the box on Home again, for a job that was declined or clashed. */
export const handOverAgain = (job: Job) => { write(KEEP, job.ask); if (/^#\/?handover$/.test(location.hash)) location.hash = 'home'; setTimeout(() => go('handover')) }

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
  const [read, setRead] = useState(false), rows: Array<[ReactNode, string, string]> = [
    [I.note, 'Read your words', `${job.asked.length} ${job.asked.length === 1 ? 'thing' : 'things'} asked, ${job.guesses.length} filled in`],
    [I.folder, `Looked at ${project.name}`, job.seen ? `${job.seen} file names, from ${job.base ?? project.main ?? 'the main branch'}` : project.connected ? 'No file names came back' : 'Connect an agent and Hardy can see the file names'],
    [I.queue, 'Compared it with the open jobs', clash ? `${clash} share files, so I sorted the order` : 'No clash'],
    [I.check, 'Wrote the plan and the proof', `${job.steps.length} ${job.steps.length === 1 ? 'step' : 'steps'}, ${job.checks.length} checks${a ? `, ${a.name}, ${modelName(all, s.model, a.tool)}` : ''}`]]
  useLayoutEffect(() => {
    const el = box.current; if (!el) return
    if (still()) { setRead(true); const t = setTimeout(() => end.current(), 500); return () => clearTimeout(t) }
    const t = gsap.timeline({ onComplete: () => end.current() })
    ;[...el.children].forEach((li, i) => { const at = i * 0.36; t.fromTo(li, { y: 20, scale: 0.97, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.5, ease: 'expo.out' }, at).to(li.querySelector('.sp'), { rotation: 360, duration: 0.3, ease: 'none' }, at).set(li.querySelector('.sp'), { opacity: 0 }, at + 0.3).fromTo(li.querySelector('.ok'), { scale: 0 }, { scale: 1, duration: 0.4, ease: 'back.out(2.6)' }, at + 0.3) })
    t.call(() => setRead(true)).to({}, { duration: 0.75 }); return () => { t.kill() }
  }, [])
  return <div className="tk-hardy"><WorkSign state={read ? 'done' : 'in'} size={44} label={read ? 'Read' : 'Reading your job'} /><div className="tk-b"><ol className="tk-tools" ref={box}>{rows.map(([icon, t, d]) => <li key={t}><span className="ic">{icon}</span><span className="grow"><b>{t}</b><span className="cap">{d}</span></span><span className="tk-mark"><i className="sp" /><span className="ok">{I.check}</span></span></li>)}</ol></div></div>
}

/** One job in the conversation: what the person said, then where it stands, then what Hardy and the agents said last. */
function Talk({ job, message }: { job: Job; message: () => void }) {
  const { data, act } = useStore(), person = usePerson(), agent = useAgent(), [lim, setLim] = useState(false)
  const at = job.steps.findIndex(s => s.state !== 'done'), step = job.steps[at], done = job.steps.filter(s => s.state === 'done').length, a = step && agent(step.agent), first = job.after.length ? data.jobs.find(j => j.id === job.after[0]) : undefined
  const pass = job.checks.filter(c => c.state === 'pass').length, you = job.checks.filter(c => c.state === 'you').length, said = data.messages.filter(m => m.job === job.id), tail = said.slice(-4), off = a && (a.state === 'offline' || a.state === 'new')
  const dots = <span className="tk-dots" role="img" aria-label={`${done} of ${job.steps.length} steps done`}>{job.steps.map(s => <i key={s.id} className={s.state} />)}</span>
  return (<>
    <div className="tk-me"><p>{job.ask}</p></div>
    <div className="tk-hardy">{['queued', 'working', 'ready', 'stuck'].includes(job.state) ? <WorkSign state={off && job.state === 'working' ? 'rest' : workOf(job)} fill={done / job.steps.length} size={44} label={job.state === 'working' ? `${done} of ${job.steps.length} steps done` : undefined} /> : <Face who="hardy" size={34} />}<div className="tk-b">
      {job.state === 'draft' && <><p>I have read it. About {hm(minutesOf(job))} of work. You pay Aurora {job.spend.find(s => s.who === 'hardy')!.credits} credits. Nothing has started.</p><div className="tk-act"><button className="n-btn go sm" onClick={() => go('review-' + job.id)}>Open the card</button></div></>}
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

/** What Hardy can read before anything is asked, each with a question it can answer. Pointing at one makes its stream grow. */
function Empty({ pick, children }: { pick: (q: string) => void; children: ReactNode }) {
  const { data, project } = useStore(), [on, setOn] = useState<number | null>(null), files = Math.max(0, ...data.jobs.map(j => j.seen ?? 0))
  const src: Array<[ReactNode, string, number, string]> = [[I.folder, 'File names', files, `What is ${project.name} made of?`], [I.queue, 'Jobs', data.jobs.length, 'What is running right now?'], [I.note, 'Notes and rules', data.notes.length + data.rules.length, 'Which rules do you follow here?'], [I.ledger, 'Ledger lines', data.ledger.length, 'What was decided last?']]
  return <div className="hm-empty src"><div className="src-top">{children}</div><ul className="src-l" onPointerLeave={() => setOn(null)}>{src.map(([icon, name, n, q], i) => <li key={name}><button type="button" className={on === i ? 'on' : ''} onPointerEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} onClick={() => pick(q)}><span className="src-n">{icon}<b className="num">{n}</b></span><span className="cap">{name}</span><span className="src-q">{q}</span></button></li>)}</ul><Sources n={src.map(x => x[2])} on={on} h={126} /></div>
}

/** What was said in the chats opened since this page was loaded. '' = a chat that is not saved yet. */
const seen = new Map<string, Line[]>()
const PICKS = 'aurora-picks-'
export const EFFORT = [['auto', 'Effort: auto'], ['low', 'Effort: low'], ['medium', 'Effort: medium'], ['high', 'Effort: high'], ['xhigh', 'Effort: extra high']].map(([value, label]) => ({ value, label }))
/** Home is one conversation with Hardy. Write the job, check the card, press Go. `chat` is the saved conversation that is open, `card` the job whose card is open, `words` the draft whose words are being changed. */
export default function Home({ card, words, chat, hand: start0 }: { card?: string; words?: string; chat?: string; /** opened to hand something over */ hand?: boolean }) {
  const { data, all, act, project, setProject } = useStore(), me = usePerson()(data.me), box = useRef<HTMLTextAreaElement>(null), end = useRef<HTMLDivElement>(null), gone = useRef(false)
  const at = chat || all.talks.find(t => t.jobs.includes(card || words || '-'))?.id || '', now = useRef(at); now.current = at
  const panel = useChatPanel(), [, again] = useState(0), [lost, setLost] = useState(false), [text, setText] = useState(read(KEEP)), [busy, setBusy] = useState<{ text: string; kind: 'job' | 'say' | 'ask'; talk: string } | null>(null), [to, setTo] = useState(''), [reading, setReading] = useState<string | null>(null), [newest, setNewest] = useState(''), [nudge, setNudge] = useState(''), [hand, setHand] = useState(!!start0 || read(MODE) === '1'), was = useRef(false)
  // Branch, model and effort are remembered for each project in this browser.
  const [picks, setPicks] = useState<{ base?: string; model?: string; effort?: string }>({}), branch = useBranches(project.id), save = (p: typeof picks) => { setPicks(p); write(PICKS + project.id, JSON.stringify(p)) }
  useEffect(() => { try { setPicks(JSON.parse(read(PICKS + project.id) || '{}')) } catch { setPicks({}) } }, [project.id])
  const lines = seen.get(at) ?? [], tk = all.talks.find(t => t.id === at), add = (id: string, l: Line[]) => { const old = seen.get(id) ?? []; seen.set(id, [...old, ...l.filter(x => !old.some(o => o.id === x.id))]); again(n => n + 1) }
  // Opening a chat reads it from the server. When it went on somewhere else, on another computer, it is read again.
  useEffect(() => { setTo(''); setLost(false); if (!at) return; let on = true; void act.talk(at).then(l => { if (!on) return; if (l) { seen.set(at, l); again(n => n + 1) } else if (!seen.has(at)) setLost(true) }); return () => { on = false } }, [at, tk?.at]) // eslint-disable-line react-hooks/exhaustive-deps
  const jobs = lines.flatMap(l => (l.job ? [data.jobs.find(j => j.id === l.job)] : [])).filter((j): j is Job => !!j), draft = data.jobs.find(j => j.id === card && j.state === 'draft' && j.owner === data.me), change = data.jobs.find(j => j.id === words && j.state === 'draft' && j.owner === data.me)
  // A card that was opened from somewhere else belongs to no chat that is open: show its job under it.
  const talk = draft && !jobs.includes(draft) ? [...jobs, draft] : jobs, busyHere = busy?.talk === at ? busy : null, any = lines.length > 0 || talk.length > 0 || !!busyHere, back = () => go(now.current ? 'chat-' + now.current : 'home')
  // #handover opens a new handover, #home a new chat. Words that were not sent yet come along.
  useEffect(() => { if (start0) { setHand(true); setTo(''); setText(read(KEEP)); box.current?.focus() } else if (was.current && !at) setHand(false); was.current = !!start0 }, [start0]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { write(MODE, hand ? '1' : '') }, [hand])
  useEffect(() => { if (change) { setTo(''); setHand(true); setText(change.ask); box.current?.focus() } }, [change?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!change) write(KEEP, text) }, [text, change])
  useEffect(() => { const b = box.current; if (b) { b.style.height = 'auto'; b.style.height = Math.min(b.scrollHeight, 220) + 'px' } }, [text])
  const key = at + talk.map(j => j.id + j.state).join() + lines.length + busyHere?.text + reading + card; useEffect(() => { const t = setTimeout(() => { if (any) end.current?.scrollIntoView({ block: 'end' }) }, 60); return () => clearTimeout(t) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = talk.filter(j => ['queued', 'working', 'ready', 'stuck'].includes(j.state)), job = open.find(j => j.id === to), t = text.trim(), can = !busy && (job ? t.length > 0 : t.length >= 8), mode: 'say' | 'hand' | 'ask' = job ? 'say' : hand || change ? 'hand' : 'ask', canAsk = !busy && t.length > 1
  const missing = (kind: 'job' | 'ask') => { if (busy) return; setNudge(kind === 'ask' ? 'Write your question here first.' : t ? 'Say a little more: what should be finished?' : 'Write here what should be finished, then press the arrow.'); box.current?.focus() }
  const ask = async () => {
    if (!canAsk) return missing('ask')
    const from = at; setBusy({ text: t, kind: 'ask', talk: from }); setText('')
    const r = await act.ask(t, from || undefined); setBusy(null)
    if (!r) { setText(t); return }
    const id = r.talk ?? '', l: Line[] = r.lines.length ? r.lines : [{ id: 'u' + Date.now(), who: 'me', text: t, job: null, at: new Date().toISOString() }, { id: 'v' + Date.now(), who: 'hardy', text: r.reply, job: null, at: new Date().toISOString() }]
    setNewest(l[1].id); add(id, l); if (id && now.current === from) go('chat-' + id)
  }
  const send = async () => {
    if (!can) return missing('job')
    const from = at; gone.current = false; setBusy({ text: t, kind: job ? 'say' : 'job', talk: from }); setText('')
    if (job) { if (!(await act.say(job.id, t))) setText(t); setBusy(null); return }
    const r = await act.read({ ask: t, ...(change ? { id: change.id } : { base: picks.base || null, model: picks.model ?? 'auto', effort: picks.effort ?? 'auto', talk: from || undefined }) }); setBusy(null)
    if (gone.current) { if (r && !change) { await act.drop(r.id); if (r.talk && !from) void act.dropTalk(r.talk) } setText(t); return }
    if (!r) { setText(t); return }
    if (!change) setHand(false)
    if (!change) add(r.talk ?? from, [r.line ?? { id: 'j' + r.id, who: 'me', text: t, job: r.id, at: new Date().toISOString() }])
    if (now.current !== from) return // they went to another chat meanwhile: the job waits in its own
    setReading(r.id); if (r.talk && r.talk !== from) go('chat-' + r.talk)
  }
  const enter = () => (mode === 'ask' ? ask() : send()), said = lines[lines.length - 1]?.who === 'hardy' ? lines[lines.length - 2] : undefined
  const start = useMemo(() => [{ done: data.agents.some(a => a.owner === data.me && a.seenAt), to: 'agents', b: data.agents.some(a => a.owner === data.me) ? 'Start the helper on your computer' : 'Connect your Claude Code or Codex' }, { done: !!data.repo, to: 'team', b: 'Link your GitHub project' }, { done: data.email.checked || !data.on.mail, to: 'preferences-account', b: 'Check your email address' }], [data]), left = start.filter(s => !s.done)
  return (
    <div className={'hm-wrap' + (panel.open ? ' open' : '')}>{panel.open && <Chats at={at} close={() => panel.set(false)} small={panel.small} />}{!panel.open && <button type="button" className="n-btn sm hm-chats" aria-label="Open your chats" onClick={() => panel.set(true)}>{I.past} Chats{all.talks.length > 0 && <i>{all.talks.length}</i>}</button>}<div className="hm">
      <div className="hm-top"><span className="hm-name">{tk?.title}</span>{any && !panel.open && <button type="button" className="n-btn sm quiet" onClick={() => { seen.delete(''); again(n => n + 1); go('home') }}>{I.plus} New chat</button>}</div>
      {lost ? <div className="hm-empty"><p>This chat is not there any more.</p><button className="n-btn" style={{ marginTop: 18 }} onClick={() => go('home')}>New chat</button></div>
        : at && !seen.has(at) && !busyHere && !draft ? <div className="hm-empty" role="status"><WorkSign state="in" size={64} label="Opening the chat" /><p>Opening the chat</p></div>
        : !any ? <Empty pick={q => { setHand(false); setTo(''); setText(q); setNudge(''); box.current?.focus() }}><h1>{part(new Date().getHours())}, {me.name}.</h1>{mode === 'hand' ? <p>Tell Hardy what should be finished in <b>{project.name}</b> when you come back.</p> : <p>Ask Hardy anything about <b>{project.name}</b>, or switch on <b>Hand over</b> to give him a job.</p>}
        {left.length > 0 && <ul className="hm-left">{left.map(s => <li key={s.b}><a href={'#' + s.to}>{s.b}{I.hand}</a></li>)}</ul>}<NextUp /></Empty>
        : <div className="hm-talk" aria-live="polite">
          {lines.map(l => { if (!l.job) return l.who === 'me' ? <Mine key={l.id} text={l.text} /> : <div key={l.id} className="tk-hardy"><Face who="hardy" size={34} /><div className="tk-b"><p className="tk-text"><Stream text={l.text} play={newest === l.id} /></p></div></div>
            const x = data.jobs.find(j => j.id === l.job); return !x ? <div key={l.id} className="tk-pair"><Mine text={l.text} /><p className="cap">This draft was deleted.</p></div>
              : reading === x.id ? <div key={l.id} className="tk-pair"><Mine text={l.text} /><Readout job={x} done={() => { setReading(null); go('review-' + x.id) }} /></div> : <Talk key={l.id} job={x} message={() => { setTo(x.id); box.current?.focus() }} /> })}
          {said && !busyHere && mode !== 'hand' && !said.job && <button type="button" className="n-btn sm quiet hm-turn" onClick={() => { setText(said.text); setTo(''); setHand(true); box.current?.focus() }}>{I.hand} Make this a handover</button>}
          {draft && !jobs.includes(draft) && <Talk job={draft} message={() => { setTo(draft.id); box.current?.focus() }} />}
          {busyHere && <div className="tk-pair"><Mine text={busyHere.text} fresh /><div className="tk-hardy think"><WorkSign hardy state={busyHere.kind === 'job' ? 'in' : 'work'} size={44} label={busyHere.kind === 'job' ? 'Taking it in' : 'Thinking'} /><div className="tk-b"><p className="tk-think">{busyHere.kind === 'say' ? 'Passing it on' : busyHere.kind === 'ask' ? 'Thinking' : 'Reading your job and working out exactly what you mean'}</p>{busyHere.kind === 'job' && <div className="tk-act"><button className="n-btn sm quiet" onClick={() => { gone.current = true; setText(busyHere.text); setBusy(null) }}>Cancel</button></div>}</div></div></div>}
          <div ref={end} className="hm-end" /></div>}
      <div className="hm-dock"><form className={`hm-box${nudge ? ' nudge' : ''}${mode === 'hand' ? ' hand' : ''}`} onSubmit={e => { e.preventDefault(); void enter() }}>
        {change && <p className="hm-note cap">Changing the words of "{change.title}". <button type="button" className="n-a" onClick={() => { setText(''); back() }}>Cancel</button></p>}
        <label className="vh" htmlFor="hm">{job ? `Message about ${job.title}` : mode === 'hand' ? 'What should be finished when you come back?' : 'Ask Hardy'}</label>
        <textarea id="hm" ref={box} rows={1} maxLength={job ? 2000 : 4000} value={text} onChange={e => { setText(e.target.value); setNudge('') }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void enter() } }} placeholder={job ? `Tell Hardy something about "${job.title}"` : mode === 'hand' ? 'What should be finished when you come back?' : `Ask Hardy about ${project.name}`} />
        <div className="hm-bar">{!change && <button type="button" className="hm-toggle" aria-pressed={mode === 'hand'} title={mode === 'hand' ? 'Switch off to only talk to Hardy' : 'Switch on to give Hardy a job'} onClick={() => { setTo(''); setHand(mode !== 'hand'); setNudge(''); box.current?.focus() }}>{I.hand} Hand over</button>}{open.length > 0 && mode !== 'hand' && <><label className="vh" htmlFor="to">This is</label><span className="n-dd"><Dropdown id="to" label="What is this about" value={job ? to : 'new'} onChange={v => setTo(v === 'new' ? '' : v)} options={[{ value: 'new', label: 'To Hardy' }, ...open.map(j => ({ value: j.id, label: `About: ${j.title}` }))]} /></span></>}
          <span className={nudge ? 'cap hm-nudge' : 'cap'} role="status">{nudge ? nudge : job ? (job.state === 'working' ? 'The agent reads it before its next step.' : 'Hardy answers here.') : mode === 'hand' ? 'Nothing starts until you press Go.' : ''}</span>
          <button className={'hm-send' + (mode === 'hand' ? ' go' : '')} disabled={!!busy} data-ready={mode === 'say' ? can : mode === 'ask' ? canAsk : can} aria-label={mode === 'hand' ? (change ? 'Read again' : 'Hand it over') : 'Send'} title={mode === 'hand' ? 'Hand it over (Enter)' : 'Send (Enter)'}>{I.up}</button></div>
      </form>
      {!change && <div className="hm-set" aria-label="Where and with what">
        <span className="n-dd ic">{I.folder}<label className="vh" htmlFor="h-p">Project</label><Dropdown id="h-p" label="Project" value={project.id} onChange={v => (v === '+' ? go('projects-new') : setProject(v))} options={[...all.projects.map(p => ({ value: p.id, label: p.name, hint: p.repo ?? undefined })), ...(all.admin ? [{ value: '+', label: 'New project…' }] : [])]} /></span>
        <span className="n-dd ic">{I.branch}<label className="vh" htmlFor="h-b">Start from and merge into this branch</label>{branch.names.length ? <Dropdown id="h-b" label="Start from and merge into this branch" value={picks.base || branch.main || ''} onChange={v => save({ ...picks, base: v === branch.main ? undefined : v })} options={branch.names.map(n => ({ value: n, label: n, hint: n === branch.main ? 'main branch' : undefined }))} /> : <a className="hm-none" href="#agents">Branches show once an agent is connected</a>}</span>
        <span className="n-dd ic">{I.chip}<label className="vh" htmlFor="h-m">Model</label><Dropdown id="h-m" label="Model" value={picks.model ?? 'auto'} onChange={v => save({ ...picks, model: v })} options={[{ value: 'auto', label: 'Auto', hint: 'Fits each step' }, ...all.models.map(m => ({ value: m.id, label: m.name, hint: m.hint }))]} /></span>
        <span className="n-dd"><label className="vh" htmlFor="h-e">How hard it thinks</label><Dropdown id="h-e" label="How hard it thinks" value={picks.effort ?? 'auto'} onChange={v => save({ ...picks, effort: v })} options={EFFORT} /></span></div>}</div>
      {draft && <HandCard key={draft.id} job={draft} close={back} />}
    </div></div>)
}
