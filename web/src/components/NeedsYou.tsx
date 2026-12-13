import { useCallback, useEffect, useState } from 'react'
import { plainUntrusted } from '../../api/_lib/core/untrusted'
import { api, cap, type TaskDto } from '../api'
import { useSession } from '../auth'
import { TICK_EVENT } from './TickStatus'

const OFFLINE: TaskDto[] = [
  { id: 'x1', owner: 'asha', title: 'Currency rounding fix', branch: 'fix/currency-rounding', estCents: 150, handedOffTo: null, status: 'handed_back', checks: 'passed', headSha: 'c3e7b10', prRef: 'PR #211', branchChanged: false, readyState: 'ready' },
  { id: 'x2', owner: 'tom', title: 'Rate limit on /charge', branch: 'feat/rate-limit', estCents: 220, handedOffTo: null, status: 'handed_back', checks: 'passed', headSha: 'a91f3c2', prRef: 'PR #214', branchChanged: false, readyState: 'ready' },
]
const stateColor = (s?: string | null) => (s === 'ready' || !s ? 'var(--atext)' : 'var(--warn)')

export default function NeedsYou() {
  const session = useSession()
  const viewer = session?.owner ?? null
  const [cards, setCards] = useState<TaskDto[] | null>(null)
  const [offline, setOffline] = useState(false)
  const [note, setNote] = useState<Record<string, { text: string; bad: boolean }>>({})
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    const r = await api<{ handbacks: TaskDto[] }>('/handbacks')
    if (r.ok) { setCards(r.data.handbacks); setOffline(false) } else { setCards(c => c ?? OFFLINE); setOffline(true) }
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { window.addEventListener(TICK_EVENT, load); return () => window.removeEventListener(TICK_EVENT, load) }, [load])

  const decide = async (t: TaskDto, kind: 'approve' | 'reject') => {
    setBusy(t.id); setNote(n => ({ ...n, [t.id]: { text: '', bad: false } }))
    if (offline) { setCards(c => (c ?? []).filter(x => x.id !== t.id)); setBusy(null); return } // placeholder mode: nothing is saved
    const body = kind === 'approve' ? { taskId: t.id, headSha: t.headSha } : { taskId: t.id, reason: 'Declined from the cockpit' }
    const r = await api<{ message: string }>('/' + kind, { method: 'POST', body })
    setBusy(null)
    if (r.ok) { setNote(n => ({ ...n, [t.id]: { text: r.data.message, bad: false } })); await load() }
    else { setNote(n => ({ ...n, [t.id]: { text: r.message, bad: true } })); if (r.down) setOffline(true) }
  }

  return (
    <section className="hero grow needs" aria-label="Needs you" style={{ padding: 0 }}>
      <div className="ph"><strong>Needs you</strong><span className="cap">{cards?.length ?? 0}</span>
        <span className="cap" style={{ marginLeft: 'auto' }}>{viewer ? `Signed in as ${cap(viewer)}` : 'Not signed in'}</span></div>
      {offline && <div className="cap" role="status" style={{ padding: '10px 18px', borderBottom: '1px solid var(--line)' }}>Backend offline. Example cards, nothing is saved.</div>}
      <div className="scroll">
      {cards && cards.length === 0 && <div className="cap" style={{ padding: 18 }}>Nothing waiting. Nothing merges on its own.</div>}
      {cards?.map((t, i) => {
        const mine = t.owner === viewer, n = note[t.id]
        const ready = !t.readyState || t.readyState === 'ready'
        return (
          <div key={t.id} className="row" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 8, borderTop: i ? '1px solid var(--line)' : 0 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', width: '100%' }}>
              <strong style={{ fontWeight: 600 }}>{t.title}</strong>
              <span className="pill" style={{ color: stateColor(t.readyState), textTransform: 'capitalize' }}>{t.readyState ?? 'ready'}</span>
              <span className="pill">{t.prRef ?? t.branch}</span>
              {t.checks === 'not-tested' && <span className="pill" style={{ color: 'var(--warn)' }}>NOT TESTED</span>}
              {t.branchChanged && <span className="pill" style={{ color: 'var(--warn)' }}>branch changed</span>}
            </div>
            <div className="mono cap">{t.branch} · {t.headSha ?? 'no commit'} · needs {cap(t.owner)}</div>
            {t.agentNote && (
              <blockquote style={{ margin: 0, padding: '8px 12px', borderLeft: '3px solid var(--line)', color: 'var(--mute)', fontSize: 14, width: '100%' }}>
                <div className="cap" style={{ fontWeight: 600 }}>{t.agentNote.label}</div>{plainUntrusted(t.agentNote as never)}
              </blockquote>)}
            {t.evidence && t.evidence.length > 0 && (
              <details style={{ width: '100%' }}><summary className="cap" style={{ cursor: 'pointer' }}>Evidence ({t.evidence.length})</summary>
                <ul className="mono" style={{ margin: '6px 0 0', paddingLeft: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                  {t.evidence.map((e, k) => <li key={k}><span style={{ color: e.ok === null ? 'var(--mute)' : e.ok ? 'var(--atext)' : 'var(--warn)' }}>{e.ok === null ? '–' : e.ok ? '✓' : '✗'}</span> {e.check}: {e.detail}</li>)}
                </ul></details>)}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button className="btn p" disabled={!mine || !ready || busy === t.id} onClick={() => decide(t, 'approve')} title={!mine ? `Only ${cap(t.owner)} can approve this` : !ready ? 'Only a Ready task can be approved' : undefined}>Approve and merge</button>
              <button className="btn" disabled={!mine || busy === t.id} onClick={() => decide(t, 'reject')}>Decline</button>
            </div>
            {!mine && <div className="cap">{viewer ? `Waiting for ${cap(t.owner)}.` : 'Sign in as the owner to decide.'}</div>}
            {mine && !ready && <div className="cap">Hardy marked this {t.readyState}. You can decline it; Approve is off.</div>}
            {n?.text && <div role={n.bad ? 'alert' : 'status'} style={{ color: n.bad ? 'var(--warn)' : 'var(--atext)', fontSize: 14 }}>{n.text}</div>}
          </div>)
      })}
      </div>
    </section>
  )
}
