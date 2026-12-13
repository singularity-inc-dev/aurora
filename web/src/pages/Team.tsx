import { useEffect, useState } from 'react'
import { api } from '../api'
import { useSession } from '../auth'
import { RepoLink, useRepo } from '../components/RepoLink'

type M = { name: string; role: 'admin' | 'member' }
/** Admin only: who is in the team, and add a person with a name and a PIN. PINs are never shown or returned. */
export default function Team() {
  const s = useSession()
  const [members, setMembers] = useState<M[]>([]), [f, setF] = useState({ name: '', pin: '', role: 'member' }), [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const [tick, setTick] = useState(0), repo = useRepo(tick), [url, setUrl] = useState(''), [rmsg, setRmsg] = useState<{ text: string; bad: boolean } | null>(null)
  const saveRepo = async (e: React.FormEvent) => {
    e.preventDefault(); setRmsg(null)
    const r = await api<{ repoUrl: string }>('/team/repo', { method: 'POST', body: { url } })
    if (r.ok) { setRmsg({ text: 'Repo linked. It is shown as a link only; Aurora does not use it to merge or push.', bad: false }); setUrl(''); setTick(t => t + 1) } else setRmsg({ text: r.message, bad: true })
  }
  const load = () => api<{ members: M[] }>('/team').then(r => { if (r.ok) setMembers(r.data.members) })
  useEffect(() => { load() }, [s?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null)
    const r = await api<{ member: M }>('/team/member', { method: 'POST', body: f })
    if (r.ok) { setMsg({ text: `Added ${r.data.member.name}. Tell them the team name, their name and their PIN.`, bad: false }); setF({ name: '', pin: '', role: 'member' }); load() } else setMsg({ text: r.message, bad: true })
  }
  if (!s || s.role !== 'admin' || s.demo) return <div className="panel" style={{ padding: 20 }}>Only a team admin can open this page.</div>
  return (<>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 16px', alignItems: 'center' }}><h1 className="h1">Team</h1><span className="pill">{s.project}</span><span className="cap">{members.length} {members.length === 1 ? 'person' : 'people'}</span><RepoLink info={repo} /></div>
    <div className="cols">
      <section className="panel grow" aria-label="Members"><div className="ph"><strong>Members</strong></div>
        <div className="scroll">{members.map((m, i) => <div key={m.name} className="row" style={i === 0 ? { borderTop: 0 } : undefined}><span className="av">{m.name.slice(0, 2).toUpperCase()}</span><span style={{ flex: 1 }}>{m.name}</span><span className="pill">{m.role}</span></div>)}</div></section>
      <section className="panel" aria-label="Project repo" style={{ alignSelf: 'start' }}><div className="ph"><strong>Project repo</strong></div>
        <form onSubmit={saveRepo} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div><label htmlFor="tm-repo" className="cap" style={{ display: 'block', marginBottom: 6 }}>GitHub address (https://github.com/owner/repo)</label><input id="tm-repo" className="in" value={url} onChange={e => setUrl(e.target.value)} autoComplete="off" spellCheck={false} placeholder="https://github.com/owner/repo" /></div>
          {rmsg && <div role={rmsg.bad ? 'alert' : 'status'} style={{ color: rmsg.bad ? 'var(--warn)' : 'var(--atext)' }}>{rmsg.text}</div>}
          <div><button className="btn p" type="submit" disabled={!url}>{repo?.repoUrl ? 'Change repo link' : 'Link repo'}</button></div>
        </form></section>
      <section className="panel" aria-label="Add a person" style={{ alignSelf: 'start' }}><div className="ph"><strong>Add a person</strong></div>
        <form onSubmit={add} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div><label htmlFor="tm-n" className="cap" style={{ display: 'block', marginBottom: 6 }}>Name</label><input id="tm-n" className="in" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} autoComplete="off" /></div>
          <div><label htmlFor="tm-k" className="cap" style={{ display: 'block', marginBottom: 6 }}>PIN (at least 6 characters)</label><input id="tm-k" className="in" type="password" value={f.pin} onChange={e => setF({ ...f, pin: e.target.value })} autoComplete="new-password" /></div>
          <div><label htmlFor="tm-r" className="cap" style={{ display: 'block', marginBottom: 6 }}>Role</label><select id="tm-r" className="in" value={f.role} onChange={e => setF({ ...f, role: e.target.value })}><option value="member">Member</option><option value="admin">Admin</option></select></div>
          {msg && <div role={msg.bad ? 'alert' : 'status'} style={{ color: msg.bad ? 'var(--warn)' : 'var(--atext)' }}>{msg.text}</div>}
          <div><button className="btn p" type="submit" disabled={!f.name || f.pin.length < 6}>Add person</button></div>
        </form></section>
    </div>
  </>)
}
