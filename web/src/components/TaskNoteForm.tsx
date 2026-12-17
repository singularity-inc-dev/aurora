import { useState } from 'react'
import { api, type TaskDto } from '../api'

/** The task note: what to do, when it is done, and the limits (the files the agent may change and what it may cost). Saved as a real task. */
export default function TaskNoteForm({ onSaved, title = 'New task note' }: { onSaved: (t: TaskDto) => void; title?: string }) {
  const [f, setF] = useState({ what: '', done: '', files: '', cents: '200' })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true)
    const r = await api<{ task: TaskDto }>('/handover', { method: 'PUT', body: { title: f.what, doneWhen: f.done || undefined, claims: f.files, estCents: parseInt(f.cents, 10) } })
    setBusy(false)
    if (r.ok) { setF({ what: '', done: '', files: '', cents: '200' }); onSaved(r.data.task) } else setErr(r.down ? 'The server is not reachable. Try again in a moment.' : r.message)
  }
  const ok = f.what.trim().length > 0 && f.files.trim().length > 0 && Number.isInteger(parseInt(f.cents, 10))
  return (
    <form onSubmit={save} aria-label={title} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div><label htmlFor="tn-what" className="cap" style={{ display: 'block', marginBottom: 6 }}>What should the agent do?</label>
        <input id="tn-what" className="in" maxLength={80} value={f.what} onChange={set('what')} placeholder="e.g. Add an invoice PDF export" /></div>
      <div><label htmlFor="tn-done" className="cap" style={{ display: 'block', marginBottom: 6 }}>Done when (optional)</label>
        <textarea id="tn-done" className="in" maxLength={500} rows={3} value={f.done} onChange={set('done')} placeholder="e.g. The export button downloads a PDF and the tests pass" style={{ padding: 12, minHeight: 80, resize: 'vertical' }} /></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        <div style={{ flex: '2 1 220px', minWidth: 0 }}><label htmlFor="tn-files" className="cap" style={{ display: 'block', marginBottom: 6 }}>Limits: the files it may change</label>
          <input id="tn-files" className="in mono" value={f.files} onChange={set('files')} placeholder="src/invoices, tests/invoices" /><div className="cap" style={{ marginTop: 4 }}>Folders or files, separated by commas. Hardy refuses a handover that overlaps a teammate’s open task.</div></div>
        <div style={{ flex: '1 1 140px', minWidth: 0 }}><label htmlFor="tn-cents" className="cap" style={{ display: 'block', marginBottom: 6 }}>Limits: cost estimate (cents)</label>
          <input id="tn-cents" className="in" inputMode="numeric" value={f.cents} onChange={set('cents')} /><div className="cap" style={{ marginTop: 4 }}>10 to 5000.</div></div>
      </div>
      {err && <div role="alert" style={{ color: 'var(--warn)' }}>{err}</div>}
      <div><button className="btn p" type="submit" disabled={!ok || busy}>{busy ? 'Saving…' : 'Save task note'}</button></div>
    </form>
  )
}
