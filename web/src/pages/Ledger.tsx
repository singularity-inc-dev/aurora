import { useEffect, useMemo, useState } from 'react'
import { api, hhmm, type LedgerDto, type LedgerRowDto } from '../api'

const filters = ['All', 'Agents', 'Manual', 'Handovers', 'Needs approval'] as const
const kinds: Record<(typeof filters)[number], string[] | null> = { All: null, Agents: ['agents', 'blocked'], Manual: ['manual'], Handovers: ['handovers'], 'Needs approval': ['approval'] }
const clock = (s: string) => (/^\d{2}:\d{2}$/.test(s) ? s : hhmm(s))

export default function Ledger() {
  const [data, setData] = useState<LedgerDto | null>(null)
  const [down, setDown] = useState(false)
  const [f, setF] = useState<(typeof filters)[number]>('All')
  const [q, setQ] = useState('')
  const load = () => api<LedgerDto>('/ledger?limit=200').then(r => { if (r.ok) { setData(r.data); setDown(false) } else setDown(true) })
  useEffect(() => { load() }, [])
  const rows = useMemo(() => (data?.rows ?? []).filter(e => (!kinds[f] || kinds[f]!.includes(e.kind)) && (e.who + e.what + e.allowedBy + e.model).toLowerCase().includes(q.toLowerCase())), [data, f, q])
  const chainText = !data ? '…' : data.chain.ok ? 'Verified' : `Broken at #${data.chain.brokenAt}`
  const stat = (label: string, v: string, hero?: boolean, color?: string) => (
    <div className={hero ? 'hero' : 'panel'} style={{ flex: '1 1 240px', padding: '18px 20px' }}><div className="cap">{label}</div><div className="big" style={{ fontSize: 30, color }}>{v}</div></div>)
  return (<>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 16px', alignItems: 'center' }}><h1 className="h1">Ledger</h1><span className="cap">Who did it, who allowed it, which model.</span></div>
    {down && <div role="alert" className="panel" style={{ padding: 14, borderColor: 'var(--warn)', color: 'var(--warn)' }}>The server is not reachable, so the ledger could not be loaded. <button className="chip" onClick={load}>Try again</button></div>}
    <section aria-label="Totals" className="statrow" style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
      {stat('Events', data ? String(data.total) : '…')}{stat('Chain', chainText, true, !data || data.chain.ok ? 'var(--atext)' : 'var(--warn)')}{stat('Blocked by rules', data ? String(data.blocked) : '…')}</section>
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
          {data && rows.length === 0 && <tr><td colSpan={6} className="cap">{data.total === 0 ? 'Nothing has happened yet. Every action your team takes (a task proposed, a handover, an approval, a refusal) is written here, in order, the moment it happens. Next step: write a task and hand it over.' : 'No events match.'}</td></tr>}</tbody>
      </table></div></section>
    <span className="cap">Each row’s proof hashes the row before it, so an edited row breaks the chain. Hover a proof for the full hash.</span>
  </>)
}
