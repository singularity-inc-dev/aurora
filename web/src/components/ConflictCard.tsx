import { useCallback, useEffect, useState } from 'react'
import { api, cap } from '../api'
import { TICK_EVENT } from './TickStatus'

type Row = { test: string; a: boolean; b: boolean; combined: boolean }
type Conflict = {
  key: string; on: string | null; example: boolean
  keeper?: { keeper: string; waiting: string; reason: 'area_owner' | 'earlier_claim' }
  a: { label: string; id: string; title: string; owner: string; headSha: string | null }
  b: { label: string; id: string; title: string; owner: string; headSha: string | null }
  matrix: { tests: string[]; rows: Row[] } | null
  recommendation: { kind: 'recommend'; pick: 'A' | 'B'; reason: string } | { kind: 'owner_decision'; reason: string }
}
const mark = (ok: boolean) => <span style={{ color: ok ? 'var(--atext)' : 'var(--warn)' }} aria-label={ok ? 'passes' : 'fails'}>{ok ? '✓' : '✗'}</span>

export default function ConflictCard() {
  const [list, setList] = useState<Conflict[] | null>(null)
  const load = useCallback(async () => { const r = await api<{ conflicts: Conflict[] }>('/conflicts'); setList(r.ok ? r.data.conflicts : []) }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { window.addEventListener(TICK_EVENT, load); return () => window.removeEventListener(TICK_EVENT, load) }, [load])
  if (!list || list.length === 0) return null
  return (<>{list.map(c => {
    const rec = c.recommendation, keeperTask = c.keeper?.keeper === c.a.id ? c.a : c.b
    return (
      <section key={c.key} className="panel conflict" aria-label="Conflict" style={{ padding: 0 }}>
        <div className="ph"><strong>Conflict</strong><span className="pill" style={{ color: 'var(--warn)' }}>two Ready heads</span><span className="mono cap" style={{ marginLeft: 'auto' }}>{c.on}</span></div>
        <div className="cbody" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div><span className="bothw">Both write <span className="mono">{c.on}</span>:<br /></span>
            <strong>A</strong> {c.a.title} · {cap(c.a.owner)} · <span className="mono">{c.a.headSha}</span><br />
            <strong>B</strong> {c.b.title} · {cap(c.b.owner)} · <span className="mono">{c.b.headSha}</span></div>
          {c.keeper && <div className="cap">{cap(keeperTask.owner)} keeps the file ({c.keeper.reason === 'area_owner' ? 'owns the area' : 'claimed it first'}). Merge order, not a verdict.</div>}
          {c.matrix ? (
            <div style={{ overflowX: 'auto' }}><table className="t" style={{ fontSize: 13 }}><thead><tr><th scope="col">Test</th><th scope="col">A</th><th scope="col">B</th><th scope="col">A+B</th></tr></thead>
              <tbody>{c.matrix.rows.map(r => <tr key={r.test}><td className="mono" style={{ padding: '8px 12px' }}>{r.test}</td><td style={{ padding: '8px 12px' }}>{mark(r.a)}</td><td style={{ padding: '8px 12px' }}>{mark(r.b)}</td><td style={{ padding: '8px 12px' }}>{mark(r.combined)}</td></tr>)}</tbody></table></div>
          ) : <div className="cap">No evidence yet.</div>}
          <div role="status" style={{ border: '1px solid var(--line)', borderRadius: 10, padding: '10px 14px', background: 'var(--chip)' }}>
            <strong>{rec.kind === 'recommend' ? `Hardy recommends version ${rec.pick}` : 'Owner decision'}</strong>
            <div className="cap" style={{ marginTop: 4 }}>{rec.reason}</div></div>
          <div className="cap">A recommendation only. Nothing merges until the owner of that task approves it.{c.example && ' Example evidence: the test sandbox is not built yet.'}</div>
        </div>
      </section>)
  })}</>)
}
