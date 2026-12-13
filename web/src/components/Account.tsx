import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { DEMO_NAMES, offlineDemo, setSession, useSession } from '../auth'
import { RepoLink, useRepo } from './RepoLink'

type Member = { name: string; role: string }
const DEMO_MEMBERS: Member[] = DEMO_NAMES.map(n => ({ name: n, role: 'member' }))

/**
 * Account menu. Demo: switch user (Asha, Tom, Rui), team, the example repo (read-only), exit.
 * Switching never depends on the backend: it tries the server for a real demo token and falls back to a browser-only session.
 * Real team: team name, the repo (admins can edit it), sign out.
 */
export default function Account() {
  const s = useSession()
  const [open, setOpen] = useState(false)
  const [members, setMembers] = useState<Member[]>([])
  const [tick, setTick] = useState(0), repo = useRepo(tick)
  const [url, setUrl] = useState(''), [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => { if (open && s && !s.offline) api<{ members: Member[] }>('/team').then(r => { if (r.ok) setMembers(r.data.members) }) }, [open, s?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return
    const out = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc) }
  }, [open])
  if (!s) return null
  const viewAs = async (name: string) => {
    if (name.toLowerCase() === s.owner) { setOpen(false); return }
    setOpen(false)
    // Ask the server for a real demo token; if it fails for any reason, switch in the browser alone.
    const r = await api<{ token: string; me: object }>('/auth/demo', { method: 'POST', body: { name } }, 4000)
    setSession(r.ok ? { token: r.data.token, ...r.data.me } as NonNullable<typeof s> : offlineDemo(name))
  }
  const saveRepo = async () => {
    const r = await api<{ repoUrl: string }>('/team/repo', { method: 'POST', body: { url } })
    if (r.ok) { setMsg({ text: 'Repo linked (link only; Aurora does not merge or push to it).', bad: false }); setUrl(''); setTick(t => t + 1) } else setMsg({ text: r.message, bad: true })
  }
  const list = s.demo ? DEMO_MEMBERS : members
  return (
    <span ref={box} style={{ position: 'relative' }}>
      <button className="theme" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog">{s.demo && <b style={{ color: 'var(--warn)' }}>DEMO · </b>}{s.name} · {s.project} ▾</button>
      {open && (
        <div role="dialog" aria-label="Account" className="panel" style={{ position: 'absolute', right: 0, top: 42, zIndex: 50, padding: 14, width: 290, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div><strong>{s.name}</strong> <span className="pill">{s.role}</span></div>
          <div className="cap">{s.demo ? 'You are in the demo team: sample data, no PIN, not your project.' : `Team: ${s.project}`}{s.offline ? ' Offline demo: example data, nothing is saved.' : ''}</div>
          {s.demo && <><div className="cap">Switch user</div><div role="group" aria-label="Switch user" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {DEMO_NAMES.map(n => <button key={n} className={'chip' + (n.toLowerCase() === s.owner ? ' s' : '')} aria-pressed={n.toLowerCase() === s.owner} onClick={() => viewAs(n)}>{n}</button>)}
          </div></>}
          <div className="cap">Team{list.length ? ` (${list.length})` : ''}</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{list.length ? list.map(m => <span key={m.name} className="pill">{m.name}{m.role === 'admin' ? ' · admin' : ''}</span>) : <span className="cap">{s.project}</span>}</div>
          {!s.demo && s.role === 'admin' && <a className="l" href="#/team" onClick={() => setOpen(false)}>Manage team →</a>}
          <div className="cap">GitHub repo</div>
          {repo?.repoUrl ? <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}><RepoLink info={repo} compact />{s.demo && <span className="cap">read-only · Operon example</span>}</div> : <span className="cap">None linked yet.</span>}
          {!s.demo && s.role === 'admin' && <div style={{ display: 'flex', gap: 6 }}>
            <input className="in" aria-label="GitHub address" value={url} onChange={e => setUrl(e.target.value)} autoComplete="off" spellCheck={false} placeholder="https://github.com/owner/repo" />
            <button className="btn" onClick={saveRepo} disabled={!url}>Save</button></div>}
          {msg && <div role={msg.bad ? 'alert' : 'status'} className="cap" style={{ color: msg.bad ? 'var(--warn)' : 'var(--atext)' }}>{msg.text}</div>}
          <button className="btn" style={{ minHeight: 40 }} onClick={() => { setSession(null); setOpen(false) }}>{s.demo ? 'Exit demo' : 'Sign out'}</button>
        </div>)}
    </span>
  )
}
