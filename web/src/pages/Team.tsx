import { useEffect, useState } from 'react'
import { api } from '../api'
import { useSession } from '../auth'
import { InviteForm, InviteList, MailPanel } from '../components/Account'
import { RepoLink, useRepo } from '../components/RepoLink'
import { GithubConnect, RepoForm } from '../components/SetupForms'
import { MembersPanel, TransferPanel, type Member } from '../components/TeamAdmin'
import { CHANGED_EVENT } from '../onboarding'

/** Admin only: who is in the team and their controls, invite people, link the repo, hand over the admin role. Addresses are shown to admins only; PINs are never shown or returned. */
export default function Team() {
  const s = useSession()
  const [members, setMembers] = useState<Member[] | null>(null), [tick, setTick] = useState(0), repo = useRepo(tick)
  const load = () => api<{ members: Member[] }>('/team').then(r => { if (r.ok) setMembers(r.data.members) })
  useEffect(() => { load(); window.addEventListener(CHANGED_EVENT, load); return () => window.removeEventListener(CHANGED_EVENT, load) }, [s?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!s || s.role !== 'admin') return <div className="panel" style={{ padding: 20 }}>Only a team admin can open this page.</div>
  return (<>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 16px', alignItems: 'center' }}><h1 className="h1">Team</h1><span className="pill">{s.project}</span><span className="cap">{members?.length ?? 0} {members?.length === 1 ? 'person' : 'people'}</span><RepoLink info={repo} /></div>
    <div className="cols">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, flex: '2 1 420px', minWidth: 0 }}>
        <MembersPanel members={members} reload={load} />
        <InviteList />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, flex: '1 1 320px', minWidth: 0 }}>
        <section className="panel" aria-label="Invite a person"><div className="ph"><strong>Invite a person</strong></div><InviteForm onDone={load} /></section>
        <section className="panel" aria-label="Project repo"><div className="ph"><strong>Project repo</strong></div><RepoForm onLinked={() => setTick(t => t + 1)} /><GithubConnect /></section>
        <MailPanel />
        <TransferPanel members={members} />
      </div>
    </div>
  </>)
}
