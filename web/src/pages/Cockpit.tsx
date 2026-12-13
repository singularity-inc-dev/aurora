import { useState } from 'react'
import { Example } from '../components/ui'

type M = { from: 'h' | 'u'; text: string }

export default function Cockpit() {
  const [extra, setExtra] = useState<M[]>([])
  const [text, setText] = useState('')
  const send = (e: React.FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    // Placeholder reply. Wire to the real Hardy endpoint later.
    setExtra(m => [...m, { from: 'u', text }, { from: 'h', text: 'Noted. I will write that to the ledger before I act on it. Nothing merges without you or Asha.' }])
    setText('')
  }
  const user = (t: string, k?: number) => <div key={k} style={{ alignSelf: 'flex-end', maxWidth: '78%', background: 'var(--chip)', padding: '11px 15px', borderRadius: '14px 14px 2px 14px' }}>{t}</div>
  const hardy = (t: string, k?: number) => <div key={k} style={{ maxWidth: '90%', display: 'flex', flexDirection: 'column', gap: 12 }}><div className="cap">Hardy</div><div>{t}</div></div>
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'stretch' }}>
      <section className="panel" aria-label="Hardy" style={{ flex: '3 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: 640 }}>
        <div className="ph"><strong style={{ fontSize: 16 }}>Hardy</strong><span className="pill">lives in the repo</span><span className="cap" style={{ marginLeft: 'auto' }}>3 agents running</span></div>
        <div style={{ flex: 1, padding: 24, display: 'flex', flexDirection: 'column', gap: 22 }} aria-live="polite">
          {user('Add partial refunds to payments, with tests. Open a PR when ready.')}
          <div style={{ maxWidth: '90%', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="cap">Hardy</div>
            <div>Asha’s agent is changing the payments schema. I will let her migration land first, then start yours. You do not need to pick agents.</div>
            <div className="mono" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 16px', border: '1px solid var(--line)', borderRadius: 10, background: 'var(--bg)' }}>
              <div><span style={{ color: 'var(--atext)' }}>✓</span> read plan and ledger</div>
              <div><span style={{ color: 'var(--warn)' }}>!</span> overlap on payments/schema.sql, sequenced</div>
              <div><span style={{ color: 'var(--atext)' }}>●</span> claude-code started on feat/refund-api</div>
            </div>
            <div>I will message you when the PR is open. Nothing merges without you or Asha.</div>
          </div>
          {extra.map((m, i) => m.from === 'u' ? user(m.text, i) : hardy(m.text, i))}
        </div>
        <form onSubmit={send} style={{ padding: '14px 18px', borderTop: '1px solid var(--line)', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <label htmlFor="msg" style={{ position: 'absolute', left: -9999 }}>Tell Hardy what you need</label>
          <input id="msg" className="in" placeholder="Tell Hardy what you need" value={text} onChange={e => setText(e.target.value)} style={{ flex: '1 1 260px', minWidth: 0 }} />
          <span className="pill">auto model</span><button className="btn p" type="submit">Send</button>
        </form>
      </section>
      <aside aria-label="Context" style={{ flex: '1 1 320px', minWidth: 280, display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="panel"><div className="ph"><strong>Running now</strong><span className="cap" style={{ marginLeft: 'auto' }}>3</span></div>
          {[['AK', 'Ledger migration', 'Cursor · 62%'], ['TS', 'Refund API', 'Claude Code · 18%'], ['TS', 'Refund tests', 'Codex · waiting']].map(([a, n, s], i) => (
            <div key={n} className="row" style={i === 0 ? { borderTop: 0 } : undefined}><span className="av">{a}</span><div style={{ flex: 1, minWidth: 0 }}>{n}<div className="mono cap">{s}</div></div></div>))}
        </div>
        <div className="hero" style={{ padding: 18 }}><strong>Sequenced, not blocked</strong><p style={{ margin: '8px 0 0', color: 'var(--mute)' }}>Two agents wanted payments/schema.sql. Hardy ordered them so no conflict reaches a pull request.</p></div>
        <div className="panel" style={{ padding: 18 }}><strong>Project rules</strong>
          <ul style={{ margin: '10px 0 0', paddingLeft: 18, color: 'var(--mute)', display: 'flex', flexDirection: 'column', gap: 6 }}><li>Main needs a human approval.</li><li>Never touch live keys.</li><li>Refunds are partial only.</li></ul></div>
        <Example />
      </aside>
    </div>
  )
}
