import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Dropdown } from '../../components/Dropdown'
import { HardyHead } from '../Hardy'
import { clock, clockAfter, creditsOf, hm, minutesOf, planOf } from '../plan'
import { go, usePerson, useStore } from '../store'
import { Do, Face, Faces, Form, I, Mark, useAgent } from '../ui'
import { CreditBox, TimePick } from './Limits'
import { modelName } from '../flow'
import { burst } from '../motion'
import { useBranches } from './Projects'
import { EFFORT } from './Home'
import type { Job } from '../types'

/** What Hardy understood, only shown (the front page). */
export function ReviewCard({ job }: { job: Pick<Job, 'outcome' | 'asked' | 'guesses' | 'checks'> }) {
  return (
    <section className="n-panel" aria-label="Hardy's review">
      <div className="rv-block"><div><div><h3 style={{ marginBottom: 8, color: 'var(--mute)', fontWeight: 500 }}>When you come back</h3><p className="rv-out">{job.outcome}</p></div></div></div>
      <div className="rv-block rv-two">
        <div><h3>You asked for</h3><ul className="rv-list">{job.asked.map(t => <li key={t}><Mark s="pass" /><span>{t}</span></li>)}</ul></div>
        <div><h3>I filled in</h3><ul className="rv-list">{job.guesses.map(g => <li key={g.id}><Mark s="you" /><span>{g.text}<small>{g.why}</small></span></li>)}</ul></div>
      </div>
      <div className="rv-block"><h3>How I will prove it</h3><ul className="rv-list wide">{job.checks.map(c => <li key={c.id}><Mark s={c.kind === 'you' ? 'you' : 'waiting'} /><span>{c.text}<small>{c.how}</small></span></li>)}</ul></div>
    </section>)
}

/** A section that opens by itself when it needs the person, and then stays as they leave it. */
function More({ title, count, open = false, children }: { title: string; count?: ReactNode; open?: boolean; children: ReactNode }) {
  const [on, setOn] = useState(open); useEffect(() => { if (open) setOn(true) }, [open])
  return <details className="hc-more" open={on} onToggle={e => setOn(e.currentTarget.open)}><summary>{title}{count !== undefined && <span>{count}</span>}{I.down}</summary><div>{children}</div></details>
}

/**
 * The card that pops up after Hardy has read a job: what will be true at the end, what it takes, and Go.
 * Everything can still be changed here. After Go the outcome and the checks are locked.
 */
export function HandCard({ job, close }: { job: Job; close: () => void }) {
  const { data, all, act, project } = useStore(), branch = useBranches(job.project), goBtn = useRef<HTMLSpanElement>(null), person = usePerson(), agent = useAgent(), box = useRef<HTMLDialogElement>(null), [out, setOut] = useState<string | null>(null), [check, setCheck] = useState(''), [path, setPath] = useState('')
  useEffect(() => { const d = box.current; if (d && !d.open) { d.showModal(); d.querySelector('h2')?.focus({ preventScroll: true }) } return () => d?.close() }, [])
  const plan = useMemo(() => planOf(data.jobs, data.areas), [data.jobs, data.areas]), slot = plan.ok ? plan.slots.find(s => s.id === job.id) : undefined, start = clock(new Date()), waits = plan.clashes.filter(c => c.second === job.id)
  const need = creditsOf(job), mins = minutesOf(job), hardy = job.spend.find(s => s.who === 'hardy')!.credits, usable = data.agents.filter(a => a.owner === data.me || a.shared), crew = [...new Set(job.steps.map(s => agent(s.agent)).filter(a => !!a))], asleep = [...new Set(crew.filter(a => a.state === 'offline' || a.state === 'new').map(a => a.name))]
  const blocked = job.steps.some(s => !s.agent) ? 'agent' : !job.writes.length ? 'files' : hardy > data.credits.left ? 'credits' : null
  const others = data.jobs.filter(j => j.owner === data.me && j.state === 'draft' && j.id !== job.id && j.writes.length && j.steps.every(s => s.agent)), run = (ids: string[]) => async () => { const at = goBtn.current?.getBoundingClientRect(); if (await act.go(ids)) { close(); burst(at) } }
  return (
    <dialog ref={box} className="hc" aria-labelledby="hc-t" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === box.current) close() }}>
      <div className="hc-wrap"><div className="hc-in">
        <header><h2 id="hc-t" tabIndex={-1}><HardyHead size={28} />Here is what I understood</h2><button className="n-icon" aria-label="Close" onClick={close}>{I.x}</button></header>
        <div className="hc-body">
          {out === null ? <div className="hc-out"><p>{job.outcome}</p><button className="n-a" onClick={() => setOut(job.outcome)}>Correct this</button></div>
            : <Form run={async () => { if (await act.edit(job.id, { outcome: out.trim() })) setOut(null) }} button="Save" disabled={out.trim().length < 5} extra={<button type="button" className="n-btn quiet" onClick={() => setOut(null)}>Cancel</button>}><label className="vh" htmlFor="out">The finished result</label><textarea id="out" autoFocus className="n-in" rows={3} maxLength={400} value={out} onChange={e => setOut(e.target.value)} /></Form>}

          {job.question && <fieldset className="hc-ask"><legend>{job.question.text}</legend>{job.question.options.map((o, i) => <label key={o}><input type="radio" name={'q' + job.id} checked={job.question!.pick === i} onChange={() => act.edit(job.id, { pick: i })} /><span>{o}</span></label>)}</fieldset>}

          <div className="hc-3">
            <div><span>Time</span><b>{hm(mins)}</b><label htmlFor="hc-h">Stop after</label><TimePick id="hc-h" value={job.hours} set={h => void act.edit(job.id, { hours: h })} /></div>
            <div><span>You pay Aurora</span><b className="num">{hardy}<small> credits</small></b><span className="hc-own num">and about {need - hardy} from your agents' own plan</span><label htmlFor="hc-c">Stop at, in all</label><CreditBox id="hc-c" value={job.cap} save={n => act.edit(job.id, { capCredits: n })} /></div>
            <div><span>Who works on it</span><b className="hc-crew">{crew.length ? <Faces ids={[...new Set(crew.map(a => a.owner))]} size={30} /> : 'Nobody yet'}</b><label>{slot ? (slot.start ? `Starts about ${clockAfter(start, slot.start)}, done by about ${clockAfter(start, slot.end)}` : `Starts now, done by about ${clockAfter(start, slot.end)}`) : ''}</label></div>
          </div>
          <div className="hc-with"><span className="n-dd ic">{I.branch}<label className="vh" htmlFor="hc-b">Branch</label>{branch.names.length ? <Dropdown id="hc-b" label="Start from and merge into this branch" value={job.base ?? branch.main ?? ''} onChange={v => void act.edit(job.id, { base: v })} options={branch.names.map(n => ({ value: n, label: n }))} /> : <span className="hm-none">{job.base ?? project.main ?? 'main branch'}</span>}</span>
            <span className="n-dd ic">{I.chip}<label className="vh" htmlFor="hc-m">Model</label><Dropdown id="hc-m" label="Model" value={job.model} onChange={v => void act.edit(job.id, { model: v })} options={[{ value: 'auto', label: 'Auto', hint: 'Fits each step' }, ...all.models.map(m => ({ value: m.id, label: m.name, hint: m.hint }))]} /></span>
            <span className="n-dd"><label className="vh" htmlFor="hc-e">Effort</label><Dropdown id="hc-e" label="How hard it thinks" value={job.effort} onChange={v => void act.edit(job.id, { effort: v })} options={EFFORT} /></span></div>
          {!data.github.connected && !blocked && <p className="n-say">{data.github.app ? <>GitHub is not connected, so after your yes you merge the branch yourself. <a href="#team">Connect it</a></> : 'After your yes you merge the branch yourself. Aurora cannot merge for you yet.'}</p>}
          {!blocked && asleep.length > 0 && <p className="n-say warn">{asleep.join(' and ')} {asleep.length === 1 ? 'is' : 'are'} not running right now. You can press Go, but the job waits until the helper is started on that computer. <a href="#agents">How</a></p>}
          {job.cap < need && <p className="n-say warn">The credit limit is below what I expect to need, so I may stop before the end.</p>}
          {job.hours * 60 < mins && <p className="n-say warn">The time limit is shorter than the work I expect, so I may stop before the end.</p>}
          {job.by === 'words' && <p className="n-say warn">{data.on.model ? 'My model did not answer just now, so this card only repeats your words. Check it with care.' : 'I could not read this with my model, so the card only repeats your words. Check it with care.'}</p>}
          {waits.map(c => { const f = data.jobs.find(j => j.id === c.first)!; return <p key={c.first} className="n-say">Goes after {f.owner === data.me ? 'your' : person(f.owner).name + "'s"} job "{f.title}", because {c.why === 'reads' ? 'it uses files that job changes' : <>both change <code>{c.on}</code></>}.</p> })}

          <More title="What I filled in myself" count={job.guesses.length} open={job.guesses.length > 0}>{job.guesses.length === 0 ? <p className="cap">Nothing. I will only do what you wrote.</p> : <ul className="rv-list">{job.guesses.map(g => <li key={g.id}><Mark s="you" /><span>{g.text}<small>{g.why}</small></span><button className="rv-x" aria-label={`Remove: ${g.text}`} onClick={() => act.edit(job.id, { dropGuess: g.id })}>{I.x}</button></li>)}</ul>}{job.left.length > 0 && <p className="cap" style={{ marginTop: 12 }}>Not part of this job: {job.left.map(l => l.replace(/\.$/, '')).join('; ')}.</p>}</More>
          <More title="What you asked for" count={job.asked.length}><ul className="rv-list">{job.asked.map(t => <li key={t}><Mark s="pass" /><span>{t}</span></li>)}</ul></More>
          <More title="How I will prove it" count={`${job.checks.length} checks`}><ul className="rv-list">{job.checks.map(c => <li key={c.id}><Mark s={c.kind === 'you' ? 'you' : 'waiting'} /><span>{c.text}<small>{c.how}</small></span>{c.kind !== 'tests' && <button className="rv-x" aria-label={`Remove check: ${c.text}`} onClick={() => act.edit(job.id, { dropCheck: c.id })}>{I.x}</button>}</li>)}</ul>
            <form className="n-add" onSubmit={async e => { e.preventDefault(); if (check.trim() && await act.edit(job.id, { addCheck: check.trim() })) setCheck('') }}><label className="vh" htmlFor="ac">Add a check</label><input id="ac" className="n-in" maxLength={160} value={check} onChange={e => setCheck(e.target.value)} placeholder="Add something that must be true" /><button className="n-btn sm" disabled={!check.trim()}>Add</button></form></More>
          <More title="Steps and agents" count={job.steps.length} open={blocked === 'agent' && usable.length > 0}><ol className="hc-steps">{job.steps.map(s => <li key={s.id}><span><b>{s.title}</b><span className="cap">{hm(s.minutes)}{s.agent && `, ${modelName(all, s.model, agent(s.agent)?.tool)}, ${s.effort} effort`}{s.why && s.why !== 'You picked it' && `. ${s.why}`}</span></span><label className="vh" htmlFor={'ag' + s.id}>Agent for {s.title}</label><span className="n-dd"><Dropdown id={'ag' + s.id} label={`Agent for ${s.title}`} placeholder="Pick an agent" value={s.agent ?? ''} onChange={v => act.edit(job.id, { stepAgent: { step: s.id, agent: v } })} options={usable.map(u => ({ value: u.id, label: `${person(u.owner).name}, ${u.tool}` }))} /></span></li>)}</ol><p className="cap" style={{ marginTop: 12 }}>Agents run on their owner's own plan. Only Hardy's {hardy} credits are paid to Aurora.</p></More>
          <More title="Files it may change" count={job.writes.length} open={false}>{job.writes.length === 0 && <p className="cap" style={{ marginBottom: 12 }}>None yet.</p>}<div className="n-chips">{job.writes.map(w => <span key={w}><code>{w}</code><button className="rv-x" aria-label={`Remove ${w}`} onClick={() => act.edit(job.id, { writes: job.writes.filter(x => x !== w) })}>{I.x}</button></span>)}</div>
            <form className="n-add" onSubmit={async e => { e.preventDefault(); if (path.trim() && await act.edit(job.id, { writes: [...job.writes, path.trim()] })) setPath('') }}><label className="vh" htmlFor="fp">Folder or file</label><input id="fp" className="n-in n-mono" value={path} onChange={e => setPath(e.target.value)} placeholder="src/invoices" /><button className="n-btn sm" disabled={!path.trim()}>Add</button></form></More>
          {(job.word || job.risk) && <More title="My honest view"><p>{job.word}</p><p className="cap" style={{ marginTop: 6 }}>{job.risk}</p></More>}
        </div>
        {blocked && <div className="hc-need" role="status">
          {blocked === 'agent' && job.model !== 'auto' && <p className="n-say warn">No {all.models.find(m => m.id === job.model)?.tool === 'codex' ? 'Codex' : 'Claude Code'} is connected in {project.name}, and {modelName(all, job.model)} only runs there. Pick Auto or connect one.</p>}
          {blocked === 'agent' && job.model === 'auto' && <p className="n-say warn">{usable.length ? 'Pick an agent for each step below.' : <>No agent is connected yet. <a href="#agents">Connect your Claude Code or Codex</a>. This card waits for you.</>}</p>}
          {blocked === 'credits' && <p className="n-say warn">Hardy needs {hardy} credits and you have {data.credits.left}. <a href="#credits">Get credits</a></p>}
          {blocked === 'files' && <form onSubmit={async e => { e.preventDefault(); if (path.trim() && await act.edit(job.id, { writes: [path.trim()] })) setPath('') }}><label htmlFor="fn"><b>One thing is missing before Go:</b> which folder or file may I change?</label><div className="n-add"><input id="fn" className="n-in n-mono" value={path} onChange={e => setPath(e.target.value)} placeholder="src/invoices" /><button className="n-btn sm" disabled={!path.trim()}>Add</button></div></form>}
        </div>}
        <footer><Do className="n-btn quiet" ask="Press again to delete" run={async () => { if (await act.drop(job.id)) close() }}>Delete</Do><button className="n-btn quiet" onClick={() => go('handover-' + job.id)}>Change words</button>
          {others.length > 0 && !blocked && <Do run={run([job.id, ...others.map(j => j.id)])} wait="Handing over">Go on all {others.length + 1}</Do>}
          <span ref={goBtn} className="hc-go"><Do className="n-btn go big" disabled={!!blocked} run={run([job.id])} wait="Handing over">Go</Do></span></footer>
      </div></div>
    </dialog>)
}
