import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useSession } from '../auth'
import { Bar, Title } from '../components/ui'

type Status = { configured: boolean; credits: number; seats: number; seatStatus: string | null; pack: { credits: number; cents: number }; seatCents: number; lastEvent: { type: string; at: string; summary: string } | null }
const usd = (c: number) => `$${(c / 100).toFixed(2)}`
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })

export default function Credits() {
  const session = useSession()
  const [s, setS] = useState<Status | null>(null)
  const [down, setDown] = useState(false)
  const [seats, setSeats] = useState(3)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const back = new URLSearchParams(location.search).get('billing') // set by Stripe's return link

  const load = useCallback(async () => {
    const r = await api<Status & { ok: true }>('/billing/status')
    if (r.ok) { setS(r.data); setDown(false) } else setDown(true)
    return r.ok ? r.data : null
  }, [])
  useEffect(() => { void load() }, [load])
  // Coming back from Stripe: the webhook can land a few seconds later, so look again for a short while.
  useEffect(() => {
    if (back !== 'success') return
    let n = 0; const t = setInterval(() => { void load(); if (++n >= 15) clearInterval(t) }, 2000)
    return () => clearInterval(t)
  }, [back, load])

  async function go(what: 'credits' | 'seats' | 'portal') {
    if (!session) { setMsg('Sign in as an owner first (top right), then try again.'); return }
    setBusy(what); setMsg(null)
    const r = await api<{ url: string }>(what === 'portal' ? '/billing/portal' : '/billing/checkout', { method: 'POST', body: what === 'portal' ? {} : { kind: what, seats } })
    setBusy(null)
    if (r.ok) { location.href = r.data.url; return } // Stripe's own page; it brings the person back here
    setMsg(r.message)
  }

  const credits = s?.credits ?? 0
  const pack = s?.pack ?? { credits: 500, cents: 1000 }
  const seatCents = s?.seatCents ?? 2500
  return (<>
    <Title pills={['Stripe test mode']}>Credits</Title>
    {back === 'success' && <p className="cap" role="status" style={{ margin: '0 0 8px' }}>Back from Stripe. Waiting for the payment confirmation (the webhook)…</p>}
    {back === 'cancelled' && <p className="cap" role="status" style={{ margin: '0 0 8px' }}>Checkout cancelled. Nothing was charged.</p>}
    <div className="cols">
      <div className="stack" style={{ flex: '3 1 540px' }}>
        <section className="panel bal" aria-label="Balance" style={{ padding: 22 }}><div className="cap">Team credits left</div>
          <div className="big" style={{ fontSize: 56, lineHeight: 1.1, marginTop: 6 }}>{s ? credits : '…'} <span style={{ fontSize: 18, color: 'var(--mute)', fontWeight: 400 }}>credits</span></div>
          <Bar pct={Math.min(100, (credits / Math.max(500, credits)) * 100)} big />
          {down && <p className="cap" style={{ marginTop: 10 }}>The backend is not reachable, so the real balance cannot be shown.</p>}</section>
        <section className="panel" aria-label="Stripe" style={{ padding: 18 }}><div className="ph"><strong>Last Stripe event received</strong></div>
          {s?.lastEvent
            ? <div className="row" style={{ borderTop: 0, justifyContent: 'space-between', gap: 12 }}><span><span className="mono">{s.lastEvent.type}</span><br /><span className="cap">{s.lastEvent.summary}</span></span><span className="mono cap">{when(s.lastEvent.at)}</span></div>
            : <div className="row" style={{ borderTop: 0 }}><span className="cap">None yet. Buy a pack with the test card and it shows up here.</span></div>}
          <div className="row" style={{ justifyContent: 'space-between' }}><span>Seats</span><span className="mono">{s ? `${s.seats}${s.seatStatus ? ' · ' + s.seatStatus : ''}` : '…'}</span></div>
        </section>
      </div>
      <aside className="stack" style={{ flex: '2 1 340px', minWidth: 300 }} aria-label="Buy">
        <div className="hero" style={{ padding: 22 }}><div className="cap">Pay with Stripe (test mode)</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
            <button className="btn p" style={{ minHeight: 48 }} disabled={busy !== null || (s !== null && !s.configured)} onClick={() => go('credits')}>{busy === 'credits' ? 'Opening Stripe…' : `Buy ${pack.credits} credits · ${usd(pack.cents)}`}</button>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <label className="cap" htmlFor="seats">Seats</label>
              <input id="seats" type="number" min={1} max={50} value={seats} onChange={e => setSeats(Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 1)))} style={{ width: 64, minHeight: 44, borderRadius: 10, border: '1px solid var(--line)', background: 'var(--chip)', color: 'var(--text)', padding: '0 8px' }} />
              <button className="btn" style={{ minHeight: 48, flex: 1 }} disabled={busy !== null || (s !== null && !s.configured)} onClick={() => go('seats')}>{busy === 'seats' ? 'Opening Stripe…' : `Seats · ${usd(seatCents * seats)}/month`}</button></div>
            <button className="btn" style={{ minHeight: 44 }} disabled={busy !== null} onClick={() => go('portal')}>{busy === 'portal' ? 'Opening Stripe…' : 'Manage billing (Customer Portal)'}</button>
          </div>
          {s && !s.configured && <p className="cap" style={{ marginTop: 12 }}>Stripe is not connected on the server yet (STRIPE_SECRET_KEY missing).</p>}
          {msg && <p role="alert" style={{ marginTop: 12, color: 'var(--warn)' }}>{msg}</p>}
          <p className="cap" style={{ marginTop: 14 }}>Test card <span className="mono">4242 4242 4242 4242</span>, any future date, any CVC, any postcode.</p></div>
        <span className="cap">Test mode only: no real money moves. Prices are not decided. Seats are a Stripe subscription and credits a one-time Stripe pack.</span>
      </aside>
    </div>
  </>)
}
