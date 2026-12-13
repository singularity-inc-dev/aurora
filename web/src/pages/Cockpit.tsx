import { useState } from 'react'
import { api } from '../api'
import ConflictCard from '../components/ConflictCard'
import NeedsYou from '../components/NeedsYou'
import { Example } from '../components/ui'
import { RepoLink, useRepo } from '../components/RepoLink'

type M = { from: 'h' | 'u'; text: string; offline?: boolean; label?: string }
const OFFLINE_REPLY = 'I can’t reach my model right now. Nothing was changed, and nothing merges without you or Asha.'

export default function Cockpit() {
  const repo = useRepo()
  const [extra, setExtra] = useState<M[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const message = text.trim()
    if (!message || busy) return
    const history = extra.filter(m => !m.offline).map(({ from, text }) => ({ from, text }))
    setExtra(m => [...m, { from: 'u', text: message }]); setText(''); setBusy(true)
    const r = await api<{ reply: string; label?: string | null }>('/chat', { method: 'POST', body: { message, history } })
    setBusy(false)
    if (r.ok) setExtra(m => [...m, { from: 'h', text: r.data.reply, label: r.data.label ?? undefined }])
    else setExtra(m => [...m, { from: 'h', text: r.down ? OFFLINE_REPLY : r.message, offline: r.down }])
  }
  const user = (t: string, k?: number) => <div key={k} style={{ alignSelf: 'flex-end', maxWidth: '78%', background: 'var(--chip)', padding: '11px 15px', borderRadius: '14px 14px 2px 14px' }}>{t}</div>
  const hardy = (t: string, k?: number, offline?: boolean, label?: string) => <div key={k} style={{ maxWidth: '90%', display: 'flex', flexDirection: 'column', gap: 12 }}><div className="cap">Hardy{offline ? ' · offline' : ''}{label ? ` · ${label}` : ''}</div><div style={{ whiteSpace: 'pre-wrap' }}>{t}</div></div>
  return (
    <div className="cols cock" style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'stretch' }}>
      <section aria-label="Hardy" className="panel grow cockchat" style={{ flex: '3 1 560px', minWidth: 0 }}>
        <div className="ph"><strong style={{ fontSize: 16 }}>Hardy</strong><span className="pill">lives in the repo</span><RepoLink info={repo} /><span className="cap" style={{ marginLeft: 'auto' }}>3 agents running</span></div>
        <div className="scroll chat" aria-live="polite">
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
          {extra.map((m, i) => m.from === 'u' ? user(m.text, i) : hardy(m.text, i, m.offline, m.label))}
          {busy && <div className="cap" role="status">Hardy is thinking…</div>}
        </div>
        <form onSubmit={send} style={{ padding: '10px 14px', borderTop: '1px solid var(--line)', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <label htmlFor="msg" style={{ position: 'absolute', left: -9999 }}>Tell Hardy what you need</label>
          <input id="msg" className="in" placeholder="Tell Hardy what you need" maxLength={2000} value={text} onChange={e => setText(e.target.value)} style={{ flex: '1 1 260px', minWidth: 0 }} />
          <span className="pill">auto model</span><button className="btn p" type="submit" disabled={busy}>Send</button>
        </form>
      </section>
      <aside aria-label="Decisions" className="col" style={{ flex: '1 1 320px', minWidth: 280, display: 'flex', flexDirection: 'column', gap: 20 }}>
        <NeedsYou />
        <ConflictCard />
      </aside>
      <aside aria-label="Context" className="col" style={{ flex: '1 1 280px', minWidth: 260, display: 'flex', flexDirection: 'column', gap: 20 }}>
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
