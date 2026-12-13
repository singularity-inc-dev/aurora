import { useState } from 'react'
import { Example, WillNot } from '../components/ui'
const aways = [['Tonight', 'Tonight 18:00 to 09:00'], ['A day', 'Tomorrow 18:00 to 18:00'], ['This weekend', 'Fri 18:00 to Mon 09:00'], ['Custom', 'Pick dates']]
const tasks = [['Webhook tests', 'feat/webhook-tests', "to Tom's agent"], ['Ledger migration', 'feat/ledger-v2', 'to Hardy'], ['Invoice PDF', 'feat/invoice-pdf', 'keep mine']]
export default function Handover() {
  const [away, setAway] = useState(2)
  const [sel, setSel] = useState([true, true, false])
  const [state, setState] = useState<'draft' | 'saved' | 'sent'>('draft')
  const n = sel.filter(Boolean).length
  return (<>
    <div><h1 className="h1">Hand over your work</h1><p style={{ margin: '6px 0 0', color: 'var(--mute)' }}>Tell Hardy when you are away. Your team’s agents carry on from where you stopped.</p></div>
    <div className="cols">
      <div className="stack" style={{ flex: '3 1 560px' }}>
        <section className="panel" aria-label="Away"><div className="ph"><strong>1 · Away for</strong></div>
          <div style={{ padding: 18, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            {aways.map(([l], i) => <button key={l} className={'chip' + (i === away ? ' s' : '')} aria-pressed={i === away} onClick={() => setAway(i)}>{l}</button>)}
            <span className="mono cap" style={{ marginLeft: 'auto' }}>{aways[away][1]}</span></div></section>
        <section className="panel" aria-label="Tasks"><div className="ph"><strong>2 · Tasks to hand over</strong><span className="cap" style={{ marginLeft: 'auto' }}>{n} of 3 selected</span></div>
          {tasks.map(([t, b, to], i) => (
            <label key={t} className="row" style={i === 0 ? { borderTop: 0 } : undefined}>
              <input type="checkbox" checked={sel[i]} onChange={() => setSel(s => s.map((v, k) => k === i ? !v : v))} style={{ accentColor: '#1FD43B', width: 18, height: 18 }} />
              <span style={{ flex: 1 }}>{t}<div className="mono cap">{b}</div></span><span className="pill">{to}</span></label>))}</section>
        <section className="panel" aria-label="Limits"><div className="ph"><strong>3 · Limits while you are away</strong></div>
          <div style={{ padding: 18, display: 'flex', flexWrap: 'wrap', gap: 16 }}>
            {[['cap', 'Credit cap', '40 credits', ''], ['br', 'Allowed branches', 'feat/*', 'mono'], ['wk', 'Report back', 'Mon 09:00, in the cockpit', '']].map(([id, l, v, c]) => (
              <div key={id} style={{ flex: '1 1 220px', minWidth: 0 }}><label htmlFor={id} className="cap" style={{ display: 'block', marginBottom: 8 }}>{l}</label><input id={id} className={'in ' + c} defaultValue={v} /></div>))}
          </div></section>
      </div>
      <aside className="stack" style={{ flex: '2 1 340px', minWidth: 300 }} aria-label="Summary">
        <div className="hero" style={{ padding: 20 }}><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><strong>Hardy’s brief</strong><span className="pill">{state === 'sent' ? 'sent' : 'draft'}</span></div>
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div><div className="cap">Done</div>Webhook signature check merged. 9 of 14 tests written.</div>
            <div><div className="cap">Next</div>Retry and idempotency tests, then a PR for Tom.</div>
            <div><div className="cap">Risk</div>Ledger migration is 62% done and blocks the refund API.</div></div></div>
        <WillNot />
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn p" style={{ flex: 1, minHeight: 48 }} disabled={n === 0 || state === 'sent'} onClick={() => setState('sent')}>{state === 'sent' ? 'Handed over' : 'Hand over'}</button>
          <button className="btn" style={{ minHeight: 48 }} onClick={() => setState('saved')}>{state === 'saved' ? 'Saved' : 'Save draft'}</button></div>
        <Example>Example data. Tom and Asha both see this before it starts.</Example>
      </aside>
    </div>
  </>)
}
