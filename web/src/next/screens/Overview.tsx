import Mind from '../Hardy'
import { useMemo, useState } from 'react'
import { creditLine, usedPart } from '../alert'
import { Funnel, Lane, Light, Towers, grain } from '../light'
import { hm, minutesOf } from '../plan'
import { unpaid } from './Billing'
import { go, usePerson, useStore } from '../store'
import { NeedsList, useNeeds } from '../Top'
import { Do, Face, Head, I, Panel, Pick, useAgent } from '../ui'
import type { Data, Job } from '../types'

/** What is wrong, in one line, as a band that is as full as the trouble is big. It opens to what can be done. */
function Trouble() {
  const { all, act } = useStore(), agent = useAgent(), [open, setOpen] = useState(false), c = usedPart(all.credits), line = creditLine()
  const stuck = all.jobs.filter(j => j.state === 'stuck' && j.owner === all.me), asleep = all.jobs.filter(j => j.state === 'working' && j.owner === all.me && ['offline', 'new'].includes(agent(j.steps.find(s => s.state !== 'done')?.agent ?? null)?.state ?? '')), low = c.part * 100 >= line, owes = unpaid(all.credits.seatStatus)
  const n = stuck.length + asleep.length + (low ? 1 : 0) + (owes ? 1 : 0); if (!n) return null
  const say = owes ? 'Your last payment did not go through' : stuck.length ? `${stuck.length === 1 ? `"${stuck[0].title}" stopped` : `${stuck.length} jobs stopped`} and ${stuck.length === 1 ? 'needs' : 'need'} you` : asleep.length ? `${asleep.length === 1 ? `"${asleep[0].title}" waits` : `${asleep.length} jobs wait`} for a computer that is asleep` : `Hardy has used ${Math.round(c.part * 100)}% of your credits`, size = Math.min(1, ((owes ? 4 : 0) + stuck.length * 2 + asleep.length + (low ? 1 : 0)) / Math.max(4, all.jobs.filter(j => ['working', 'queued', 'stuck'].includes(j.state)).length * 2))
  return <section className="tro" aria-label="What is wrong"><Light h={14} draw={({ u, c: x, r, t }) => (u < size ? [0.4 + 0.6 * grain(x - Math.floor(t * 6), r), 'r'] : 0.1)} /><div className="tro-in"><b>{say}</b><button type="button" className="n-btn sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'What can I do?'}</button></div>
    {open && <ul>{owes && <li><span className="grow"><b>Payment</b><span className="cap">Change your card and Stripe tries again.</span></span><button className="n-btn sm" onClick={() => go('billing')}>Open Billing</button></li>}{stuck.map(j => <li key={j.id}><span className="grow"><b>{j.title}</b><span className="cap">{j.stopped ? 'You stopped it.' : j.why}</span></span><Do className="n-btn sm" run={() => act.retry(j.id)}>{j.stopped ? 'Continue' : 'Try again'}</Do><button className="n-btn sm quiet" onClick={() => go('job-' + j.id)}>Open</button></li>)}
      {asleep.map(j => <li key={j.id}><span className="grow"><b>{j.title}</b><span className="cap">Wake the computer and start the helper there. The job goes on by itself.</span></span><button className="n-btn sm" onClick={() => go('agents')}>How</button></li>)}
      {low && <li><span className="grow"><b>Credits</b><span className="cap num">{all.credits.left} left. You asked to be told at {line}%.</span></span><button className="n-btn sm" onClick={() => go('credits')}>See credits</button></li>}</ul>}</section>
}

/** Every agent at work, each with its own lane of light. Amber is an agent that builds. Red is one that cannot go on. */
export function AgentTeam({ data }: { data: Data }) {
  const { act } = useStore(), agent = useAgent(), person = usePerson(), run = data.jobs.filter(j => j.state === 'working' || (j.state === 'stuck' && !j.stopped)), free = data.agents.filter(a => a.state === 'ready')
  const row = (j: Job) => {
    const s = j.steps.find(x => x.state === 'working') ?? j.steps.find(x => x.state !== 'done') ?? j.steps[0], a = agent(s.agent), done = j.steps.filter(x => x.state === 'done').length, bad = j.state === 'stuck', off = !bad && a && ['offline', 'new'].includes(a.state), mine = j.owner === data.me
    return <li key={j.id}><span className="at-m"><Mind size={40} hue={bad || off ? 'n' : 'a'} live={!bad && !off} /><Face who={a?.owner ?? j.owner} size={18} /></span><div className="at-b"><header><a href={'#job-' + j.id}><b>{j.title}</b></a><span className="cap num">{bad ? 'Needs you' : `${hm(minutesOf(j))} left`}</span></header>
      <Lane at={bad || off ? 1 : Math.max(0.05, (done + 0.5) / j.steps.length)} tone={bad || off ? 'r' : 'a'} label={`${done} of ${j.steps.length} steps done`} />
      <footer><span className="cap">{a?.name ?? 'No agent'}. {bad ? j.why : off ? 'Its computer is asleep.' : `Step ${Math.min(done + 1, j.steps.length)} of ${j.steps.length}: ${s.title}`}</span>{mine ? bad ? <Do className="n-btn sm" run={() => act.retry(j.id)}>Try again</Do> : <Do className="n-btn sm quiet" wait="Stopping" run={() => act.stop(j.id)}>Stop</Do> : <span className="cap">{person(j.owner).name}'s job</span>}</footer></div></li>
  }
  return <Panel title="Agents at work" icon={I.agents} sub={run.length ? `${run.length} working, ${free.length} free` : `${free.length} free`} side={<a className="n-btn sm" href="#live">Watch live</a>} flush>
    {run.length === 0 ? <div className="n-empty"><b>No agent is working.</b>Hand something over and it shows up here.<br /><button className="n-btn go" onClick={() => go('handover')}>Hand over</button></div> : <ul className="at">{run.map(row)}</ul>}</Panel>
}

const between = (iso: string | null, from: number) => !!iso && Date.parse(iso) >= from
/** The whole team on one page: what is wrong, who works, what waits for you, and what is coming. */
export default function Overview() {
  const { all, act } = useStore(), n = useNeeds(), wait = all.jobs.filter(j => j.state === 'queued'), today = new Date().setHours(0, 0, 0, 0), done = all.jobs.flatMap(j => j.steps).filter(s => between(s.doneAt, today)).length, next = [...all.repeats].filter(r => r.on).sort((a, b) => a.next.localeCompare(b.next))[0], c = usedPart(all.credits)
  return (<>
    <Head title="Overview" sub={all.team ? `Everything ${all.team} has running, in every project.` : 'Everything you have running, in every project.'} />
    <Trouble />
    <div className="n-grid g-ov"><AgentTeam data={all} />
      <Panel title="Needs you" icon={I.bell} sub={n.total ? `${n.total} to answer` : 'All answered'} flush>{n.total ? <NeedsList n={n} act={act} /> : <div className="n-empty"><b>Nothing waits for you.</b>Finished work and questions land here.</div>}</Panel></div>
    <dl className="tiles"><a href="#queue"><dt>{I.queue}In line</dt><dd className="num">{wait.length}<small>{wait.length === 1 ? 'job' : 'jobs'}</small></dd></a><a href="#ledger"><dt>{I.check}Steps done today</dt><dd className="num">{done}</dd></a><a href="#schedule"><dt>{I.again}Next by itself</dt><dd className="word">{next ? next.title : 'Nothing planned'}</dd></a><a href="#credits"><dt>{I.credits}Hardy's credits left</dt><dd className="num">{all.credits.left}<small>{Math.round(c.part * 100)}% used</small></dd></a></dl>
  </>)
}

/** What the numbers say. Every one is counted from this team's own jobs. */
export function Insights() {
  const { all, data, project } = useStore(), [of, setOf] = useState<'all' | 'one'>('all'), d = of === 'all' ? all : data
  const x = useMemo(() => {
    const has = (l: Job['state'][]) => d.jobs.filter(j => l.includes(j.state)).length, steps = d.jobs.flatMap(j => j.steps), done = steps.filter(s => s.state === 'done'), first = done.filter(s => s.tries <= 1).length, day = 864e5, t0 = new Date().setHours(0, 0, 0, 0)
    const rows = all.people.map(p => ({ id: p.id, name: p.name, days: Array.from({ length: 7 }, (_, i) => { const a = t0 - (6 - i) * day; return d.jobs.filter(j => j.owner === p.id).flatMap(j => j.steps).filter(s => s.doneAt && Date.parse(s.doneAt) >= a && Date.parse(s.doneAt) < a + day).length }) }))
    const projects = all.projects.map(p => ({ p, n: all.jobs.filter(j => j.project === p.id).reduce((n, j) => n + j.agentSpent, 0), jobs: all.jobs.filter(j => j.project === p.id && j.state !== 'draft').length })).filter(p => p.jobs)
    return { funnel: [{ label: 'Handed over', n: d.jobs.length - has(['draft']) }, { label: 'Finished', n: has(['ready', 'approved', 'declined']) }, { label: 'Decided', n: has(['approved', 'declined']) }, { label: 'Approved', n: has(['approved']) }], done: done.length, first, back: done.reduce((n, s) => n + Math.max(0, s.tries - 1), 0), lines: done.flatMap(s => s.files).reduce((n, f) => n + f.added + f.removed, 0), rows, projects }
  }, [d, all])
  const top = Math.max(1, ...x.projects.map(p => p.n))
  if (!x.funnel[0].n) return <><Head title="Insights" /><div className="n-panel n-empty"><b>No numbers yet.</b>They start with your first handover.<br /><button className="n-btn go" onClick={() => go('handover')}>Hand over</button></div></>
  return (<>
    <Head title="Insights" sub="Counted from your own jobs. Nothing is estimated.">{all.projects.length > 1 && <Pick label="Which projects" value={of} set={setOf} items={[['all', 'All projects'], ['one', project.name]]} />}</Head>
    <Panel title="From handover to approved" icon={I.flow} sub="Where jobs stop on the way"><Funnel steps={x.funnel} /></Panel>
    <dl className="tiles"><div><dt>{I.check}Right the first time</dt><dd className="num">{x.done ? Math.round((x.first / x.done) * 100) : 0}%<small>{x.first} of {x.done} steps</small></dd></div><div><dt>{I.again}Sent back by Hardy</dt><dd className="num">{x.back}<small>{x.back === 1 ? 'time' : 'times'}</small></dd></div><div><dt>{I.live}Lines changed</dt><dd className="num">{x.lines.toLocaleString('en-GB')}</dd></div></dl>
    <div className="n-grid g-2"><Panel title="Steps done, last seven days" icon={I.team} sub={all.team ?? 'Just you'}><Towers rows={x.rows} /></Panel>
      <Panel title="Agents' credits by project" icon={I.folder} sub="As the agents reported them"><ul className="pro">{x.projects.map(({ p, n, jobs }) => <li key={p.id}><header><b>{p.name}</b><span className="cap num">{n} credits, {jobs} {jobs === 1 ? 'job' : 'jobs'}</span></header><Lane at={n / top} move={false} label={`${p.name}: ${n} credits`} /></li>)}</ul><p className="cap" style={{ marginTop: 16 }}>Codex does not report its use, so it shows as 0.</p></Panel></div>
  </>)
}
