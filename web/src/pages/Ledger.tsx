import { useEffect, useMemo, useState } from 'react'
import { api, hhmm, type LedgerDto, type LedgerRowDto } from '../api'
import { Example } from '../components/ui'

const mk = (seq: number, time: string, who: string, what: string, allowedBy: string, model: string, kind: LedgerRowDto['kind'], proof: string): LedgerRowDto => ({ seq, ts: time, who, what, allowedBy, model, kind, proof, hash: '', prevHash: '' })
const OFFLINE: LedgerDto = {
  rows: [
    mk(6, '17:42', 'Hardy', 'Started the refund API agent', 'Tom', 'claude', 'agents', 'a91f…c3'),
    mk(5, '17:40', 'Hardy', 'Sequenced two overlapping tasks', 'Team rule', 'none', 'agents', '7be2…09'),
    mk(4, '16:58', "Asha's agent", 'Committed the ledger migration', 'Asha', 'cursor', 'agents', '3c0d…f1'),
    mk(3, '16:31', 'Tom', 'Fixed currency rounding by hand', 'Tom', 'none', 'manual', 'e417…52'),
    mk(2, '14:03', 'Hardy', 'Blocked a merge to main', 'Team rule', 'none', 'blocked', 'b602…1e'),
    mk(1, '13:20', 'Asha', "Handed webhook tests to Tom's agent", 'Asha', 'none', 'handovers', '0d9c…a4'),
  ], total: 214, blocked: 2, chain: { ok: true, brokenAt: null }, storage: 'memory',
}
const filters = ['All', 'Agents', 'Manual', 'Handovers', 'Needs approval'] as const
const kinds: Record<(typeof filters)[number], string[] | null> = { All: null, Agents: ['agents', 'blocked'], Manual: ['manual'], Handovers: ['handovers'], 'Needs approval': ['approval'] }
const clock = (s: string) => (/^\d{2}:\d{2}$/.test(s) ? s : hhmm(s))

export default function Ledger() {
  const [data, setData] = useState<LedgerDto>(OFFLINE)
  const [offline, setOffline] = useState(false)
  const [f, setF] = useState<(typeof filters)[number]>('All')
  const [q, setQ] = useState('')
  useEffect(() => { api<LedgerDto>('/ledger?limit=200').then(r => { if (r.ok) setData(r.data); else setOffline(true) }) }, [])
  const rows = useMemo(() => data.rows.filter(e => (!kinds[f] || kinds[f]!.includes(e.kind)) && (e.who + e.what + e.allowedBy + e.model).toLowerCase().includes(q.toLowerCase())), [data, f, q])
  const chainText = offline ? 'Verified' : data.chain.ok ? 'Verified' : `Broken at #${data.chain.brokenAt}`
  const stat = (label: string, v: string, hero?: boolean, color?: string) => (
    <div className={hero ? 'hero' : 'panel'} style={{ flex: '1 1 240px', padding: '18px 20px' }}><div className="cap">{label}</div><div className="big" style={{ fontSize: 30, color }}>{v}</div></div>)
  return (<>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 16px', alignItems: 'center' }}><h1 className="h1">Ledger</h1><span className="cap">Who did it, who allowed it, which model.</span>{!offline && <span className="pill">live · {data.storage}</span>}</div>
    <section aria-label="Totals" className="statrow" style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
      {stat('Events', String(data.total))}{stat('Chain', chainText, true, data.chain.ok || offline ? 'var(--atext)' : 'var(--warn)')}{stat('Blocked by rules', String(data.blocked))}</section>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      {filters.map(x => <button key={x} className={'chip' + (x === f ? ' s' : '')} aria-pressed={x === f} onClick={() => setF(x)}>{x}</button>)}
      <label htmlFor="s" style={{ position: 'absolute', left: -9999 }}>Search the ledger</label>
      <input id="s" className="in round" placeholder="Search the ledger" value={q} onChange={e => setQ(e.target.value)} style={{ marginLeft: 'auto', width: 260, maxWidth: '100%' }} />
    </div>
    <section className="panel grow" aria-label="Events">
      <div className="scroll" style={{ overflowX: 'auto' }}><table className="t" style={{ minWidth: 820 }}>
        <thead><tr>{['Time', 'Who', 'What', 'Allowed by', 'Model', 'Proof'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map(e => (
          <tr key={e.seq}><td className="mono">{clock(e.ts)}</td><td>{e.who}</td><td>{e.what}{e.kind === 'blocked' && <span className="pill" style={{ marginLeft: 8, color: 'var(--warn)' }}>blocked</span>}</td><td>{e.allowedBy}</td><td className="mono">{e.model}</td>
            <td className="mono" title={e.hash ? `#${e.seq}  ${e.hash}\nprev ${e.prevHash}` : undefined}><span style={{ color: 'var(--atext)' }}>{e.proof}</span></td></tr>))}
          {rows.length === 0 && <tr><td colSpan={6} className="cap">No events match.</td></tr>}</tbody>
      </table></div></section>
    <Example>{offline ? 'Backend offline: example data. Each row is chained to the one before, so an edited row breaks the chain.' : 'Live demo data. Each row’s proof hashes the row before it, so an edited row breaks the chain. Hover a proof for the full hash.'}</Example>
  </>)
}
