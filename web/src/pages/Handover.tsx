import { Dropdown } from '../components/Dropdown'
import { useCallback, useEffect, useState } from 'react'
import { api, type Conflict, type TaskDto } from '../api'
import { useSession } from '../auth'
import TaskNoteForm from '../components/TaskNoteForm'
import { WillNot } from '../components/ui'
import { CHANGED_EVENT } from '../onboarding'

type Draft = { sel: Record<string, boolean>; credits: string; branches: string; worker: 'gemini' | 'agent' }
const draftKey = (s: { projectId: string; owner: string } | null) => (s ? `aurora-draft:${s.projectId}:${s.owner}` : null)
const LAST_WORKER = 'aurora-last-worker'
/** The choice made on the last handover in this browser; Hardy's built-in agent when there is none. */
export const readLastWorker = (): 'gemini' | 'agent' => { try { return localStorage.getItem(LAST_WORKER) === 'agent' ? 'agent' : 'gemini' } catch { return 'gemini' } }
const writeLastWorker = (w: 'gemini' | 'agent') => { try { localStorage.setItem(LAST_WORKER, w) } catch { /* private mode: not remembered */ } }
const readDraft = (key: string | null): Partial<Draft> => { try { const j = key ? JSON.parse(localStorage.getItem(key) ?? 'null') : null; return j && typeof j === 'object' ? j : {} } catch { return {} } }

/** The Handover screen. `compact` (used inside the guided setup) leaves out the task list editor: you pick from the tasks and press Hand over. */
export default function Handover({ compact, onHandedOver }: { compact?: boolean; onHandedOver?: () => void } = {}) {
  const session = useSession()
  const key = draftKey(session)
  const [d0] = useState(() => readDraft(key)) // a draft saved earlier on this device
  const [tasks, setTasks] = useState<TaskDto[] | null>(null)
  const [down, setDown] = useState(false)
  const [centsPerCredit, setCpc] = useState(17)
  const [ownerCap, setOwnerCap] = useState<{ capCents: number; spentCents: number } | null>(null)
  const [sel, setSel] = useState<Record<string, boolean>>(d0.sel && typeof d0.sel === 'object' ? d0.sel : {})
  const [credits, setCredits] = useState(typeof d0.credits === 'string' ? d0.credits : '40 credits')
  const [branches, setBranches] = useState(typeof d0.branches === 'string' ? d0.branches : 'feat/*')
  const [worker, setWorkerState] = useState<'gemini' | 'agent'>(d0.worker === 'agent' || d0.worker === 'gemini' ? d0.worker : readLastWorker())
  const setWorker = (w: 'gemini' | 'agent') => { setWorkerState(w); writeLastWorker(w) }
  const [state, setState] = useState<'draft' | 'saved' | 'sending' | 'sent'>('draft')
  const [msg, setMsg] = useState<{ text: string; bad: boolean; conflicts?: Conflict[] } | null>(null)

  const load = useCallback(() => api<{ tasks: TaskDto[]; cap: { capCents: number; spentCents: number } | null; centsPerCredit: number }>('/handover').then(r => {
    if (r.ok) { setTasks(r.data.tasks); setOwnerCap(r.data.cap); setCpc(r.data.centsPerCredit); setDown(false); setSel(s => (Object.keys(s).length ? s : Object.fromEntries(r.data.tasks.slice(0, 2).map(t => [t.id, true])))) }
    else { setTasks(t => t ?? []); setDown(r.down) }
  }), [])
  useEffect(() => { load() }, [session?.token]) // eslint-disable-line react-hooks/exhaustive-deps

  const list = tasks ?? []
  const chosen = list.filter(t => sel[t.id])
  const est = chosen.reduce((s, t) => s + t.estCents, 0)
  const creditNum = parseFloat(credits.replace(',', '.'))
  const capCents = Number.isFinite(creditNum) && creditNum >= 0 ? Math.round(creditNum * centsPerCredit) : NaN
  const who = worker

  const saveDraft = () => {
    if (!key) { setMsg({ text: 'Sign in first, then you can save a draft.', bad: true }); return }
    try { localStorage.setItem(key, JSON.stringify({ sel, credits, branches, worker: who } satisfies Draft)); setState('saved'); setMsg({ text: 'Draft saved on this device only. It comes back when you open this page here again. Nothing was handed over.', bad: false }) }
    catch { setMsg({ text: 'This browser would not let me save the draft.', bad: true }) }
  }
  const submit = async () => {
    setMsg(null); setState('sending')
    const r = await api<{ message: string }>('/handover', { method: 'POST', body: { taskIds: chosen.map(t => t.id), away: 'Handover', capCents, allowedBranches: branches, worker: who } })
    if (r.ok) { setState('sent'); setMsg({ text: r.data.message, bad: false }); window.dispatchEvent(new Event(CHANGED_EVENT)); onHandedOver?.() }
    else { setState('draft'); setMsg({ text: r.down ? 'The server is not reachable. Nothing was handed over. Try again in a moment.' : r.message, bad: true, conflicts: r.conflicts }) }
  }

  return (<>
    {!compact && <div><h1 className="h1">Hand over {session ? session.name + '’s' : 'your'} work</h1><p style={{ margin: '6px 0 0', color: 'var(--mute)' }}>Pick the tasks, set the limits, press Hand over. Agents work for up to 8 hours, or until the credit cap is reached. You decide on the result.</p></div>}
    {down && <div role="alert" className="panel" style={{ padding: 14, borderColor: 'var(--warn)', color: 'var(--warn)' }}>The server is not reachable, so the task list may be missing. <button className="chip" onClick={load}>Try again</button></div>}
    <div className="cols">
      <div className="stack col" style={{ flex: '3 1 560px' }}>
        <section className="panel grow" aria-label="Tasks"><div className="ph"><strong>1 · Tasks to hand over</strong><span className="cap" style={{ marginLeft: 'auto' }}>{chosen.length} of {list.length} selected · est. {est}¢</span></div>
          <div className="scroll">
            {tasks !== null && list.length === 0 && !down && (
              <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 6 }}><strong style={{ fontWeight: 600 }}>No tasks yet.</strong><span className="cap">Next step: write a task note below. It is saved as a task you can hand over.</span></div>)}
            {list.map((t, i) => (
              <label key={t.id} className="row" style={i === 0 ? { borderTop: 0 } : undefined}>
                <input type="checkbox" checked={!!sel[t.id]} onChange={() => setSel(s => ({ ...s, [t.id]: !s[t.id] }))} style={{ accentColor: '#1FD43B', width: 18, height: 18 }} />
                <span style={{ flex: 1, minWidth: 0 }}>{t.title}<div className="mono cap">{t.branch} · {t.estCents}¢</div>{t.doneWhen && <div className="cap">Done when: {t.doneWhen}</div>}</span></label>))}
          </div>
          {!compact && <div style={{ borderTop: '1px solid var(--line)' }}><div className="ph" style={{ borderBottom: 0 }}><strong>New task note</strong></div><TaskNoteForm onSaved={async t => { setSel(s => ({ ...s, [t.id]: true })); await load(); window.dispatchEvent(new Event(CHANGED_EVENT)) }} /></div>}
        </section>
        <section className="panel" aria-label="Limits"><div className="ph"><strong>2 · Limits while you are away</strong>{ownerCap && <span className="cap" style={{ marginLeft: 'auto' }}>your limit {ownerCap.capCents}¢, {ownerCap.spentCents}¢ used</span>}</div>
          <div style={{ padding: 18, display: 'flex', flexWrap: 'wrap', gap: 16 }}>
            {([['cap', 'Credit cap', credits, setCredits, ''], ['br', 'Allowed branches', branches, setBranches, 'mono']] as const).map(([id, l, v, set, c]) => (
              <div key={id} style={{ flex: '1 1 220px', minWidth: 0 }}><label htmlFor={id} className="cap" style={{ display: 'block', marginBottom: 8 }}>{l}</label><input id={id} className={'in ' + c} value={v} onChange={e => set(e.target.value)} /></div>))}
            <div style={{ flex: '1 1 220px', minWidth: 0 }}><label htmlFor="wkr" className="cap" style={{ display: 'block', marginBottom: 8 }}>Who does this task?</label>
              <Dropdown id="wkr" label="Who does this task?" value={who} onChange={v => setWorker(v as 'gemini' | 'agent')} options={[{ value: 'gemini', label: 'Hardy’s built-in agent' }, { value: 'agent', label: 'Your own agent (on your machine)' }]} /></div>
          </div></section>
      </div>
      <aside className="stack col" style={{ flex: '2 1 340px', minWidth: 300 }} aria-label="Summary">
        <div className="hero brief" style={{ padding: 20 }}><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><strong>Before you hand over</strong><span className="pill">{state === 'sent' ? 'sent' : 'draft'}</span></div>
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div><div className="cap">Tasks</div>{chosen.length === 0 ? 'None selected' : chosen.map(t => t.title).join(', ')}</div>
            <div><div className="cap">Estimated cost</div>{est}¢ of a {Number.isNaN(capCents) ? '?' : capCents}¢ cap ({Math.ceil(est / centsPerCredit)} credits)</div>
            <div><div className="cap">Worker</div>{who === 'agent' ? 'Your own agent, on your machine' : 'Hardy’s built-in agent'}</div></div></div>
        <WillNot />
        {msg && <div role={msg.bad ? 'alert' : 'status'} className="panel scroll msgbox" style={{ padding: 16, borderColor: msg.bad ? 'var(--warn)' : 'var(--line)' }}>
          <strong style={{ color: msg.bad ? 'var(--warn)' : 'var(--atext)' }}>{msg.bad ? 'Not handed over' : 'Done'}</strong>
          <div style={{ marginTop: 6 }}>{msg.text}</div>
          {msg.conflicts && <ul className="mono cap" style={{ margin: '8px 0 0', paddingLeft: 18 }}>{msg.conflicts.map((c, i) => <li key={i}>{c.task} ↔ {c.with}</li>)}</ul>}</div>}
        <div className="actions" style={{ display: 'flex', gap: 10 }}>
          <button className="btn p" style={{ flex: 1, minHeight: 48 }} disabled={chosen.length === 0 || state === 'sent' || state === 'sending' || Number.isNaN(capCents)} onClick={submit}>{state === 'sent' ? 'Handed over' : state === 'sending' ? 'Checking…' : 'Hand over'}</button>
          <button className="btn" style={{ minHeight: 48 }} disabled={state === 'sending' || state === 'sent'} onClick={saveDraft}>{state === 'saved' ? 'Draft saved' : 'Save draft'}</button></div>
        <span className="cap">Save draft keeps these choices on this device only.</span>
      </aside>
    </div>
  </>)
}
