import { useEffect, useRef, useState, type ReactNode } from 'react'
import { creditsOf, hm, minutesOf, when } from './plan'
import { go, usePage, usePerson, useStore, type Actions } from './store'
import { Do, I, Mark } from './ui'
import { Lockup } from './screens/Outside'
import { Find, Tile } from './screens/Projects'
import type { Job } from './types'

/** A small square that opens under its button and closes on Escape, on a click outside, or when the page changes. */
function Pop({ button, label, className, title, children, left }: { button: ReactNode; label: string; className: string; title: ReactNode; children: ReactNode; left?: boolean }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), page = usePage()
  useEffect(() => setOpen(false), [page])
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus() } }
    document.addEventListener('pointerdown', out); document.addEventListener('keydown', esc); return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc) }
  }, [open])
  return <div className={'tp' + (left ? ' left' : '')} ref={box}><button type="button" className={className} aria-label={label} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>{button}</button>{open && <div className="tp-box" role="dialog" aria-label={label}><header>{title}</header><div>{children}</div></div>}</div>
}

/** Everything that waits for this person. */
export function useNeeds() {
  const { all: data } = useStore(), mine = (s: Job['state']) => data.jobs.filter(j => j.state === s && j.owner === data.me)
  const n = { offers: data.transfers.incoming, ready: mine('ready'), stuck: mine('stuck'), drafts: mine('draft'), swaps: data.jobs.filter(j => j.owner === data.me && j.swap && j.state === 'queued'), passes: data.jobs.filter(j => j.pass?.to === data.me) }
  return { ...n, total: n.passes.length + n.offers.length + n.ready.length + n.stuck.length + n.drafts.length + n.swaps.length }
}
const Row = ({ s, to, title, text, act }: { s: 'pass' | 'fail' | 'you'; to?: string; title: string; text: string; act?: ReactNode }) => (
  <li><Mark s={s} /><div>{to ? <a href={'#' + to}><b>{title}</b><span>{text}</span></a> : <><b>{title}</b><span>{text}</span></>}{act && <div className="tk-act">{act}</div>}</div></li>)

/** The questions and results themselves, each with its answer beside it. Used by the bell and by the overview. */
export function NeedsList({ n, act }: { n: ReturnType<typeof useNeeds>; act: Actions }) {
  const person = usePerson()
  return <ul className="need">
          {n.offers.map(t => <Row key={t.id} s="you" title={`${t.from} wants to make you the admin`} text={`The offer ends ${when(t.expiresAt)}.`} act={<><Do className="n-btn sm" run={() => act.team('transfer-respond', { id: t.id, accept: true }, 'You are the admin now.')}>Accept</Do><Do className="n-btn sm quiet" run={() => act.team('transfer-respond', { id: t.id, accept: false })}>Decline</Do></>} />)}
          {n.passes.map(j => <Row key={'p' + j.id} s="you" title={`${person(j.pass!.from).name} wants to pass you "${j.title}"`} text="The plan, the checks and everything done so far come along." act={<><Do className="n-btn sm" run={() => act.answerPass(j.id, true)}>Take it</Do><Do className="n-btn sm quiet" run={() => act.answerPass(j.id, false)}>No</Do></>} />)}
          {n.ready.map(j => <Row key={j.id} s="pass" to={'result-' + j.id} title={j.title} text={`Done. ${j.checks.filter(c => c.state === 'pass').length} checks passed, ${j.checks.filter(c => c.state === 'you').length} for you to judge.`} />)}
          {n.stuck.map(j => <Row key={j.id} s="fail" to={'job-' + j.id} title={j.title} text={`${j.stopped ? 'You stopped it.' : 'Stuck.'} ${j.stopped ? 'Continue or drop it.' : j.why ?? ''}`} />)}
          {n.swaps.map(j => <Row key={j.id} s="you" title={`${j.swap!.from} asks to go before "${j.title}"`} text="Both jobs change the same files." act={<><Do className="n-btn sm" run={() => act.answerSwap(j.id, true)}>Let them</Do><Do className="n-btn sm quiet" run={() => act.answerSwap(j.id, false)}>No</Do></>} />)}
          {n.drafts.map(j => <Row key={j.id} s="you" to={'review-' + j.id} title={j.title} text={`Read, not started. ${hm(minutesOf(j))}, about ${creditsOf(j)} credits.`} />)}</ul>
}

/** Which project and team is open, and the way to every other one. */
function Switch() {
  const { all, project, setProject, act } = useStore()
  return (
    <Pop left className="tp-proj" label={`Project: ${project.name}. Change project or team`} title={<b>{all.team ?? 'Just you'}</b>} button={<><Tile p={project} size={24} /><span className="tp-names"><b>{project.name}</b><span>{all.team ?? 'Just you'}</span></span>{I.down}</>}>
      <ul className="tp-list" aria-label="Projects">{all.projects.map(p => { const run = all.jobs.filter(j => j.project === p.id && j.state === 'working').length; return <li key={p.id}><button type="button" aria-current={p.id === project.id} onClick={() => { setProject(p.id); if (/^(job|result|review|flow|handover|reports|chat|map)-/.test(location.hash.slice(1))) go('home') }}><Tile p={p} size={24} /><span className="grow">{p.name}</span>{run > 0 && <i className="num">{run} running</i>}{p.id === project.id && I.check}</button></li> })}
        <li><a href="#projects">{I.folder}<span className="grow">Project map</span></a></li>{all.admin && <li><a href="#projects-new">{I.plus}<span className="grow">New project</span></a></li>}</ul>
      <p className="tp-sub">Teams</p><ul className="tp-list" aria-label="Teams">{all.spaces.map(s => <li key={s.id}><Do className="tp-do" wait="Opening" run={async () => { if (await act.team('switch', { space: s.id })) go('home') }}>{I.team}<span className="grow">{s.name}</span></Do></li>)}<li><a href={all.team === null ? '#team' : '#projects-team'}>{I.plus}<span className="grow">{all.team === null ? 'Make this a team' : 'New team'}</span></a></li></ul></Pop>)
}

/** Above every page: the open project, search, what is running, with Stop, and the bell with what needs a yes or a no. */
export default function Top({ pages }: { pages: Array<readonly [string, string, ReactNode]> }) {
  const { all: data, act } = useStore(), [find, setFind] = useState(false), n = useNeeds(), person = usePerson(), page = usePage(), run = data.jobs.filter(j => ['working', 'queued'].includes(j.state)), on = run.filter(j => j.state === 'working').length, mine = run.filter(j => j.owner === data.me)
  useEffect(() => { const t = setTimeout(() => { document.title = (n.total ? `(${n.total}) ` : '') + document.title.replace(/^\(\d+\) /, '') }, 0); return () => clearTimeout(t) }, [n.total, page])
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFind(f => !f) } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [])
  return (
    <header className="n-topbar"><span className="n-topmark"><Lockup size={22} to="#home" /></span><Switch /><span className="n-topgap" />
      <button type="button" className="tp-find" aria-label="Search" onClick={() => setFind(true)}>{I.find}<span>Search</span><kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd></button>{find && <Find close={() => setFind(false)} pages={pages} />}
      {!/^(home|chat|review|handover)/.test(page) && <button type="button" className="n-btn go tp-hand" onClick={() => go('handover')}>{I.hand}<span>Hand over</span></button>}
      {run.length > 0 && <Pop className="tp-run" label={`Hardy is on ${run.length} ${run.length === 1 ? 'job' : 'jobs'}`} button={<><i /><span>{on ? `${on} running` : `${run.length} in line`}</span></>} title={<><b>Running</b>{mine.length > 1 && <Do className="n-btn sm stop" ask="Press again to stop all" wait="Stopping" run={async () => { for (const j of mine) await act.stop(j.id) }}>{I.stop} Stop all mine</Do>}</>}>
        <ul>{run.map(j => { const k = j.steps.filter(s => s.state === 'done').length; return <li key={j.id}><div><a href={'#job-' + j.id}><b>{j.title}</b><span>{j.owner === data.me ? '' : person(j.owner).name + '. '}{j.state === 'queued' ? 'In line' : `Step ${Math.min(k + 1, j.steps.length)} of ${j.steps.length}, ${hm(minutesOf(j))} to go`}</span></a></div>{j.owner === data.me && <Do className="n-btn sm" wait="Stopping" run={() => act.stop(j.id)}>{j.state === 'queued' ? 'Take out' : 'Stop'}</Do>}</li> })}</ul></Pop>}
      <Pop className="n-icon tp-bell" label={n.total ? `Needs you: ${n.total}` : 'Nothing needs you'} button={<>{I.bell}{n.total > 0 && <i>{n.total}</i>}</>} title={<b>Needs you</b>}>
        {n.total === 0 ? <div className="tp-none"><p>Nothing needs you.</p></div> : <NeedsList n={n} act={act} />}
      </Pop>
    </header>)
}
