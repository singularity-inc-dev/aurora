import { useMemo, useState } from 'react'
import { Example } from '../components/ui'
type Ev = { time: string; who: string; what: string; by: string; model: string; proof: string; kind: 'Agents' | 'Manual' | 'Handovers' | 'Needs approval' }
const events: Ev[] = [
  { time: '17:42', who: 'Hardy', what: 'Started the refund API agent', by: 'Tom', model: 'claude', proof: 'a91f…c3', kind: 'Agents' },
  { time: '17:40', who: 'Hardy', what: 'Sequenced two overlapping tasks', by: 'Team rule', model: 'none', proof: '7be2…09', kind: 'Agents' },
  { time: '16:58', who: "Asha's agent", what: 'Committed the ledger migration', by: 'Asha', model: 'cursor', proof: '3c0d…f1', kind: 'Needs approval' },
  { time: '16:31', who: 'Tom', what: 'Fixed currency rounding by hand', by: 'Tom', model: 'none', proof: 'e417…52', kind: 'Manual' },
  { time: '14:03', who: 'Hardy', what: 'Blocked a merge to main', by: 'Team rule', model: 'none', proof: 'b602…1e', kind: 'Agents' },
  { time: '13:20', who: 'Asha', what: "Handed webhook tests to Tom's agent", by: 'Asha', model: 'none', proof: '0d9c…a4', kind: 'Handovers' },
]
const filters = ['All', 'Agents', 'Manual', 'Handovers', 'Needs approval'] as const
export default function Ledger() {
  const [f, setF] = useState<(typeof filters)[number]>('All')
  const [q, setQ] = useState('')
  const rows = useMemo(() => events.filter(e => (f === 'All' || e.kind === f) && (e.who + e.what + e.by + e.model).toLowerCase().includes(q.toLowerCase())), [f, q])
  const stat = (label: string, v: string, hero?: boolean, green?: boolean) => (
    <div className={hero ? 'hero' : 'panel'} style={{ flex: '1 1 240px', padding: '18px 20px' }}><div className="cap">{label}</div><div className="big" style={{ fontSize: 30, color: green ? 'var(--atext)' : undefined }}>{v}</div></div>)
  return (<>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 16px', alignItems: 'center' }}><h1 className="h1">Ledger</h1><span className="cap">Who did it, who allowed it, which model.</span></div>
    <section aria-label="Totals" style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>{stat('Events', '214')}{stat('Chain', 'Verified', true, true)}{stat('Blocked by rules', '2')}</section>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      {filters.map(x => <button key={x} className={'chip' + (x === f ? ' s' : '')} aria-pressed={x === f} onClick={() => setF(x)}>{x}</button>)}
      <label htmlFor="s" style={{ position: 'absolute', left: -9999 }}>Search the ledger</label>
      <input id="s" className="in round" placeholder="Search the ledger" value={q} onChange={e => setQ(e.target.value)} style={{ marginLeft: 'auto', width: 260, maxWidth: '100%' }} />
    </div>
    <section className="panel" aria-label="Events" style={{ overflowX: 'auto' }}>
      <table className="t" style={{ minWidth: 820 }}>
        <thead><tr>{['Time', 'Who', 'What', 'Allowed by', 'Model', 'Proof'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map(e => <tr key={e.proof}><td className="mono">{e.time}</td><td>{e.who}</td><td>{e.what}</td><td>{e.by}</td><td className="mono">{e.model}</td><td className="mono"><span style={{ color: 'var(--atext)' }}>{e.proof}</span></td></tr>)}
          {rows.length === 0 && <tr><td colSpan={6} className="cap">No events match.</td></tr>}</tbody>
      </table></section>
    <Example>Example data. Each row is chained to the one before, so an edited row breaks the chain.</Example>
  </>)
}
