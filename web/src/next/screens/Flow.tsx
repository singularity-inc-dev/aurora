import { useEffect, useRef, useState } from 'react'
import { creditsOf, hm, minutesOf, until, when } from '../plan'
import { modelName, ringOf, stagesOf, watched, type Stage } from '../flow'
import { DotMatrix, Ring } from '../motion'
import { go, usePage, usePerson, useStore } from '../store'
import { Do, Face, Head, I, JOB_WORD, Mark, Tag, useAgent } from '../ui'
import type { Job } from '../types'

const STATE = { done: 'done', now: 'now', wait: 'still to come', bad: 'needs you' } as const
/** The stops of one job on a line. A light runs from the last finished stop to the one being worked on. */
export function MiniFlow({ job }: { job: Job }) {
  const s = stagesOf(job)
  return <ol className="fb-line" aria-label={s.map(x => `${x.label}: ${STATE[x.state]}`).join(', ')}>{s.map((x, i) => <li key={x.id} className={x.state + (x.state === 'now' && job.state !== 'working' ? ' rest' : '')} title={x.label}>{i > 0 && <i className="ln" />}<b /></li>)}</ol>
}
const saying = (j: Job) => { const s = stagesOf(j).find(x => x.state === 'now' || x.state === 'bad'); return j.state === 'working' ? `Step ${j.steps.indexOf(s?.step ?? j.steps[0]) + 1} of ${j.steps.length}: ${s?.label ?? ''}` : JOB_WORD[j.state] }

/** Under the top line of every page while something is on its way. One press opens the whole picture. */
export function FlowBar() {
  const { all } = useStore(), page = usePage(), list = watched(all), [at, setAt] = useState<string | null>(null), i = Math.max(0, list.findIndex(j => j.id === at)), j = list[i]
  if (!j || page.startsWith('flow') || page.startsWith('setup')) return null
  const turn = (d: number) => setAt(list[(i + d + list.length) % list.length].id)
  return (
    <section className={'fb ' + j.state} aria-label="Where your handovers are">
      <a className="fb-in" href={'#flow-' + j.id} aria-label={`${j.title}. ${saying(j)}. Open the whole workflow`}><span className="fb-txt"><b>{j.title}</b><span key={saying(j)}>{saying(j)}</span></span><MiniFlow job={j} />{j.state === 'working' && <span className="fb-left num">{hm(minutesOf(j))} left</span>}</a>
      {list.length > 1 && <span className="fb-more num"><button type="button" aria-label="The one before" onClick={() => turn(-1)}>{I.left}</button>{i + 1}/{list.length}<button type="button" aria-label="The next one" onClick={() => turn(1)}>{I.right}</button></span>}
      <a className="fb-open" href={'#flow-' + j.id} title="Open the whole workflow">{I.grow}<span>Expand</span></a>
    </section>)
}

function Node({ job, s, n }: { job: Job; s: Stage; n: number }) {
  const { all, data } = useStore(), person = usePerson(), agent = useAgent(), a = s.step && agent(s.step.agent), live = s.step && data.live.find(l => l.job === job.id && l.step === s.step!.id), pass = job.checks.filter(c => c.state === 'pass').length, you = job.checks.filter(c => c.state === 'you').length
  return (
    <article className={`fl-node ${s.kind} ${s.state}`} style={{ animationDelay: n * 0.09 + 's' }} aria-label={`${s.label}: ${STATE[s.state]}`}>
      <header><span className="fl-n">{s.state === 'done' ? I.check : s.state === 'bad' ? I.x : s.kind === 'you' ? I.eye : n + 1}</span><b>{s.kind === 'step' ? s.label : { words: 'Your words', plan: s.label, proof: 'Proof', you: s.label }[s.kind]}</b></header>
      {s.kind === 'words' && <><p className="fl-quote">{job.ask}</p><footer><Face who={job.owner} size={22} /><span>{person(job.owner).name}{job.startedAt ? `, ${when(job.startedAt)}` : ''}</span></footer></>}
      {s.kind === 'plan' && <><p>{job.steps.length} {job.steps.length === 1 ? 'step' : 'steps'}, {job.checks.length} checks, {hm(job.steps.reduce((k, x) => k + x.minutes, 0))} expected.</p><footer><Face who="hardy" size={22} /><span>{s.state === 'done' ? 'Agreed and locked' : job.state === 'queued' ? 'Waits its turn' : 'Waits for your Go'}</span></footer></>}
      {s.kind === 'step' && s.step && <>
        <p className="cap">{modelName(all, s.step.model, a?.tool)}{s.step.effort ? `, ${s.step.effort} effort` : ''}{s.step.tries > 1 ? `, try ${s.step.tries}` : ''}</p>
        {live?.code ? <code className="fl-code">{live.code.lines.filter(l => l.trim()).slice(-3).join('\n')}</code> : s.step.summary ? <p>{s.step.summary}</p> : s.step.reason && s.state !== 'wait' ? <p className="fl-bad">{s.step.reason}</p> : null}
        {(live?.files ?? s.step.files).length > 0 && <p className="num cap">{(live?.files ?? s.step.files).length} files <span className="add">+{(live?.files ?? s.step.files).reduce((k, f) => k + f.added, 0)}</span> <span className="del">-{(live?.files ?? s.step.files).reduce((k, f) => k + f.removed, 0)}</span></p>}
        <footer>{a ? <Face who={a.owner} size={22} /> : <span className="n-face c4" style={{ width: 22, height: 22, fontSize: 9 }}>?</span>}<span>{a?.name ?? 'No agent'}{s.state === 'now' && live ? live.doing === 'testing' ? ', running the tests' : ', writing' : ''}</span></footer></>}
      {s.kind === 'proof' && <><ul>{job.checks.slice(0, 4).map(c => <li key={c.id}><Mark s={c.state} /><span>{c.text}</span></li>)}</ul>{job.checks.length > 4 && <p className="cap">and {job.checks.length - 4} more</p>}<footer><span>{pass} passed{you ? `, ${you} for a person` : ''}</span></footer></>}
      {s.kind === 'you' && <><p>{job.state === 'approved' ? `Approved${job.base ? `, into ${job.base}` : ''}.` : job.state === 'declined' ? 'Declined. Nothing was merged.' : job.state === 'ready' ? 'Everything is ready. Nothing is merged without this.' : 'Nothing is merged without a person.'}</p>{job.state === 'ready' && job.owner === all.me ? <button className="n-btn go sm" onClick={() => go('result-' + job.id)}>See the proof</button> : <footer><Face who={job.owner} size={22} /><span>{person(job.owner).name} decides</span></footer>}</>}
    </article>)
}

/** Every handover from the first word to the merge, as it is right now. */
export default function Flow({ id }: { id?: string }) {
  const { all, data, act, project } = useStore(), person = usePerson(), list = watched(data), rest = data.jobs.filter(j => ['draft', 'approved', 'declined'].includes(j.state)).slice(-6).reverse(), job = data.jobs.find(j => j.id === id) ?? list[0], row = useRef<HTMLDivElement>(null)
  const s = job ? stagesOf(job) : [], now = s.findIndex(x => x.state === 'now' || x.state === 'bad')
  useEffect(() => { const el = row.current?.children[Math.max(0, now * 2)] as HTMLElement | undefined; if (el && row.current) row.current.scrollTo({ left: el.offsetLeft - row.current.clientWidth / 2 + el.clientWidth / 2 }) }, [job?.id, now])
  if (!job) return <><Head title="Workflow" sub={project.name} /><div className="n-panel n-empty"><DotMatrix glyph="arrow" size={120} /><b>Nothing is on its way.</b>Hand something over and you can follow it here, step by step.<br /><button className="n-btn go" onClick={() => go('home')}>Hand over</button></div></>
  const mine = job.owner === all.me, done = job.steps.filter(x => x.state === 'done').length
  return (<>
    <Head title={job.title} sub={job.outcome}><button className="n-btn" onClick={() => go('job-' + job.id)}>Open the job</button>{mine && job.state === 'working' && <Do className="n-btn stop" wait="Stopping" run={() => act.stop(job.id)}>{I.stop} Stop</Do>}</Head>
    <section className="n-panel fl-top"><Ring stops={ringOf(job)} size={248}><b className="num">{Math.round((s.filter(x => x.state === 'done').length / s.length) * 100)}%</b><span>{JOB_WORD[job.state]}</span></Ring>
      <dl><div><dt>Now</dt><dd>{saying(job)}</dd></div><div><dt>Steps</dt><dd>{done} of {job.steps.length} done, {hm(minutesOf(job))} to go</dd></div><div><dt>Branch</dt><dd><code>{job.branch}</code> from <code>{job.base ?? project.main ?? 'the main branch'}</code></dd></div><div><dt>Credits</dt><dd className="num">{job.agentSpent} of {job.cap} used, {creditsOf(job)} expected</dd></div><div><dt>Ends</dt><dd>{job.endsAt ? `Stops ${until(job.endsAt)} at the latest` : job.finishedAt ? `Finished ${when(job.finishedAt)}` : 'Not started'}</dd></div></dl></section>
    <div className="fl-row" ref={row} role="group" aria-label={`${job.title}, every stop`} tabIndex={0}>{s.flatMap((x, i) => [...(i ? [<i key={'l' + x.id} className={'fl-line ' + x.state + (x.state === 'now' && job.state !== 'working' ? ' rest' : '')} style={{ animationDelay: i * 0.09 + 's' }} aria-hidden="true" />] : []), <Node key={x.id} job={job} s={x} n={i} />])}</div>
    <section className="n-panel"><div className="n-ph"><h2>Every handover in {project.name}</h2></div><ul className="n-rows fl-all">{[...list, ...rest].map(j => <li key={j.id} className={j === job ? 'on' : ''}><a href={'#flow-' + j.id} aria-current={j === job}><Face who={j.owner} size={28} /><span className="grow"><b>{j.title}</b><span className="cap">{j.owner === all.me ? '' : person(j.owner).name + '. '}{saying(j)}</span></span><MiniFlow job={j} /><Tag s={j.state}>{JOB_WORD[j.state]}</Tag></a></li>)}</ul></section>
  </>)
}
