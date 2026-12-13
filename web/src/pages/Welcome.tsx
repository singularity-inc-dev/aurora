import { useState } from 'react'
import { api } from '../api'
import { offlineDemo, setSession, type Session } from '../auth'

type Reply = { token: string; me: NonNullable<Session> extends infer S ? Omit<S & object, 'token'> : never }
const finish = (r: Reply) => setSession({ token: r.token, ...(r.me as object) } as NonNullable<Session>)

/** Shown when nobody is signed in: sign in, create a team, or try the labelled demo. Two wrapping columns, no floating form. */
export default function Welcome() {
  const [si, setSi] = useState({ project: '', name: '', pin: '' }), [cr, setCr] = useState({ project: '', name: '', pin: '' })
  const [err, setErr] = useState<{ si?: string; cr?: string }>({}), [busy, setBusy] = useState(false)
  const run = async (key: 'si' | 'cr', path: string, body: object) => {
    setBusy(true); setErr({})
    const r = await api<Reply>(path, { method: 'POST', body })
    setBusy(false)
    if (r.ok) finish(r.data); else setErr({ [key]: r.down ? 'The server is not reachable. Try again in a moment.' : r.message })
  }
  const demo = async (name: string) => { setBusy(true); const r = await api<Reply>('/auth/demo', { method: 'POST', body: { name } }); setBusy(false); if (r.ok) finish(r.data); else setSession(offlineDemo(name)) }
  const field = (id: string, label: string, v: string, set: (s: string) => void, type = 'text', hint?: string) => (
    <div style={{ flex: '1 1 180px', minWidth: 0 }}><label htmlFor={id} className="cap" style={{ display: 'block', marginBottom: 6 }}>{label}</label>
      <input id={id} className="in" type={type} value={v} autoComplete={type === 'password' ? 'current-password' : 'off'} onChange={e => set(e.target.value)} />{hint && <div className="cap" style={{ marginTop: 4 }}>{hint}</div>}</div>)
  return (
    <div className="cols welcome">
      <section className="panel" aria-label="Sign in" style={{ flex: '1 1 380px', minWidth: 0 }}>
        <div className="ph"><strong>Sign in</strong><span className="cap" style={{ marginLeft: 'auto' }}>to your team</span></div>
        <form onSubmit={e => { e.preventDefault(); run('si', '/auth/signin', si) }} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>{field('si-p', 'Team', si.project, v => setSi({ ...si, project: v }))}{field('si-n', 'Your name', si.name, v => setSi({ ...si, name: v }))}{field('si-k', 'PIN', si.pin, v => setSi({ ...si, pin: v }), 'password')}</div>
          {err.si && <div role="alert" style={{ color: 'var(--warn)' }}>{err.si}</div>}
          <div><button className="btn p" type="submit" disabled={busy || !si.project || !si.name || !si.pin}>Sign in</button></div>
        </form>
      </section>
      <section className="panel" aria-label="Create a team" style={{ flex: '1 1 380px', minWidth: 0 }}>
        <div className="ph"><strong>Create a team</strong><span className="cap" style={{ marginLeft: 'auto' }}>you become its admin</span></div>
        <form onSubmit={e => { e.preventDefault(); run('cr', '/team/create', cr) }} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>{field('cr-p', 'Team name', cr.project, v => setCr({ ...cr, project: v }))}{field('cr-n', 'Your name', cr.name, v => setCr({ ...cr, name: v }), 'text', 'Letters, numbers, - or _')}{field('cr-k', 'PIN', cr.pin, v => setCr({ ...cr, pin: v }), 'password', 'At least 6 characters')}</div>
          {err.cr && <div role="alert" style={{ color: 'var(--warn)' }}>{err.cr}</div>}
          <div><button className="btn p" type="submit" disabled={busy || !cr.project || !cr.name || cr.pin.length < 6}>Create team</button></div>
        </form>
      </section>
      <section className="hero" aria-label="Try the demo" style={{ flex: '1 1 100%', padding: '16px 20px', display: 'flex', flexWrap: 'wrap', gap: '10px 16px', alignItems: 'center' }}>
        <strong>Try the demo</strong><span style={{ color: 'var(--mute)', flex: '1 1 320px' }}>Sample team with example data, no PIN. It is labelled DEMO everywhere and never touches a real team.</span>
        {['Asha', 'Tom', 'Rui'].map(n => <button key={n} className="btn" disabled={busy} onClick={() => demo(n)}>Enter as {n}</button>)}
      </section>
    </div>
  )
}
