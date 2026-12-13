import { useCallback, useEffect, useState } from 'react'
import { api, cap, type TaskDto } from '../api'

const OFFLINE: TaskDto[] = [
  { id: 'x1', owner: 'asha', title: 'Currency rounding fix', branch: 'fix/currency-rounding', estCents: 150, handedOffTo: null, status: 'handed_back', checks: 'passed', headSha: 'c3e7b10', prRef: 'PR #211', branchChanged: false },
  { id: 'x2', owner: 'tom', title: 'Rate limit on /charge', branch: 'feat/rate-limit', estCents: 220, handedOffTo: null, status: 'handed_back', checks: 'passed', headSha: 'a91f3c2', prRef: 'PR #214', branchChanged: false },
]
const VIEWERS = ['asha', 'tom', 'rui']

export default function NeedsYou() {
  const [cards, setCards] = useState<TaskDto[] | null>(null)
  const [offline, setOffline] = useState(false)
  const [viewer, setViewer] = useState('asha')
  const [note, setNote] = useState<Record<string, { text: string; bad: boolean }>>({})
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    const r = await api<{ handbacks: TaskDto[] }>('/handbacks')
    if (r.ok) { setCards(r.data.handbacks); setOffline(false) } else { setCards(c => c ?? OFFLINE); setOffline(true) }
  }, [])
  useEffect(() => { load() }, [load])

  const decide = async (t: TaskDto, kind: 'approve' | 'reject') => {
    setBusy(t.id); setNote(n => ({ ...n, [t.id]: { text: '', bad: false } }))
    if (offline) { // placeholder mode: nothing is saved
      setCards(c => (c ?? []).filter(x => x.id !== t.id)); setBusy(null); return
    }
    const body = kind === 'approve' ? { taskId: t.id, approver: viewer, headSha: t.headSha } : { taskId: t.id, approver: viewer, reason: 'Declined from the cockpit' }
    const r = await api<{ message: string }>('/' + kind, { method: 'POST', body })
    setBusy(null)
    if (r.ok) { setNote(n => ({ ...n, [t.id]: { text: r.data.message, bad: false } })); await load() }
    else setNote(n => ({ ...n, [t.id]: { text: r.message, bad: true } }))
    if (!r.ok && r.down) setOffline(true)
  }

  return (
    <section className="hero" aria-label="Needs you" style={{ padding: 0 }}>
      <div className="ph"><strong>Needs you</strong><span className="cap">{cards?.length ?? 0}</span>
        <label className="cap" style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>Viewing as
          <select value={viewer} onChange={e => setViewer(e.target.value)} className="in" style={{ minHeight: 30, width: 'auto', padding: '0 8px', borderRadius: 8 }} aria-label="Viewing as">
            {VIEWERS.map(v => <option key={v} value={v}>{cap(v)}</option>)}</select></label></div>
      {offline && <div className="cap" role="status" style={{ padding: '10px 18px', borderBottom: '1px solid var(--line)' }}>Backend offline. Example cards, nothing is saved.</div>}
      {cards && cards.length === 0 && <div className="cap" style={{ padding: 18 }}>Nothing waiting. Nothing merges on its own.</div>}
      {cards?.map((t, i) => {
        const mine = t.owner === viewer, n = note[t.id]
        return (
          <div key={t.id} className="row" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 8, borderTop: i ? '1px solid var(--line)' : 0 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', width: '100%' }}>
              <strong style={{ fontWeight: 600 }}>{t.title}</strong><span className="pill">{t.prRef ?? t.branch}</span>
              <span className="pill" style={{ color: t.checks === 'passed' ? 'var(--atext)' : 'var(--warn)' }}>checks {t.checks ?? 'none'}</span>
              {t.branchChanged && <span className="pill" style={{ color: 'var(--warn)' }}>branch changed</span>}
            </div>
            <div className="mono cap">{t.branch} · {t.headSha} · needs {cap(t.owner)}</div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button className="btn p" disabled={!mine || busy === t.id} onClick={() => decide(t, 'approve')} title={mine ? undefined : `Only ${cap(t.owner)} can approve this`}>Approve and merge</button>
              <button className="btn" disabled={!mine || busy === t.id} onClick={() => decide(t, 'reject')}>Decline</button>
            </div>
            {!mine && <div className="cap">Waiting for {cap(t.owner)}.</div>}
            {n?.text && <div role={n.bad ? 'alert' : 'status'} style={{ color: n.bad ? 'var(--warn)' : 'var(--atext)', fontSize: 14 }}>{n.text}</div>}
          </div>)
      })}
    </section>
  )
}
