import { useState } from 'react'
import { api } from '../api'
import ConflictCard from '../components/ConflictCard'
import NeedsYou from '../components/NeedsYou'
import { STEP_TITLES, useOnboarding } from '../onboarding'

type M = { from: 'h' | 'u'; text: string; down?: boolean; label?: string }
const DOWN_REPLY = 'I can’t reach my model right now. Nothing was changed, and nothing merges without you.'

export default function Cockpit() {
  const [msgs, setMsgs] = useState<M[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const { state } = useOnboarding()
  const next = state && !state.complete && state.current ? state.steps[state.current - 1] : null
  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const message = text.trim()
    if (!message || busy) return
    const history = msgs.filter(m => !m.down).map(({ from, text }) => ({ from, text }))
    setMsgs(m => [...m, { from: 'u', text: message }]); setText(''); setBusy(true)
    const r = await api<{ reply: string; label?: string | null }>('/chat', { method: 'POST', body: { message, history } })
    setBusy(false)
    if (r.ok) setMsgs(m => [...m, { from: 'h', text: r.data.reply, label: r.data.label ?? undefined }])
    else setMsgs(m => [...m, { from: 'h', text: r.down ? DOWN_REPLY : r.message, down: r.down }])
  }
  const user = (t: string, k?: number) => <div key={k} style={{ alignSelf: 'flex-end', maxWidth: '78%', background: 'var(--chip)', padding: '11px 15px', borderRadius: '14px 14px 2px 14px' }}>{t}</div>
  const hardy = (t: string, k?: number, down?: boolean, label?: string) => <div key={k} style={{ maxWidth: '90%', display: 'flex', flexDirection: 'column', gap: 12 }}><div className="cap">Hardy{down ? ' · offline' : ''}{label ? ` · ${label}` : ''}</div><div style={{ whiteSpace: 'pre-wrap' }}>{t}</div></div>
  return (
    <div className="cols cock">
      <section aria-label="Hardy" className="panel grow cockchat">
        <div className="ph"><strong style={{ fontSize: 16 }}>Hardy</strong><span className="cap" style={{ marginLeft: 'auto' }}>answers from your team’s real tasks and ledger</span></div>
        <div className="scroll chat" aria-live="polite">
          {msgs.length === 0 && (
            <div style={{ maxWidth: '90%', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="cap">Hardy</div>
              <div>Ask me what is blocked, what needs your decision, or what happened. I only say what your tasks and ledger show.</div>
              <div className="cap">I cannot merge, approve, decline or hand over from here. Those are buttons you press yourself.</div>
            </div>)}
          {msgs.map((m, i) => m.from === 'u' ? user(m.text, i) : hardy(m.text, i, m.down, m.label))}
          {busy && <div className="cap" role="status">Hardy is thinking…</div>}
        </div>
        <form onSubmit={send} style={{ padding: '10px 14px', borderTop: '1px solid var(--line)', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <label htmlFor="msg" style={{ position: 'absolute', left: -9999 }}>Ask Hardy</label>
          <input id="msg" className="in" placeholder="Ask Hardy what is blocked or what needs you" maxLength={2000} value={text} onChange={e => setText(e.target.value)} style={{ flex: '1 1 260px', minWidth: 0 }} />
          <button className="btn" type="submit" disabled={busy || !text.trim()}>Send</button>
        </form>
      </section>
      <aside aria-label="Decisions" className="col">
        <NeedsYou />
        <ConflictCard />
      </aside>
      <aside aria-label="Context" className="col">
        {next && (
          <div className="hero" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong>Finish setting up</strong>
            <span className="cap">Step {state!.current} of {state!.total}: {STEP_TITLES[next.id]}</span>
            <a className="btn p" style={{ alignSelf: 'flex-start' }} href="#/start">Continue setup</a>
          </div>)}
        <div className="panel" style={{ padding: 18 }}><strong>Project rules</strong>
          <ul style={{ margin: '10px 0 0', paddingLeft: 18, color: 'var(--mute)', display: 'flex', flexDirection: 'column', gap: 6 }}><li>Main needs a human approval.</li><li>Never touch live keys.</li><li>Spend stays under the credit cap.</li></ul></div>
      </aside>
    </div>
  )
}
