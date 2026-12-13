import { useEffect, useState } from 'react'
import { api, cap } from '../api'
import { setSession, useSession } from '../auth'

const OWNERS = ['asha', 'tom', 'rui']

/** Owner sign-in. Open demo: no PIN, and the first load signs in as Asha. With OWNER_PIN_* set on the server, a PIN is asked. */
export default function Account() {
  const s = useSession()
  const [mode, setMode] = useState<'open-demo' | 'pin' | null>(null)
  const [open, setOpen] = useState(false)
  const [who, setWho] = useState('asha'); const [pin, setPin] = useState(''); const [err, setErr] = useState('')

  useEffect(() => { api<{ mode: 'open-demo' | 'pin' }>('/session').then(r => { if (r.ok) setMode(r.data.mode) }) }, [])
  const signIn = async (owner: string, p?: string) => {
    const r = await api<{ owner: string; token: string }>('/session', { method: 'POST', body: { owner, pin: p } })
    if (r.ok) { setSession({ owner: r.data.owner, token: r.data.token }); setOpen(false); setPin(''); setErr('') } else setErr(r.message)
  }
  useEffect(() => { if (mode === 'open-demo' && !s) signIn('asha') }, [mode, s]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <span style={{ position: 'relative' }}>
      <button className="theme" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog">{s ? `Signed in: ${cap(s.owner)}` : 'Sign in'} ▾</button>
      {open && (
        <div role="dialog" aria-label="Sign in" className="panel" style={{ position: 'absolute', right: 0, top: 42, zIndex: 5, padding: 14, width: 250, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label className="cap" htmlFor="who">Owner</label>
          <select id="who" className="in" value={who} onChange={e => setWho(e.target.value)}>{OWNERS.map(o => <option key={o} value={o}>{cap(o)}</option>)}</select>
          {mode === 'pin' && <><label className="cap" htmlFor="pin">PIN</label><input id="pin" className="in" type="password" autoComplete="off" value={pin} onChange={e => setPin(e.target.value)} /></>}
          {mode === 'open-demo' && <div className="cap">Open demo: no PIN is set on this server, so anyone can sign in as any owner.</div>}
          {err && <div role="alert" style={{ color: 'var(--warn)', fontSize: 13 }}>{err}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn p" style={{ flex: 1, minHeight: 40 }} onClick={() => signIn(who, pin)}>Sign in</button>
            {s && <button className="btn" style={{ minHeight: 40 }} onClick={() => { setSession(null); setOpen(false) }}>Sign out</button>}
          </div>
        </div>)}
    </span>
  )
}
