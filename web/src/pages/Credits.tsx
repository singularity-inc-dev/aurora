import { useState } from 'react'
import { Bar, Example, Title } from '../components/ui'
export default function Credits() {
  const [auto, setAuto] = useState(false)
  return (<>
    <Title pills={['Stripe test mode']}>Credits</Title>
    <div className="cols">
      <div className="stack" style={{ flex: '3 1 540px' }}>
        <section className="panel bal" aria-label="Balance" style={{ padding: 22 }}><div className="cap">Team credits left</div>
          <div className="big" style={{ fontSize: 56, lineHeight: 1.1, marginTop: 6 }}>190 <span style={{ fontSize: 18, color: 'var(--mute)', fontWeight: 400 }}>of 500</span></div><Bar pct={38} big /></section>
        <section className="panel" aria-label="Pools"><div className="ph"><strong>Where credits come from</strong></div>
          <div className="row" style={{ borderTop: 0, justifyContent: 'space-between' }}><span>Team pool, shared by every agent</span><span className="mono">190</span></div>
          <div className="row" style={{ justifyContent: 'space-between' }}><span>Hardy’s own pool, for planning and the ledger</span><span className="mono">74</span></div>
          <div className="row" style={{ justifyContent: 'space-between' }}><span>Teammates’ own Claude, Codex and Cursor plans</span><span className="mono cap">no credits used</span></div></section>
      </div>
      <aside className="stack" style={{ flex: '2 1 340px', minWidth: 300 }} aria-label="Invoice">
        <div className="hero" style={{ padding: 22 }}><div className="cap">Next invoice</div><div className="big" style={{ fontSize: 36, marginTop: 4 }}>$85.00</div><div className="cap" style={{ marginTop: 6 }}>3 seats and one 500-credit pack</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 20 }}>
            <button className="btn p" style={{ minHeight: 48 }} disabled title="Stripe not connected yet">Buy 500 credits</button>
            <button className="btn" style={{ minHeight: 48 }} aria-pressed={auto} onClick={() => setAuto(!auto)}>{auto ? 'Auto top-up is on' : 'Turn on auto top-up'}</button></div></div>
        <Example>Example data. Prices not decided. Seats are a Stripe subscription and credits a Stripe pack. Test card only.</Example>
      </aside>
    </div>
  </>)
}
