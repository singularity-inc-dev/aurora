import { useMemo, useState } from 'react'
import { Dropdown } from '../../components/Dropdown'
import { clock, clockAfter, creditsOf, hm, minutesOf, planOf } from '../plan'
import { go, usePerson, useStore } from '../store'
import { Do, Donut, Face, Form, Head, I, Mark, Panel, Tabs, useAgent } from '../ui'
import type { Actions } from '../store'
import type { Job } from '../types'

/** What Hardy understood, in Hardy's words. With `edit` it can be corrected; without it, it is only shown (the front page). */
export function ReviewCard({ job, edit }: { job: Pick<Job, 'id' | 'outcome' | 'asked' | 'guesses' | 'checks' | 'left' | 'by'>; edit?: Actions['edit'] }) {
  const [words, setWords] = useState<string | null>(null), [check, setCheck] = useState('')
  return (
    <section className="n-panel" aria-label="Hardy's review">
      <div className="rv-block"><div className="rv-hardy"><Face who="hardy" size={38} /><div><h3 style={{ fontSize: 14, marginBottom: 8, color: 'var(--mute)', fontWeight: 500 }}>When you come back</h3>
        {words === null ? <><p className="rv-out">{job.outcome}</p>{edit && <button className="n-btn sm" style={{ marginTop: 14 }} onClick={() => setWords(job.outcome)}>Correct this</button>}</>
          : <Form run={async () => { if (await edit!(job.id, { outcome: words.trim() })) setWords(null) }} button="Save" disabled={words.trim().length < 5} extra={<button type="button" className="n-btn quiet" onClick={() => setWords(null)}>Cancel</button>}><label className="vh" htmlFor="out">The finished result</label><textarea id="out" autoFocus className="n-in" rows={4} maxLength={400} value={words} onChange={e => setWords(e.target.value)} /></Form>}</div></div></div>
      <div className="rv-block rv-two">
        <div><h3>You asked for</h3><ul className="rv-list">{job.asked.map(t => <li key={t}><Mark s="pass" /><span>{t}</span></li>)}</ul></div>
        <div><h3>I filled in</h3><ul className="rv-list">{job.guesses.map(g => <li key={g.id}><Mark s="you" /><span>{g.text}<small>{g.why}</small></span>{edit && <button className="rv-x" aria-label={`Remove: ${g.text}`} onClick={() => edit(job.id, { dropGuess: g.id })}>{I.x}</button>}</li>)}
          {job.guesses.length === 0 && <li className="cap">Nothing. I will only do what you wrote.</li>}</ul></div>
      </div>
      <div className="rv-block"><h3>How I will prove it</h3><ul className="rv-list wide">{job.checks.map(c => <li key={c.id}><Mark s={c.kind === 'you' ? 'you' : 'waiting'} /><span>{c.text}<small>{c.how}</small></span>{edit && c.kind !== 'tests' && <button className="rv-x" aria-label={`Remove check: ${c.text}`} onClick={() => edit(job.id, { dropCheck: c.id })}>{I.x}</button>}</li>)}</ul>
        {edit && <form className="n-add" onSubmit={async e => { e.preventDefault(); if (check.trim() && await edit(job.id, { addCheck: check.trim() })) setCheck('') }}><label className="vh" htmlFor="ac">Add a check</label><input id="ac" className="n-in" maxLength={160} value={check} onChange={e => setCheck(e.target.value)} placeholder="Add something that must be true" /><button className="n-btn sm" disabled={!check.trim()}>Add</button></form>}</div>
      {edit && job.left.length > 0 && <div className="rv-block"><h3>Not part of this job</h3><ul className="rv-list">{job.left.map(l => <li key={l} className="cap">{l}</li>)}</ul></div>}
    </section>)
}

function Files({ job }: { job: Job }) {
  const { act } = useStore(), [path, setPath] = useState('')
  return (
    <Panel title="Files this job may change">
      {job.writes.length === 0 && <p className="n-say warn" style={{ marginBottom: 12 }}>Hardy could not tell. Add at least one folder or file, like <code>src/invoices</code>.</p>}
      <div className="n-chips">{job.writes.map(w => <span key={w}><code>{w}</code><button className="rv-x" aria-label={`Remove ${w}`} onClick={() => act.edit(job.id, { writes: job.writes.filter(x => x !== w) })}>{I.x}</button></span>)}</div>
      <form className="n-add" onSubmit={async e => { e.preventDefault(); if (path.trim() && await act.edit(job.id, { writes: [...job.writes, path.trim()] })) setPath('') }}><label className="vh" htmlFor="fp">Folder or file</label><input id="fp" className="n-in n-mono" value={path} onChange={e => setPath(e.target.value)} placeholder="src/invoices" /><button className="n-btn sm" disabled={!path.trim()}>Add</button></form>
      <p className="cap" style={{ marginTop: 12 }}>Hardy sends back anything outside these.</p></Panel>)
}

export default function Review({ id }: { id: string }) {
  const { data, act } = useStore(), person = usePerson(), agent = useAgent(), start = clock(new Date())
  const drafts = data.jobs.filter(j => j.owner === data.me && j.state === 'draft'), job = drafts.find(j => j.id === id)
  const plan = useMemo(() => planOf(data.jobs, data.areas), [data.jobs, data.areas])
  if (!job) return <div className="n-panel n-empty"><b>This job is not waiting for a yes.</b>It is handed over or deleted.<br /><button className="n-btn" onClick={() => go(data.jobs.some(j => j.id === id) ? 'job-' + id : 'handover')}>{data.jobs.some(j => j.id === id) ? 'Open the job' : 'Write a new one'}</button></div>
  const slot = plan.ok ? plan.slots.find(s => s.id === id) : undefined, waits = plan.clashes.filter(c => c.second === id), total = creditsOf(job), mins = minutesOf(job)
  const usable = data.agents.filter(a => a.owner === data.me || a.shared), hardy = job.spend.find(s => s.who === 'hardy')!.credits
  const blocked = !job.writes.length ? 'Add the files this job may change first.' : job.steps.some(s => !s.agent) ? 'Connect an agent, then pick it for each step.' : hardy > data.credits.left ? `Hardy needs ${hardy} credits and you have ${data.credits.left}.` : null
  const all = drafts.filter(j => j.writes.length && j.steps.every(s => s.agent)), confirm = (ids: string[]) => async () => { if (await act.go(ids)) go('queue') }
  return (<>
    <Head title="Check what Hardy understood" sub="Fix anything that is wrong now. After you say yes, the outcome and the checks are locked." />
    {drafts.length > 1 && <Tabs label="Jobs to review" value={id} onPick={t => go('review-' + t)} items={drafts.map(j => ({ id: j.id, label: j.title }))} />}
    {job.by === 'words' && <p className="n-say warn">{data.on.model ? 'Hardy\'s model did not answer just now, so this card repeats your own words. Change your words to try again, or fill in the rest here.' : 'No reading model is connected on this server, so this card repeats your own words. Fill in the files and checks yourself.'}</p>}
    <div className="n-grid g-32">
      <div className="n-col">
        <ReviewCard job={job} edit={act.edit} />
        {(job.word || job.question) && <section className="n-panel n-pb" style={{ paddingTop: 20 }}><div className="rv-hardy"><Face who="hardy" size={38} /><div>
          <b style={{ fontWeight: 600 }}>Hardy's word</b><p style={{ marginTop: 4 }}>{job.word}</p><p className="cap" style={{ marginTop: 8 }}>{job.risk}</p>
          {job.question && <div style={{ marginTop: 20 }}><b style={{ fontWeight: 600 }}>{job.question.text}</b><div className="rv-opts" role="radiogroup" aria-label={job.question.text}>{job.question.options.map((o, i) => <label key={o}><input type="radio" name={'q' + job.id} checked={job.question!.pick === i} onChange={() => act.edit(job.id, { pick: i })} />{o}{i === 0 && <small>Hardy's choice</small>}</label>)}</div></div>}
        </div></div></section>}
        <Files job={job} />
      </div>
      <div className="n-col">
        <Panel title="Who does each step"><ul className="rv-people">{job.steps.map((s, i) => { const a = agent(s.agent); return (
          <li key={s.id}>{a ? <Face who={a.owner} size={36} /> : <span className="j-n">{i + 1}</span>}<span style={{ flex: 1, minWidth: 0 }}><b>{s.title}</b><span style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 5 }}>
            <label className="vh" htmlFor={'ag' + s.id}>Agent for {s.title}</label><span className="n-dd"><Dropdown id={'ag' + s.id} label={`Agent for ${s.title}`} placeholder="Pick an agent" value={s.agent ?? ''} onChange={v => act.edit(job.id, { stepAgent: { step: s.id, agent: v } })} options={usable.map(u => ({ value: u.id, label: `${person(u.owner).name}, ${u.tool}` }))} /></span><span className="cap">{hm(s.minutes)}</span></span></span></li>) })}
          <li><Face who="hardy" size={36} /><span><b>Hardy</b><span className="cap">Checks every step</span></span></li></ul>
          {usable.length === 0 && <button className="n-btn full" style={{ marginTop: 16 }} onClick={() => go('agents')}>Connect an agent</button>}</Panel>
        <Panel title="Credits I expect to use" className="tall"><Donut rows={job.spend} label="Expected credits" />
          <p className="cap" style={{ marginTop: 16 }}>An estimate. I stop at {job.cap}. Agents run on their owner's own plan; only Hardy's {hardy} are paid to Aurora.</p>{job.cap < total && <p className="n-say warn" style={{ marginTop: 14 }}>Your limit is below what I expect to need, so I may stop before the end.</p>}</Panel>
        <Panel title="Time">
          <div className="rv-time"><b>{hm(mins)}</b><span className="cap">of work, estimated</span></div>
          <div className="rv-bar" aria-hidden="true">{job.steps.map(s => <i key={s.id} style={{ flex: s.minutes, background: s.agent ? `var(--c${person(agent(s.agent)?.owner ?? '').colour})` : undefined }} title={`${s.title}, ${hm(s.minutes)}`} />)}</div>
          {slot && <div className="rv-ends num"><span>{slot.start ? `Starts about ${clockAfter(start, slot.start)}` : 'Starts at once'}</span><span>Done by about {clockAfter(start, slot.end)}</span></div>}
          {waits.map(c => { const f = data.jobs.find(j => j.id === c.first)!; return <p key={c.first} className="n-say warn" style={{ marginTop: 16 }}>Goes after {f.owner === data.me ? 'your' : person(f.owner).name + "'s"} job "{f.title}". {c.why === 'reads' ? 'It uses files that job changes.' : <>Both change <code>{c.on}</code>.</>}</p> })}
        </Panel>
      </div>
    </div>
    <div className="rv-go"><span className="cap" role="status">{blocked ?? `${total} credits expected, ${job.cap} at most. You approve before anything reaches main.`}</span>
      <button className="n-btn" onClick={() => go('handover-' + job.id)}>Change my words</button>
      {all.length > 1 && <Do run={confirm(all.map(j => j.id))} wait="Handing over">Hand over all {all.length}</Do>}
      <Do className="n-btn go big" disabled={!!blocked} run={confirm([job.id])} wait="Handing over">Yes, hand it over</Do>
    </div>
  </>)
}
