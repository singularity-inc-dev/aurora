import { useEffect, useState } from 'react'
import { api } from '../api'
import { useSession } from '../auth'
import { RepoLink, useRepo } from '../components/RepoLink'
import { GithubConnect, PersonForm, RepoForm } from '../components/SetupForms'

type M = { name: string; role: 'admin' | 'member'; agentTool: 'hardy' | 'own' | null }
/** Admin only: who is in the team, link the repo, add a person with a name, a PIN and an agent tool. PINs are never shown or returned. */
export default function Team() {
  const s = useSession()
  const [members, setMembers] = useState<M[] | null>(null), [tick, setTick] = useState(0), repo = useRepo(tick)
  const load = () => api<{ members: M[] }>('/team').then(r => { if (r.ok) setMembers(r.data.members) })
  useEffect(() => { load() }, [s?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!s || s.role !== 'admin') return <div className="panel" style={{ padding: 20 }}>Only a team admin can open this page.</div>
  return (<>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 16px', alignItems: 'center' }}><h1 className="h1">Team</h1><span className="pill">{s.project}</span><span className="cap">{members?.length ?? 0} {members?.length === 1 ? 'person' : 'people'}</span><RepoLink info={repo} /></div>
    <div className="cols">
      <section className="panel grow" aria-label="Members"><div className="ph"><strong>Members</strong></div>
        <div className="scroll">{(members ?? []).map((m, i) => <div key={m.name} className="row" style={i === 0 ? { borderTop: 0 } : undefined}><span className="av">{m.name.slice(0, 2).toUpperCase()}</span><span style={{ flex: 1 }}>{m.name}{m.agentTool && <span className="cap"> · {m.agentTool === 'own' ? 'own agent' : 'Hardy’s agent'}</span>}</span><span className="pill">{m.role}</span></div>)}
          {members && members.length === 1 && <div className="cap" style={{ padding: 18 }}>It is just you so far. Add a teammate on the right: they sign in with the team name, their name and the PIN you set.</div>}</div></section>
      <section className="panel" aria-label="Project repo" style={{ alignSelf: 'start' }}><div className="ph"><strong>Project repo</strong></div><RepoForm onLinked={() => setTick(t => t + 1)} /><GithubConnect /></section>
      <section className="panel" aria-label="Add a person" style={{ alignSelf: 'start' }}><div className="ph"><strong>Add a person</strong></div><PersonForm onDone={load} /></section>
    </div>
  </>)
}
