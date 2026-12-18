import { useState } from 'react'
import { api } from '../api'
import { plain, setPendingChallenge } from '../account'
import { setSession, type Session } from '../auth'
import Brand from '../components/Brand'
import { Note } from '../components/SetupForms'

type Reply = { token: string; me: object; verify?: { sent: boolean; configured: boolean; challengeId?: string } }
const finish = (r: Reply) => setSession({ token: r.token, ...(r.me as object) } as NonNullable<Session>)

/** Shown when nobody is signed in: sign in to a team, or create one (alone or with others). Also "Forgot PIN" by emailed code. */
export default function Gate({ theme, setTheme }: { theme: 'dark' | 'light'; setTheme: (t: 'dark' | 'light') => void }) {
  const [si, setSi] = useState({ project: '', name: '', pin: '' }), [cr, setCr] = useState({ project: '', name: '', email: '', pin: '' })
  const [err, setErr] = useState<{ si?: string; cr?: string }>({}), [busy, setBusy] = useState(false)
  const run = async (key: 'si' | 'cr', path: string, body: object) => {
    setBusy(true); setErr({})
    const r = await api<Reply>(path, { method: 'POST', body })
    setBusy(false)
    if (!r.ok) { setErr({ [key]: plain(r) }); return }
    if (key === 'cr') {
      if (r.data.verify?.challengeId) setPendingChallenge({ challengeId: r.data.verify.challengeId, sentTo: cr.email.replace(/^(.).*(@.*)$/, '$1***$2') })
      location.hash = '#/start' // a new team goes straight into the guided setup
    } else if (location.hash === '' || location.hash === '#' || location.hash === '#/') location.hash = '#/cockpit'
    finish(r.data)
  }
  const field = (id: string, label: string, v: string, set: (s: string) => void, type = 'text', hint?: string) => (
    <div style={{ flex: '1 1 180px', minWidth: 0 }}><label htmlFor={id} className="cap" style={{ display: 'block', marginBottom: 6 }}>{label}</label>
      <input id={id} className="in" type={type} value={v} autoComplete={type === 'password' ? 'current-password' : type === 'email' ? 'email' : 'off'} onChange={e => set(e.target.value)} />{hint && <div className="cap" style={{ marginTop: 4 }}>{hint}</div>}</div>)
  return (
    <div className="app" style={{ ['--sw' as string]: '0px' }}>
      <main className="main wrap page" style={{ marginLeft: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Brand />
          <button className="theme" style={{ marginLeft: 'auto' }} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>{theme === 'dark' ? '☀ Light' : '☾ Dark'}</button>
        </div>
        <div className="cols welcome">
          <section className="panel" aria-label="Sign in" style={{ flex: '1 1 380px', minWidth: 0 }}>
            <div className="ph"><strong>Sign in</strong><span className="cap" style={{ marginLeft: 'auto' }}>your team, your name, your PIN</span></div>
            <form onSubmit={e => { e.preventDefault(); run('si', '/auth/signin', si) }} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>{field('si-p', 'Team name', si.project, v => setSi({ ...si, project: v }))}{field('si-n', 'Your name', si.name, v => setSi({ ...si, name: v }))}{field('si-k', 'PIN', si.pin, v => setSi({ ...si, pin: v }), 'password')}</div>
              {err.si && <div role="alert" style={{ color: 'var(--warn)' }}>{err.si}</div>}
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}><button className="btn p" type="submit" disabled={busy || !si.project || !si.name || !si.pin}>Sign in</button><a href="#/forgot" className="cap">Forgot your PIN?</a></div>
            </form>
          </section>
          <section className="panel" aria-label="Create a team" style={{ flex: '1 1 380px', minWidth: 0 }}>
            <div className="ph"><strong>Create a team</strong><span className="cap" style={{ marginLeft: 'auto' }}>you become its admin</span></div>
            <form onSubmit={e => { e.preventDefault(); run('cr', '/team/create', cr) }} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>{field('cr-p', 'Team name', cr.project, v => setCr({ ...cr, project: v }), 'text', 'Working alone? Make a team of one.')}{field('cr-n', 'Your name', cr.name, v => setCr({ ...cr, name: v }), 'text', 'Letters, numbers, - or _')}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>{field('cr-e', 'Email', cr.email, v => setCr({ ...cr, email: v }), 'email', 'We send a code to check it')}{field('cr-k', 'PIN', cr.pin, v => setCr({ ...cr, pin: v }), 'password', 'At least 6 characters')}</div>
              {err.cr && <div role="alert" style={{ color: 'var(--warn)' }}>{err.cr}</div>}
              <div><button className="btn p" type="submit" disabled={busy || !cr.project || !cr.name || !cr.email.includes('@') || cr.pin.length < 6}>Create team</button></div>
            </form>
          </section>
        </div>
      </main>
    </div>
  )
}

/** #/forgot: choose a new PIN with a code sent to a verified email. The answer never says whether the team or address exists. */
export function Forgot({ theme, setTheme }: { theme: 'dark' | 'light'; setTheme: (t: 'dark' | 'light') => void }) {
  const [f, setF] = useState({ project: '', email: '' }), [challenge, setChallenge] = useState<string | null>(null)
  const [code, setCode] = useState(''), [pin, setPin] = useState(''), [err, setErr] = useState<string | null>(null), [done, setDone] = useState(false), [busy, setBusy] = useState(false)
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true)
    const r = await api<{ challengeId: string }>('/team/pin-forgot', { method: 'POST', body: f })
    setBusy(false)
    if (!r.ok) { setErr(plain(r)); return }
    setChallenge(r.data.challengeId)
  }
  const reset = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true)
    const r = await api('/team/pin-reset', { method: 'POST', body: { challengeId: challenge, code, pin } })
    setBusy(false)
    if (!r.ok) { setErr(plain(r)); return }
    setDone(true)
  }
  return (
    <div className="app" style={{ ['--sw' as string]: '0px' }}>
      <main className="main wrap page" style={{ marginLeft: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><Brand /><button className="theme" style={{ marginLeft: 'auto' }} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>{theme === 'dark' ? '☀ Light' : '☾ Dark'}</button></div>
        <section className="panel" aria-label="Reset your PIN" style={{ maxWidth: 520 }}>
          <div className="ph"><strong>Reset your PIN</strong></div>
          {done ? <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}><Note kind="ok">Your PIN was changed.</Note><div><a className="btn p" href="#/cockpit">Sign in</a></div></div>
            : !challenge ? <form onSubmit={send} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="cap">Enter your team name and the email address on your account. If they match a verified address, we send a code.</div>
              <div><label htmlFor="fg-p" className="cap" style={{ display: 'block', marginBottom: 6 }}>Team name</label><input id="fg-p" className="in" value={f.project} onChange={e => setF({ ...f, project: e.target.value })} autoComplete="off" /></div>
              <div><label htmlFor="fg-e" className="cap" style={{ display: 'block', marginBottom: 6 }}>Email</label><input id="fg-e" className="in" type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} autoComplete="email" /></div>
              {err && <Note kind="err">{err}</Note>}
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><button className="btn p" type="submit" disabled={busy || !f.project || !f.email.includes('@')}>{busy ? 'Sending…' : 'Send code'}</button><a className="cap" href="#/cockpit">Back to sign in</a></div>
            </form> : <form onSubmit={reset} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Note kind="info">If that team and address match, a code is on its way. It works once and ends in 10 minutes.</Note>
              <div><label htmlFor="fg-c" className="cap" style={{ display: 'block', marginBottom: 6 }}>6-digit code</label><input id="fg-c" className="in" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></div>
              <div><label htmlFor="fg-k" className="cap" style={{ display: 'block', marginBottom: 6 }}>New PIN (at least 6 characters)</label><input id="fg-k" className="in" type="password" autoComplete="new-password" value={pin} onChange={e => setPin(e.target.value)} /></div>
              {err && <Note kind="err">{err}</Note>}
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><button className="btn p" type="submit" disabled={busy || code.length !== 6 || pin.length < 6}>Change PIN</button><button type="button" className="btn" onClick={() => { setChallenge(null); setCode(''); setErr(null) }}>Start again</button></div>
            </form>}
        </section>
      </main>
    </div>)
}
