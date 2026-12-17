import { useState } from 'react'
import { api } from '../api'
import { setSession, type Session } from '../auth'

type Reply = { token: string; me: object }
const finish = (r: Reply) => setSession({ token: r.token, ...(r.me as object) } as NonNullable<Session>)

/** Shown when nobody is signed in: sign in to a team, or create one (step 1 of 6 of the guided setup). */
export default function Gate({ theme, setTheme }: { theme: 'dark' | 'light'; setTheme: (t: 'dark' | 'light') => void }) {
  const [si, setSi] = useState({ project: '', name: '', pin: '' }), [cr, setCr] = useState({ project: '', name: '', pin: '' })
  const [err, setErr] = useState<{ si?: string; cr?: string }>({}), [busy, setBusy] = useState(false)
  const run = async (key: 'si' | 'cr', path: string, body: object) => {
    setBusy(true); setErr({})
    const r = await api<Reply>(path, { method: 'POST', body })
    setBusy(false)
    if (!r.ok) { setErr({ [key]: r.down ? 'The server is not reachable. Try again in a moment.' : r.message }); return }
    if (key === 'cr') location.hash = '#/start' // a new team goes straight into the guided setup
    else if (location.hash === '' || location.hash === '#' || location.hash === '#/') location.hash = '#/cockpit'
    finish(r.data)
  }
  const field = (id: string, label: string, v: string, set: (s: string) => void, type = 'text', hint?: string) => (
    <div style={{ flex: '1 1 180px', minWidth: 0 }}><label htmlFor={id} className="cap" style={{ display: 'block', marginBottom: 6 }}>{label}</label>
      <input id={id} className="in" type={type} value={v} autoComplete={type === 'password' ? 'current-password' : 'off'} onChange={e => set(e.target.value)} />{hint && <div className="cap" style={{ marginTop: 4 }}>{hint}</div>}</div>)
  return (
    <div className="app" style={{ ['--sw' as string]: '0px' }}>
      <main className="main wrap page" style={{ marginLeft: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <a href="#/" aria-label="Aurora home" style={{ color: 'inherit', textDecoration: 'none', fontFamily: "'Space Grotesk',Inter,sans-serif", fontWeight: 700, fontSize: 20 }}>aurora</a>
          <span className="pill beta">Beta Version</span>
          <button className="theme" style={{ marginLeft: 'auto' }} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>{theme === 'dark' ? '☀ Light' : '☾ Dark'}</button>
        </div>
        <div className="cols welcome">
          <section className="panel" aria-label="Sign in" style={{ flex: '1 1 380px', minWidth: 0 }}>
            <div className="ph"><strong>Sign in</strong><span className="cap" style={{ marginLeft: 'auto' }}>your team, your name, your PIN</span></div>
            <form onSubmit={e => { e.preventDefault(); run('si', '/auth/signin', si) }} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>{field('si-p', 'Team name', si.project, v => setSi({ ...si, project: v }))}{field('si-n', 'Your name', si.name, v => setSi({ ...si, name: v }))}{field('si-k', 'PIN', si.pin, v => setSi({ ...si, pin: v }), 'password')}</div>
              {err.si && <div role="alert" style={{ color: 'var(--warn)' }}>{err.si}</div>}
              <div><button className="btn p" type="submit" disabled={busy || !si.project || !si.name || !si.pin}>Sign in</button></div>
            </form>
          </section>
          <section className="panel" aria-label="Create a team" style={{ flex: '1 1 380px', minWidth: 0 }}>
            <div className="ph"><strong>Create a team</strong><span className="cap" style={{ marginLeft: 'auto' }}>Step 1 of 6 · you become its admin</span></div>
            <form onSubmit={e => { e.preventDefault(); run('cr', '/team/create', cr) }} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>{field('cr-p', 'Team name', cr.project, v => setCr({ ...cr, project: v }))}{field('cr-n', 'Your name', cr.name, v => setCr({ ...cr, name: v }), 'text', 'Letters, numbers, - or _')}{field('cr-k', 'PIN', cr.pin, v => setCr({ ...cr, pin: v }), 'password', 'At least 6 characters')}</div>
              {err.cr && <div role="alert" style={{ color: 'var(--warn)' }}>{err.cr}</div>}
              <div><button className="btn p" type="submit" disabled={busy || !cr.project || !cr.name || cr.pin.length < 6}>Create team</button></div>
              <div className="cap">Next you link a GitHub repo, add teammates, write a first task, hand it over and review what comes back. One step at a time; you can stop and come back.</div>
            </form>
          </section>
        </div>
      </main>
    </div>
  )
}
