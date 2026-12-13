import { useEffect, useState } from 'react'
import { api, cap as cap1, type Conflict, type TaskDto } from '../api'
import { useSession } from '../auth'
import { Example, WillNot } from '../components/ui'

const aways = [['Tonight', 'Tonight 18:00 to 09:00'], ['A day', 'Tomorrow 18:00 to 18:00'], ['This weekend', 'Fri 18:00 to Mon 09:00'], ['Custom', 'Pick dates']]
const OFFLINE: TaskDto[] = [
  { id: 'o1', owner: 'asha', title: 'Webhook tests', branch: 'feat/webhook-tests', estCents: 300, handedOffTo: "Tom's agent", status: 'proposed', checks: null, headSha: null, prRef: null, branchChanged: false },
  { id: 'o2', owner: 'asha', title: 'Ledger migration', branch: 'feat/ledger-v2', estCents: 350, handedOffTo: 'Hardy', status: 'proposed', checks: null, headSha: null, prRef: null, branchChanged: false },
  { id: 'o3', owner: 'asha', title: 'Invoice PDF', branch: 'feat/invoice-pdf', estCents: 200, handedOffTo: null, status: 'proposed', checks: null, headSha: null, prRef: null, branchChanged: false },
]

type Draft = { away: number; sel: Record<string, boolean>; credits: string; branches: string; report: string; worker: 'gemini' | 'agent' }
const draftKey = (s: { projectId: string; owner: string } | null) => (s ? `aurora-draft:${s.projectId}:${s.owner}` : null)
const readDraft = (key: string | null): Partial<Draft> => { try { const j = key ? JSON.parse(localStorage.getItem(key) ?? 'null') : null; return j && typeof j === 'object' ? j : {} } catch { return {} } }

export default function Handover() {
  const session = useSession()
  const key = draftKey(session)
  const [d0] = useState(() => readDraft(key)) // a draft saved earlier on this device
  const [tasks, setTasks] = useState<TaskDto[]>([])
  const [offline, setOffline] = useState(false)
  const [centsPerCredit, setCpc] = useState(17)
  const [ownerCap, setOwnerCap] = useState<{ capCents: number; spentCents: number } | null>(null)
  const [away, setAway] = useState(typeof d0.away === 'number' && d0.away >= 0 && d0.away < aways.length ? d0.away : 2)
  const [sel, setSel] = useState<Record<string, boolean>>(d0.sel && typeof d0.sel === 'object' ? d0.sel : {})
  const [credits, setCredits] = useState(typeof d0.credits === 'string' ? d0.credits : '40 credits')
  const [branches, setBranches] = useState(typeof d0.branches === 'string' ? d0.branches : 'feat/*')
  const [report, setReport] = useState(typeof d0.report === 'string' ? d0.report : 'Mon 09:00, in the cockpit')
  const [worker, setWorker] = useState<'gemini' | 'agent'>(d0.worker === 'agent' ? 'agent' : 'gemini')
  const [state, setState] = useState<'draft' | 'saved' | 'sending' | 'sent'>('draft')
  const [msg, setMsg] = useState<{ text: string; bad: boolean; conflicts?: Conflict[] } | null>(null)

  const load = () => api<{ tasks: TaskDto[]; cap: { capCents: number; spentCents: number } | null; centsPerCredit: number }>('/handover').then(r => {
    if (r.ok) { setTasks(r.data.tasks); setOwnerCap(r.data.cap); setCpc(r.data.centsPerCredit); setOffline(false); setSel(s => Object.keys(s).length ? s : Object.fromEntries(r.data.tasks.slice(0, 2).map(t => [t.id, true]))) }
    else { setOffline(true); setTasks(OFFLINE); setSel({ o1: true, o2: true }) }
  })
  useEffect(() => { load() }, [session?.token]) // eslint-disable-line react-hooks/exhaustive-deps

  // A member proposes a task of their own (title, files it will change, cost estimate).
  const [nt, setNt] = useState({ title: '', files: '', cents: '200' }); const [ntErr, setNtErr] = useState('')
  const addTask = async () => {
    setNtErr('')
    const r = await api<{ task: TaskDto }>('/handover', { method: 'PUT', body: { title: nt.title, claims: nt.files, estCents: parseInt(nt.cents, 10) } })
    if (r.ok) { setNt({ title: '', files: '', cents: '200' }); setSel(s => ({ ...s, [r.data.task.id]: true })); await load() } else setNtErr(r.message)
  }

  const chosen = tasks.filter(t => sel[t.id])
  const est = chosen.reduce((s, t) => s + t.estCents, 0)
  const creditNum = parseFloat(credits.replace(',', '.'))
  const capCents = Number.isFinite(creditNum) && creditNum >= 0 ? Math.round(creditNum * centsPerCredit) : NaN

  const saveDraft = () => {
    if (!key) { setMsg({ text: 'Sign in first, then you can save a draft.', bad: true }); return }
    try { localStorage.setItem(key, JSON.stringify({ away, sel, credits, branches, report, worker } satisfies Draft)); setState('saved'); setMsg({ text: 'Draft saved on this device. It comes back when you open this page again. Nothing was handed over.', bad: false }) }
    catch { setMsg({ text: 'This browser would not let me save the draft.', bad: true }) }
  }
  const submit = async () => {
    setMsg(null)
    if (!session && !offline) { setMsg({ text: 'Sign in as an owner first (top right).', bad: true }); return }
    setState('sending')
    if (offline) { setState('sent'); setMsg({ text: 'Offline demo: shown as handed over, but nothing was saved or checked.', bad: false }); return }
    const r = await api<{ message: string }>('/handover', { method: 'POST', body: { taskIds: chosen.map(t => t.id), away: aways[away][0], capCents, allowedBranches: branches, reportBack: report, worker } })
    if (r.ok) { setState('sent'); setMsg({ text: r.data.message, bad: false }) }
    else { setState('draft'); setMsg({ text: r.message, bad: true, conflicts: r.conflicts }); if (r.down) setOffline(true) }
  }

  return (<>
    <div><h1 className="h1">Hand over {session ? session.name + '’s' : 'your'} work</h1><p style={{ margin: '6px 0 0', color: 'var(--mute)' }}>Tell Hardy when you are away. Your team’s agents carry on from where you stopped.</p></div>
    <div className="cols">
      <div className="stack col" style={{ flex: '3 1 560px' }}>
        <section className="panel" aria-label="Away"><div className="ph"><strong>1 · Away for</strong></div>
          <div style={{ padding: 18, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            {aways.map(([l], i) => <button key={l} className={'chip' + (i === away ? ' s' : '')} aria-pressed={i === away} onClick={() => setAway(i)}>{l}</button>)}
            <span className="mono cap" style={{ marginLeft: 'auto' }}>{aways[away][1]}</span></div></section>
        <section className="panel grow" aria-label="Tasks"><div className="ph"><strong>2 · Tasks to hand over</strong><span className="cap" style={{ marginLeft: 'auto' }}>{chosen.length} of {tasks.length} selected · est. {est}¢</span></div>
          <div className="scroll">
          {tasks.length === 0 && <div className="cap" style={{ padding: 18 }}>No open tasks yet. Add one below.</div>}
          {tasks.map((t, i) => (
            <label key={t.id} className="row" style={i === 0 ? { borderTop: 0 } : undefined}>
              <input type="checkbox" checked={!!sel[t.id]} onChange={() => setSel(s => ({ ...s, [t.id]: !s[t.id] }))} style={{ accentColor: '#1FD43B', width: 18, height: 18 }} />
              <span style={{ flex: 1 }}>{t.title}<div className="mono cap">{t.branch} · {t.estCents}¢</div></span><span className="pill">{t.handedOffTo ? 'to ' + t.handedOffTo : 'keep mine'}</span></label>))}</div>
          {!offline && <div className="newtask" style={{ padding: '10px 16px', borderTop: '1px solid var(--line)', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <label htmlFor="nt1" style={{ position: 'absolute', left: -9999 }}>New task title</label><input id="nt1" className="in" placeholder="New task: title" maxLength={80} value={nt.title} onChange={e => setNt({ ...nt, title: e.target.value })} style={{ flex: '2 1 150px', minWidth: 0 }} />
            <label htmlFor="nt2" style={{ position: 'absolute', left: -9999 }}>Files it will change</label><input id="nt2" className="in mono" placeholder="files, e.g. src/invoices" value={nt.files} onChange={e => setNt({ ...nt, files: e.target.value })} style={{ flex: '2 1 150px', minWidth: 0 }} />
            <label htmlFor="nt3" style={{ position: 'absolute', left: -9999 }}>Estimate in cents</label><input id="nt3" className="in" inputMode="numeric" value={nt.cents} onChange={e => setNt({ ...nt, cents: e.target.value })} style={{ flex: '0 1 70px', minWidth: 0 }} aria-label="Estimate in cents" />
            <button className="btn" onClick={addTask} disabled={!nt.title.trim() || !nt.files.trim()}>Add task</button>{ntErr && <span role="alert" style={{ color: 'var(--warn)', fontSize: 13, flexBasis: '100%' }}>{ntErr}</span>}</div>}
        </section>
        <section className="panel" aria-label="Limits"><div className="ph"><strong>3 · Limits while you are away</strong>{ownerCap && <span className="cap" style={{ marginLeft: 'auto' }}>your limit {ownerCap.capCents}¢, {ownerCap.spentCents}¢ used</span>}</div>
          <div style={{ padding: 18, display: 'flex', flexWrap: 'wrap', gap: 16 }}>
            {([['cap', 'Credit cap', credits, setCredits, ''], ['br', 'Allowed branches', branches, setBranches, 'mono'], ['wk', 'Report back', report, setReport, '']] as const).map(([id, l, v, set, c]) => (
              <div key={id} style={{ flex: '1 1 220px', minWidth: 0 }}><label htmlFor={id} className="cap" style={{ display: 'block', marginBottom: 8 }}>{l}</label><input id={id} className={'in ' + c} value={v} onChange={e => set(e.target.value)} /></div>))}
            <div style={{ flex: '1 1 220px', minWidth: 0 }}><label htmlFor="wkr" className="cap" style={{ display: 'block', marginBottom: 8 }}>Who does the work</label>
              <select id="wkr" className="in" value={worker} onChange={e => setWorker(e.target.value as 'gemini' | 'agent')}><option value="gemini">Hardy’s built-in agent</option><option value="agent">My own agent (on my machine)</option></select></div>
          </div></section>
      </div>
      <aside className="stack col" style={{ flex: '2 1 340px', minWidth: 300 }} aria-label="Summary">
        <div className="hero brief" style={{ padding: 20 }}><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><strong>Hardy’s brief</strong><span className="pill">{state === 'sent' ? 'sent' : 'draft'}</span></div>
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div><div className="cap">Done</div>Webhook signature check merged. 9 of 14 tests written.</div>
            <div><div className="cap">Next</div>Retry and idempotency tests, then a PR for Tom.</div>
            <div><div className="cap">Risk</div>Ledger migration is 62% done and blocks the refund API.</div></div></div>
        <WillNot />
        {msg && <div role={msg.bad ? 'alert' : 'status'} className="panel scroll msgbox" style={{ padding: 16, borderColor: msg.bad ? 'var(--warn)' : 'var(--line)' }}>
          <strong style={{ color: msg.bad ? 'var(--warn)' : 'var(--atext)' }}>{msg.bad ? 'Hardy refused this handover' : 'Done'}</strong>
          <div style={{ marginTop: 6 }}>{msg.text}</div>
          {msg.conflicts && <ul className="mono cap" style={{ margin: '8px 0 0', paddingLeft: 18 }}>{msg.conflicts.map((c, i) => <li key={i}>{c.task} ↔ {c.with}</li>)}</ul>}</div>}
        <div className="actions" style={{ display: 'flex', gap: 10 }}>
          <button className="btn p" style={{ flex: 1, minHeight: 48 }} disabled={chosen.length === 0 || state === 'sent' || state === 'sending' || Number.isNaN(capCents)} onClick={submit}>{state === 'sent' ? 'Handed over' : state === 'sending' ? 'Checking…' : 'Hand over'}</button>
          <button className="btn" style={{ minHeight: 48 }} disabled={state === 'sending' || state === 'sent'} onClick={saveDraft}>{state === 'saved' ? 'Draft saved' : 'Save draft'}</button></div>
        <Example>{offline ? 'Backend offline: example data, nothing is saved.' : session?.demo ? 'Demo data. Nothing here touches a real team.' : 'Your team sees this before it starts.'}</Example>
      </aside>
    </div>
  </>)
}
