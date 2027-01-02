import { useEffect, useState } from 'react'
import Logo from '../../components/Logo'
import { Seal } from '../motion'
import { when } from '../plan'
import { go, useJob, usePerson, useStore } from '../store'
import { Copy, Do, Face, Form, Head, I, Mark, Panel, Tabs, Tag, useAgent } from '../ui'
import NextUp from '../Next'
import { Changes, Stuck } from './JobPage'
import { handOverAgain } from './Home'
import type { Job } from '../types'

/** Where the finished work is, for as long as Aurora does not merge it itself. */
function Where({ job }: { job: Job }) {
  const { data, project } = useStore(), base = job.base ?? project.main ?? 'main', lines = `git fetch origin\ngit checkout ${base}\ngit merge origin/${job.branch}\ngit push`
  return <div className="wh"><p><b>Where the work is</b></p><p className="cap">On the branch <code>{job.branch}</code>, pushed to your GitHub project.</p>
    {data.repo ? <a className="n-btn sm full" href={`https://github.com/${data.repo}/compare/${encodeURIComponent(base)}...${encodeURIComponent(job.branch)}?expand=1`} target="_blank" rel="noopener noreferrer">See the lines and merge on GitHub</a> : <><code className="n-cmd">{lines}</code><Copy text={lines} label="Copy the lines to merge it" /></>}</div>
}

/** Finished work. One page of proof, then yes, or no with a reason Hardy keeps. */
export function Results({ id }: { id?: string }) {
  const { data, act } = useStore(), person = usePerson(), [fresh, setNew] = useState('')
  const list = data.jobs.filter(j => ['ready', 'stuck', 'approved', 'declined'].includes(j.state)).sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? '')), open = list.filter(j => ['ready', 'stuck'].includes(j.state)), job = list.find(j => j.id === id) ?? open.find(j => j.owner === data.me) ?? list[0]
  const [tab, setTab] = useState<'proof' | 'changes'>('proof'), [no, setNo] = useState(false), [why, setWhy] = useState(''), [show, setShow] = useState<'open' | 'all'>(open.length ? 'open' : 'all')
  if (!job) return <><Head title="Results" /><div className="n-panel n-empty"><b>Nothing finished yet.</b>Work lands here when every check has run.<br /><button className="n-btn" onClick={() => go('handover')}>Hand something over</button></div></>
  const shown = (show === 'open' ? open : list).slice(0, 30), mine = job.owner === data.me, pass = job.checks.filter(c => c.state === 'pass').length, you = job.checks.filter(c => c.state === 'you'), files = job.steps.flatMap(s => s.files), rep = data.reports.find(r => r.job === job.id)
  const before = job.after.map(a => data.jobs.find(j => j.id === a)).filter((j): j is Job => !!j && !['approved'].includes(j.state))
  return (<>
    <Head title="Results" sub="The proof first. Then your yes or no." />
    <Tabs label="Which results" value={show} onPick={setShow} items={[{ id: 'open', label: 'To decide', count: open.length }, { id: 'all', label: 'All', count: list.length }]} />
    <div className="n-grid g-res">
      <Panel flush><div className="n-rows">{shown.length === 0 && <div className="n-empty">Nothing to decide.</div>}{shown.map(j => <a key={j.id} href={'#result-' + j.id} onClick={() => setNo(false)} aria-current={j.id === job.id} style={j.id === job.id ? { background: 'var(--raise)' } : undefined}><span className="grow"><b>{j.title}</b><Tag s={j.state}>{{ ready: 'Ready', stuck: 'Stuck', approved: 'Approved', declined: 'Declined' }[j.state as 'ready']}</Tag></span></a>)}</div></Panel>
      <div className="n-col">
        <section className="n-panel n-pb" style={{ paddingTop: 22 }}><div><div><p className="rv-out">{job.outcome}</p><p className="cap" style={{ marginTop: 10 }}>{person(job.owner).name}'s job, finished {job.finishedAt && when(job.finishedAt)}. {pass} of {job.checks.length} checks passed{you.length ? `, ${you.length} ${you.length === 1 ? 'needs' : 'need'} your eyes` : ''}.</p></div></div></section>
        {job.state === 'stuck' && <Stuck job={job} />}<NextUp job={job.id} />
        {job.together && <p className={'n-say ' + (job.together.result === 'passed' ? 'ok' : 'warn')}>{job.together.result === 'passed' ? <>Also tested together with {job.together.with.map(w => `"${w.title}"`).join(' and ')}. The tests pass.</> : <>Fine alone, but {job.together.result === 'conflict' ? 'it does not merge cleanly with' : 'the tests fail when it is put together with'} {job.together.with.map((w, i) => <span key={w.id}>{i > 0 && ' and '}<a href={'#result-' + w.id}>"{w.title}"</a></span>)}. Approve one, then decline the other and hand it over again.</>}</p>}
        <Tabs label="Proof or changes" value={tab} onPick={setTab} items={[{ id: 'proof', label: 'Proof', count: job.checks.length }, { id: 'changes', label: 'Changes', count: new Set(files.map(f => f.path)).size }]} />
        {tab === 'proof' ? <Panel flush><ul className="n-rows">{job.checks.map(c => <li key={c.id}><Mark s={c.state} /><span className="grow"><b>{c.text}</b><span className="cap">{c.proof ?? c.how}</span></span></li>)}</ul></Panel> : <Changes key={job.id} job={job} />}
      </div>
      <div className="n-col">
        <Panel title="Your decision">
          {job.state === 'approved' ? <div className="mo-done">{fresh === job.id && <Seal label="Approved" />}<p className="n-say ok">Approved by {person(job.owner).name}{job.base ? `, into ${job.base}` : ''}. It is written in the ledger.</p>{!data.github.connected && <Where job={job} />}</div> : job.state === 'declined' ? <><p className="n-say bad">Declined{job.reason && job.reason !== 'Declined' ? `: ${job.reason}` : '.'}</p>{mine && <button className="n-btn full" style={{ marginTop: 14 }} onClick={() => handOverAgain(job)}>Hand it over again</button>}</>
            : job.state === 'stuck' ? <p className="cap">There is nothing to approve yet.</p> : !mine ? <p className="cap">Only {person(job.owner).name} can decide this.</p>
              : no ? <Form run={async () => { if (await act.decline(job.id, why.trim())) { setNo(false); setWhy('') } }} button="Decline and save" disabled={why.trim().length < 3} extra={<button type="button" className="n-btn quiet" onClick={() => setNo(false)}>Back</button>}><div className="n-field"><label htmlFor="why">Why not?</label><textarea id="why" autoFocus className="n-in" rows={4} maxLength={300} value={why} onChange={e => setWhy(e.target.value)} placeholder="Never change the search index without asking me." /><small>Hardy keeps this as a rule from the next job on.</small></div></Form>
                : <div className="n-col" style={{ gap: 10 }}>{before.length > 0 && <p className="n-say warn">This was built on "{before[0].title}". <a href={'#result-' + before[0].id}>Decide that first</a>.</p>}
                  <Do className="n-btn go big full" disabled={before.length > 0} wait="Approving" run={async () => { if (await act.approve(job)) setNew(job.id) }}>{data.github.connected ? 'Approve and merge' : 'Approve'}</Do><button className="n-btn full" onClick={() => setNo(true)}>Decline</button>
                  <p className="cap" style={{ marginTop: 6 }}>{data.github.connected ? 'Merges exactly the version you see here. If the branch has changed since, Aurora refuses.' : <>Approve writes your yes in the ledger. It does not merge, because GitHub is not connected.{data.github.app && <> <a href="#team">Connect it</a> to merge from here.</>}</>}</p>{!data.github.connected && <Where job={job} />}</div>}
        </Panel>
        <Panel title="What it took"><dl className="sum"><div><dt className="cap">Agents' credits</dt><dd className="num">{job.agentSpent}</dd></div><div><dt className="cap">Hardy's credits</dt><dd className="num">{job.spend.find(s => s.who === 'hardy')!.credits}</dd></div><div><dt className="cap">Sent back</dt><dd className="num">{((n: number) => `${n} ${n === 1 ? 'time' : 'times'}`)(job.steps.reduce((n, s) => n + Math.max(0, s.tries - 1), 0))}</dd></div><div><dt className="cap">Lines changed</dt><dd className="num"><span className="add">+{files.reduce((n, f) => n + f.added, 0)}</span> <span className="del">-{files.reduce((n, f) => n + f.removed, 0)}</span></dd></div></dl>
          <div className="n-col" style={{ gap: 8, marginTop: 18 }}>{rep && <button className="n-btn sm full" onClick={() => go('reports-' + rep.id)}>Read the report</button>}<button className="n-btn sm full" onClick={() => go('job-' + job.id)}>Open the job</button></div></Panel>
      </div>
    </div>
  </>)
}

const SENT: Record<string, string> = { gmail: 'Email', discord: 'Discord', slack: 'Slack' }
export function Reports({ id }: { id?: string }) {
  const { data, act } = useStore(), person = usePerson(), agent = useAgent(), r = data.reports.find(x => x.id === id) ?? data.reports[0], job = useJob(r?.job ?? '')
  if (!r || !job) return <><Head title="Reports"><a className="n-btn" href="#preferences">Where reports go</a></Head><div className="n-panel n-empty"><b>No reports yet.</b>Hardy writes one after each step.</div></>
  const places = Object.entries(r.sent)
  return (<>
    <Head title="Reports" sub="One after every step."><a className="n-btn" href="#preferences">Where reports go</a><Do className="n-btn go" wait="Making the PDF" run={() => act.pdf(r.id)}>Download the PDF</Do></Head>
    <div className="n-grid g-rep">
      <Panel flush><div className="n-rows">{data.reports.map(x => <a key={x.id} href={'#reports-' + x.id} aria-current={x.id === r.id} style={x.id === r.id ? { background: 'var(--raise)' } : undefined}><span className="grow"><b>{x.title}</b><span className="cap">{x.step}, {when(x.at)}</span></span></a>)}</div></Panel>
      <div className="n-col">
        <p className="n-say">{places.length === 0 ? 'This report was only written here. Nothing was sent.' : places.map(([p, s]) => <span key={p} style={{ display: 'block' }}>{s === 'sent' ? <Tag s="done">Sent by {SENT[p]}</Tag> : <Tag s="stuck">{SENT[p]} did not work: {s}</Tag>}</span>)}</p>
        <article className="paper"><div className="top"><span><Logo size={20} />aurora</span><span className="cap" style={{ fontWeight: 400, fontFamily: 'Inter', fontSize: 13 }}>{new Date(r.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span></div>
          <h2>{r.title}</h2><p className="cap">{r.step} of "{job.title}". Handed over by {person(job.owner).name}.</p>
          <h3>In short</h3><p>{r.lines.join(' ')}</p><h3>What was asked for</h3><p>{job.outcome}</p>
          <h3>Checks</h3><table><tbody>{job.checks.map(c => <tr key={c.id}><td>{c.text}{c.proof && <span className="cap"> ({c.proof})</span>}</td><td className={c.state === 'pass' ? 'ok' : ''} style={{ whiteSpace: 'nowrap' }}>{{ pass: 'Passed', fail: 'Failed', waiting: 'Not run yet', you: 'For you to judge' }[c.state]}</td></tr>)}</tbody></table>
          <h3>Who did what</h3><table><tbody>{job.steps.map(p => <tr key={p.id}><td>{p.title}</td><td>{agent(p.agent)?.name ?? 'An agent'}</td><td style={{ whiteSpace: 'nowrap' }}>{{ done: 'Done', working: 'Building', again: 'Sent back', waiting: 'Not started' }[p.state]}</td></tr>)}</tbody></table>
          <p className="cap" style={{ marginTop: 22 }}>Checks and steps show how the job stands now. Nothing reaches the main branch without {person(job.owner).name}'s approval.</p></article>
      </div>
    </div>
  </>)
}

const GROUP = { agents: ['agents', 'handovers'], people: ['manual', 'approval', 'billing'], blocked: ['blocked'] } as const
export function LedgerPage() {
  const { data, act } = useStore(), [chain, setChain] = useState<{ ok: boolean; brokenAt: number | null } | null>(null), top = data.ledger[0]?.seq, [f, setF] = useState<'all' | keyof typeof GROUP>('all'), [q, setQ] = useState('')
  useEffect(() => { let on = true; act.checkLedger().then(c => { if (on && c) setChain(c) }); return () => { on = false } }, [top, act])
  const of = (k: keyof typeof GROUP) => data.ledger.filter(r => (GROUP[k] as readonly string[]).includes(r.kind)), rows = (f === 'all' ? data.ledger : of(f)).filter(r => (r.who + r.what + r.allowed + r.model).toLowerCase().includes(q.toLowerCase()))
  return (<>
    <Head title="Ledger" sub="Who did it, who allowed it, which model."><label className="vh" htmlFor="lq">Search the ledger</label><input id="lq" className="n-in" style={{ width: 260 }} placeholder="Search the ledger" value={q} onChange={e => setQ(e.target.value)} /></Head>
    <p className={'n-say ' + (!chain ? '' : chain.ok ? 'ok' : 'bad')} role="status">{!chain ? 'Checking every line' : chain.ok ? 'Checked just now: no line has been changed.' : `The chain is broken at line ${chain.brokenAt}. Someone changed a line after it was written.`}</p>
    <Tabs label="Kind of event" value={f} onPick={setF} items={[{ id: 'all', label: 'Everything', count: data.ledger.length }, { id: 'agents', label: 'Hardy and agents', count: of('agents').length }, { id: 'people', label: 'People', count: of('people').length }, { id: 'blocked', label: 'Stopped by a rule', count: of('blocked').length }]} />
    <Panel flush><table className="n-table led"><thead><tr><th>Time</th><th>Who</th><th>What</th><th>Allowed by</th><th>Model</th><th>Proof</th></tr></thead><tbody>{rows.map(r => <tr key={r.seq}><td className="num" style={{ whiteSpace: 'nowrap' }}>{when(r.at)}</td><td style={{ whiteSpace: 'nowrap' }}>{r.who}</td><td>{r.what}{r.kind === 'blocked' && <> <Tag s="you">Stopped</Tag></>}</td><td data-l="Allowed by">{r.allowed}</td><td data-l="Model">{r.model}</td><td data-l="Proof"><code className="cap">{r.proof}</code></td></tr>)}{rows.length === 0 && <tr><td colSpan={6} className="n-empty">{data.ledger.length ? 'No events match.' : 'Nothing has happened yet. Every step is written here.'}</td></tr>}</tbody></table></Panel>
    {data.ledger.length === 300 && <p className="cap">These are the newest 300 lines. The check above covers all of them, older ones too.</p>}
  </>)
}
