import { useEffect, useRef, useState, type ReactNode } from 'react'
import Hardy from './Hardy'
import { creditsOf, hm, minutesOf, when } from './plan'
import { go, usePage, usePerson, useStore } from './store'
import { Do, I, Mark } from './ui'
import { Lockup } from './screens/Outside'
import type { Job } from './types'

/** A small square that opens under its button and closes on Escape, on a click outside, or when the page changes. */
function Pop({ button, label, className, title, children }: { button: ReactNode; label: string; className: string; title: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), page = usePage()
  useEffect(() => setOpen(false), [page])
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus() } }
    document.addEventListener('pointerdown', out); document.addEventListener('keydown', esc); return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc) }
  }, [open])
  return <div className="tp" ref={box}><button type="button" className={className} aria-label={label} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>{button}</button>{open && <div className="tp-box" role="dialog" aria-label={label}><header>{title}</header><div>{children}</div></div>}</div>
}

/** Everything that waits for this person. */
function useNeeds() {
  const { data } = useStore(), mine = (s: Job['state']) => data.jobs.filter(j => j.state === s && j.owner === data.me)
  const n = { offers: data.transfers.incoming, ready: mine('ready'), stuck: mine('stuck'), drafts: mine('draft'), swaps: data.jobs.filter(j => j.owner === data.me && j.swap && j.state === 'queued') }
  return { ...n, total: n.offers.length + n.ready.length + n.stuck.length + n.drafts.length + n.swaps.length }
}
const Row = ({ s, to, title, text, act }: { s: 'pass' | 'fail' | 'you'; to?: string; title: string; text: string; act?: ReactNode }) => (
  <li><Mark s={s} /><div>{to ? <a href={'#' + to}><b>{title}</b><span>{text}</span></a> : <><b>{title}</b><span>{text}</span></>}{act && <div className="tk-act">{act}</div>}</div></li>)

/** Above every page: what is running, with Stop, and the bell with what needs a yes or a no. */
export default function Top() {
  const { data, act } = useStore(), n = useNeeds(), person = usePerson(), page = usePage(), run = data.jobs.filter(j => ['working', 'queued'].includes(j.state)), mine = run.filter(j => j.owner === data.me)
  useEffect(() => { const t = setTimeout(() => { document.title = (n.total ? `(${n.total}) ` : '') + document.title.replace(/^\(\d+\) /, '') }, 0); return () => clearTimeout(t) }, [n.total, page])
  return (
    <header className="n-topbar"><span className="n-topmark"><Lockup size={22} to="#home" /></span><span className="n-topgap" />
      {run.length > 0 && <Pop className="tp-run" label={`Hardy is on ${run.length} ${run.length === 1 ? 'job' : 'jobs'}`} button={<><i /><span>{run.length} running</span></>} title={<><b>Running</b>{mine.length > 1 && <Do className="n-btn sm stop" ask="Press again to stop all" wait="Stopping" run={async () => { for (const j of mine) await act.stop(j.id) }}>{I.stop} Stop all mine</Do>}</>}>
        <ul>{run.map(j => { const k = j.steps.filter(s => s.state === 'done').length; return <li key={j.id}><div><a href={'#job-' + j.id}><b>{j.title}</b><span>{j.owner === data.me ? '' : person(j.owner).name + '. '}{j.state === 'queued' ? 'In line' : `Step ${Math.min(k + 1, j.steps.length)} of ${j.steps.length}, ${hm(minutesOf(j))} to go`}</span></a></div>{j.owner === data.me && <Do className="n-btn sm" wait="Stopping" run={() => act.stop(j.id)}>{j.state === 'queued' ? 'Take out' : 'Stop'}</Do>}</li> })}</ul></Pop>}
      <Pop className="n-icon tp-bell" label={n.total ? `Needs you: ${n.total}` : 'Nothing needs you'} button={<>{I.bell}{n.total > 0 && <i>{n.total}</i>}</>} title={<b>Needs you</b>}>
        {n.total === 0 ? <div className="tp-none"><Hardy mood="sleep" size={72} /><p>Nothing needs you.</p></div> : <ul>
          {n.offers.map(t => <Row key={t.id} s="you" title={`${t.from} wants to make you the admin`} text={`The offer ends ${when(t.expiresAt)}.`} act={<><Do className="n-btn sm" run={() => act.team('transfer-respond', { id: t.id, accept: true }, 'You are the admin now.')}>Accept</Do><Do className="n-btn sm quiet" run={() => act.team('transfer-respond', { id: t.id, accept: false })}>Decline</Do></>} />)}
          {n.ready.map(j => <Row key={j.id} s="pass" to={'result-' + j.id} title={j.title} text={`Done. ${j.checks.filter(c => c.state === 'pass').length} checks passed, ${j.checks.filter(c => c.state === 'you').length} for you to judge.`} />)}
          {n.stuck.map(j => <Row key={j.id} s="fail" to={'job-' + j.id} title={j.title} text={`${j.stopped ? 'You stopped it.' : 'Stuck.'} ${j.stopped ? 'Continue or drop it.' : j.why ?? ''}`} />)}
          {n.swaps.map(j => <Row key={j.id} s="you" title={`${j.swap!.from} asks to go before "${j.title}"`} text="Both jobs change the same files." act={<><Do className="n-btn sm" run={() => act.answerSwap(j.id, true)}>Let them</Do><Do className="n-btn sm quiet" run={() => act.answerSwap(j.id, false)}>No</Do></>} />)}
          {n.drafts.map(j => <Row key={j.id} s="you" to={'review-' + j.id} title={j.title} text={`Read, not started. ${hm(minutesOf(j))}, about ${creditsOf(j)} credits.`} />)}</ul>}
      </Pop>
    </header>)
}
