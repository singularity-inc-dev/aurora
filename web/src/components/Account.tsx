import { useEffect, useState } from 'react'
import { api } from '../api'
import { setSession, useSession } from '../auth'

/** Who is signed in. In the demo only, a switch between the sample members (no PIN). Real teams: sign out and sign in as someone else. */
export default function Account() {
  const s = useSession()
  const [open, setOpen] = useState(false)
  const [members, setMembers] = useState<Array<{ name: string; role: string }>>([])
  useEffect(() => { if (open && s) api<{ members: Array<{ name: string; role: string }> }>('/team').then(r => { if (r.ok) setMembers(r.data.members) }) }, [open, s?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return null
  const viewAs = async (name: string) => {
    const r = await api<{ token: string; me: NonNullable<typeof s> & { projectId: string } }>('/auth/demo', { method: 'POST', body: { name } })
    if (r.ok) { setSession({ token: r.data.token, ...(r.data.me as object) } as NonNullable<typeof s>); setOpen(false) }
  }
  return (
    <span style={{ position: 'relative' }}>
      <button className="theme" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog">{s.demo && <b style={{ color: 'var(--warn)' }}>DEMO · </b>}{s.name} · {s.project} ▾</button>
      {open && (
        <div role="dialog" aria-label="Account" className="panel" style={{ position: 'absolute', right: 0, top: 42, zIndex: 5, padding: 14, width: 270, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div><strong>{s.name}</strong> <span className="pill">{s.role}</span></div>
          <div className="cap">{s.demo ? 'You are in the demo team: sample data, no PIN, not your project.' : `Team: ${s.project}`}</div>
          {s.demo && <><div className="cap">Viewing as</div><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(members.length ? members : [{ name: 'Asha', role: '' }, { name: 'Tom', role: '' }, { name: 'Rui', role: '' }]).map(m => <button key={m.name} className={'chip' + (m.name.toLowerCase() === s.owner ? ' s' : '')} onClick={() => viewAs(m.name)}>{m.name}</button>)}</div></>}
          <button className="btn" style={{ minHeight: 40 }} onClick={() => { setSession(null); setOpen(false) }}>Sign out</button>
        </div>)}
    </span>
  )
}
