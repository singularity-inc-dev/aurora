import { useState } from 'react'
import { Bar, Example, Title } from '../components/ui'
import { useRepo } from '../components/RepoLink'
import { parseRepoUrl } from '../../api/_lib/repo'
const agents = [
  { n: 'Refund API', w: 'Claude Code · Tom', p: 18 },
  { n: 'Ledger migration', w: 'Cursor · Asha', p: 62 },
  { n: 'Invoice PDF', w: 'Codex · Rui', p: 40 },
]
export default function Agents() {
  const [sel, setSel] = useState(0)
  const [paused, setPaused] = useState<Record<string, boolean>>({})
  const repo = useRepo(), repoUrl = repo?.repoUrl ? parseRepoUrl(repo.repoUrl) : null
  const [ap, setAp] = useState<'open' | 'approved' | 'denied'>('open')
  const a = agents[sel]
  return (<>
    <Title pills={['3 running', ap === 'open' ? '1 needs you' : 'all clear']}>Agents</Title>
    <section className="hero" aria-label="Approval" style={{ padding: '16px 20px', display: 'flex', flexWrap: 'wrap', gap: '12px 16px', alignItems: 'center' }}>
      <strong>{ap === 'open' ? 'Approval needed' : ap === 'approved' ? 'Approved' : 'Denied'}</strong>
      <span style={{ flex: '1 1 320px', color: 'var(--mute)' }}>Asha’s agent wants to run the ledger migration on staging. Cost: 2 credits. Rollback is ready.</span>
      {ap === 'open' ? <><button className="btn p" onClick={() => setAp('approved')}>Approve</button><button className="btn" onClick={() => setAp('denied')}>Deny</button></> : <button className="btn" onClick={() => setAp('open')}>Undo</button>}
    </section>
    <div className="cols c23">
      <section className="panel" aria-label="Running agents" style={{ flex: '2 1 420px', minWidth: 0 }}>
        <div className="ph"><strong>Running</strong><span className="cap" style={{ marginLeft: 'auto' }}>3 agents</span></div>
        {agents.map((x, i) => (
          <button key={x.n} className="row" onClick={() => setSel(i)} aria-pressed={i === sel}
            style={{ width: '100%', textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer', border: 0, borderTop: i ? '1px solid var(--line)' : 0, background: i === sel ? 'var(--chip)' : 'transparent' }}>
            <div style={{ flex: 1, minWidth: 0 }}><strong style={{ fontWeight: 600 }}>{x.n}</strong><div className="mono cap">{x.w}</div><Bar pct={x.p} /></div><span className="mono cap">{paused[x.n] ? 'paused' : x.p + '%'}</span>
          </button>))}
      </section>
      <section className="panel" aria-label="Selected agent" style={{ flex: '3 1 520px', minWidth: 0 }}>
        <div className="ph"><strong>{a.n}</strong><span className="pill">{a.w.split(' · ')[0]}</span><span className="pill">started by Hardy</span>{paused[a.n] && <span className="pill" style={{ color: 'var(--warn)' }}>paused</span>}<span className="mono cap" style={{ marginLeft: 'auto' }}>00:07:42 · 3 credits</span></div>
        <div style={{ padding: 20, display: 'flex', flexWrap: 'wrap', gap: 24 }}>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}><div className="cap" style={{ marginBottom: 10 }}>Plan</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div><span style={{ color: 'var(--atext)' }}>✓</span> Read ledger schema</div><div><span style={{ color: 'var(--atext)' }}>✓</span> Add refund model</div>
              <div><span style={{ color: 'var(--atext)' }}>●</span> Write POST /refunds</div><div style={{ color: 'var(--mute)' }}>○ Check partial amounts</div><div style={{ color: 'var(--mute)' }}>○ Open pull request</div></div></div>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}><div className="cap" style={{ marginBottom: 10 }}>Changes so far</div>
            <div className="mono" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>src/refunds/model.py <span style={{ color: 'var(--atext)' }}>+42</span></div><div>src/refunds/api.py <span style={{ color: 'var(--atext)' }}>+31</span> <span className="cap">−2</span></div><div className="cap">tests/ waiting on this task</div></div></div>
        </div>
        <div style={{ padding: '14px 20px', borderTop: '1px solid var(--line)', display: 'flex', flexWrap: 'wrap', gap: 10 }}><button className="btn" aria-pressed={!!paused[a.n]} onClick={() => setPaused(p => ({ ...p, [a.n]: !p[a.n] }))}>{paused[a.n] ? 'Resume' : 'Pause'}</button>
          <a className="btn" href="#/cockpit" title="Tell Hardy what to change, in the cockpit">Redirect</a>
          {repoUrl ? <a className="btn" href={repoUrl} target="_blank" rel="noopener noreferrer">Open repo ↗</a> : <button className="btn" disabled title="No repo is linked to this project yet">Open repo</button>}</div>
      </section>
    </div>
    <Example />
  </>)
}
