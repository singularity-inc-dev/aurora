import { useCallback, useEffect, useState } from 'react'
import { plainUntrusted } from '../../api/_lib/core/untrusted'
import { api, cap, type TaskDto } from '../api'
import { useSession } from '../auth'
import { TICK_EVENT } from '../useTick'

const stateColor = (s?: string | null) => (s === 'ready' || !s ? 'var(--atext)' : 'var(--warn)')

export default function NeedsYou() {
  const session = useSession()
  const viewer = session?.owner ?? null
  const [cards, setCards] = useState<TaskDto[] | null>(null)
  const [down, setDown] = useState(false)
  const [note, setNote] = useState<Record<string, { text: string; bad: boolean }>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState<Array<{ id: string; text: string }>>([]) // results stay visible after the card leaves the list

  const load = useCallback(async () => {
    const r = await api<{ handbacks: TaskDto[] }>('/handbacks')
    if (r.ok) { setCards(r.data.handbacks); setDown(false) } else { setCards(c => c ?? []); setDown(r.down) }
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { window.addEventListener(TICK_EVENT, load); return () => window.removeEventListener(TICK_EVENT, load) }, [load])

  const decide = async (t: TaskDto, kind: 'approve' | 'reject') => {
    setBusy(t.id); setNote(n => ({ ...n, [t.id]: { text: '', bad: false } }))
    const body = kind === 'approve' ? { taskId: t.id, headSha: t.headSha } : { taskId: t.id, reason: 'Declined from the cockpit' }
    const r = await api<{ message: string }>('/' + kind, { method: 'POST', body })
    setBusy(null)
    if (r.ok) { setDone(d => [{ id: t.id + Date.now(), text: r.data.message }, ...d].slice(0, 3)); await load() }
    else { setNote(n => ({ ...n, [t.id]: { text: r.message, bad: true } })); }
  }

  return (
    <section className="hero grow needs" aria-label="Needs you" style={{ padding: 0 }}>
      <div className="ph"><strong>Needs you</strong><span className="cap">{cards?.length ?? 0}</span>
        <span className="cap" style={{ marginLeft: 'auto' }}>{viewer ? `Signed in as ${cap(viewer)}` : 'Not signed in'}</span></div>
      {down && <div className="cap" role="alert" style={{ padding: '10px 18px', borderBottom: '1px solid var(--line)', color: 'var(--warn)' }}>The server is not reachable, so this list may be out of date. <button className="chip" style={{ minHeight: 28, padding: '0 10px' }} onClick={load}>Try again</button></div>}
      {done.map(d => <div key={d.id} role="status" style={{ padding: '10px 18px', borderBottom: '1px solid var(--line)', color: 'var(--atext)', fontSize: 14, display: 'flex', gap: 10, alignItems: 'flex-start' }}><span style={{ flex: 1 }}>{d.text}</span><button className="chip" style={{ minHeight: 28, padding: '0 10px' }} aria-label="Hide this message" onClick={() => setDone(x => x.filter(y => y.id !== d.id))}>✕</button></div>)}
      <div className="scroll">
      {cards && cards.length === 0 && !down && <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 6 }}><strong style={{ fontWeight: 600 }}>Nothing is waiting for you.</strong><span className="cap">Next step: write a task and hand it over. When the agent hands the work back, it appears here with Approve and Decline. Nothing merges on its own.</span><a className="btn" style={{ alignSelf: 'flex-start', marginTop: 6 }} href="#/handover">Go to Handover</a></div>}
      {cards && [...cards].sort((a, b) => Number(b.owner === viewer) - Number(a.owner === viewer)).map((t, i, all) => { // your own cards first
        const mine = t.owner === viewer, n = note[t.id]
        // One primary button on the screen: Approve on the first card you can approve. Every other button is plain.
        const first = all.find(x => x.owner === viewer && (!x.readyState || x.readyState === 'ready'))?.id === t.id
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
              <button className={'btn' + (first ? ' p' : '')} disabled={!mine || !ready || busy === t.id} onClick={() => decide(t, 'approve')} title={!mine ? `Only ${cap(t.owner)} can approve this` : !ready ? 'Only a Ready task can be approved' : undefined}>Approve and merge</button>
              <button className="btn" disabled={!mine || busy === t.id} onClick={() => decide(t, 'reject')}>Decline</button>
            </div>
            {!mine && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="cap">{viewer ? `Only ${cap(t.owner)} can decide this.` : 'Sign in as the owner to decide.'}</span>
                          </div>}
            {mine && !ready && <div className="cap">Hardy marked this {t.readyState}. You can decline it; Approve is off.</div>}
            {n?.text && <div role={n.bad ? 'alert' : 'status'} style={{ color: n.bad ? 'var(--warn)' : 'var(--atext)', fontSize: 14 }}>{n.text}</div>}
          </div>)
      })}
      </div>
    </section>
  )
}
