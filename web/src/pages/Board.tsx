import { useState } from 'react'
import { Bar, Example } from '../components/ui'
const cols: { name: string; items: { t: string; s: string; p?: number }[] }[] = [
  { name: 'Queued', items: [{ t: 'Refund tests', s: 'Tom · Codex · waits on API' }, { t: 'Webhook retries', s: 'Rui · Claude Code' }] },
  { name: 'Working', items: [{ t: 'Ledger migration', s: 'Asha · Cursor · 62%', p: 62 }, { t: 'Refund API', s: 'Tom · Claude Code · 18%', p: 18 }, { t: 'Invoice PDF', s: 'Rui · Codex · 40%', p: 40 }] },
  { name: 'In review', items: [{ t: 'Rate limit on /charge', s: 'PR #214 · needs Tom' }, { t: 'Currency rounding fix', s: 'PR #211 · needs Asha' }] },
]
const PEOPLE = ['Everyone', 'Asha', 'Tom', 'Rui']
export default function Board() {
  const [who, setWho] = useState('Everyone')
  const shown = cols.map(c => ({ ...c, items: c.items.filter(i => who === 'Everyone' || i.s.includes(who)) }))
  const total = shown.reduce((n, c) => n + c.items.length, 0)
  return (<>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 16px', alignItems: 'center' }}>
      <h1 className="h1">Board</h1><span className="pill">{total} {total === 1 ? 'task' : 'tasks'}{who !== 'Everyone' ? ` · ${who}` : ''}</span><span className="cap">Hardy moved Refund tests behind Refund API.</span>
      <span style={{ marginLeft: 'auto', display: 'flex', gap: 10 }}><select className="theme" aria-label="Show tasks for" value={who} onChange={e => setWho(e.target.value)}>{PEOPLE.map(n => <option key={n} value={n}>{n === 'Everyone' ? 'Everyone' : n + '’s tasks'}</option>)}</select><a className="btn p" href="#/cockpit">Ask Hardy</a></span>
    </div>
    <div className="cols c3">{shown.map(c => (
      <section key={c.name} className="panel" aria-label={c.name} style={{ flex: '1 1 300px', minWidth: 0 }}>
        <div className="ph"><strong>{c.name}</strong><span className="cap" style={{ marginLeft: 'auto' }}>{c.items.length}</span></div>
        {c.items.length === 0 && <div className="cap" style={{ padding: 18 }}>Nothing here for {who}.</div>}
        {c.items.map((i, k) => <div key={i.t} className="row" style={k === 0 ? { borderTop: 0 } : undefined}><div style={{ flex: 1, minWidth: 0 }}><strong style={{ fontWeight: 600 }}>{i.t}</strong><div className="mono cap">{i.s}</div>{i.p != null && <Bar pct={i.p} />}</div></div>)}
      </section>))}</div>
    <div className="hero" style={{ padding: '18px 22px', display: 'flex', flexWrap: 'wrap', gap: '8px 16px', alignItems: 'center' }}><strong>Handed over</strong><span style={{ color: 'var(--mute)' }}>Webhook tests, from Asha to Tom’s agent until Monday 09:00.</span></div>
    <Example />
  </>)
}
