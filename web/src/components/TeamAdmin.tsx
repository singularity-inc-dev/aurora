import { useEffect, useState } from 'react'
import { api } from '../api'
import { plain, refreshMe, useMe } from '../account'
import { CHANGED_EVENT } from '../onboarding'
import { Dropdown, MenuButton } from './Dropdown'
import { Note } from './SetupForms'

export type Member = { id: string; name: string; role: 'admin' | 'member'; agentTool: 'hardy' | 'own' | null; email: string | null; emailVerified: boolean }
const TOOLS = [{ value: 'hardy', label: 'Hardy’s built-in agent' }, { value: 'own', label: 'Their own agent' }]
const changed = () => window.dispatchEvent(new Event(CHANGED_EVENT))
const Cap = ({ id, children }: { id: string; children: React.ReactNode }) => <label htmlFor={id} className="cap" style={{ display: 'block', marginBottom: 6 }}>{children}</label>

/** Asks for the code that was emailed (and optionally the PIN), then calls `confirm`. Shared by role changes and the admin hand-over. */
function CodeStep({ sentTo, withPin, label, onConfirm, onCancel }: { sentTo: string; withPin?: boolean; label: string; onConfirm: (code: string, pin: string) => Promise<string | null>; onCancel: () => void }) {
  const [code, setCode] = useState(''), [pin, setPin] = useState(''), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const go = async (e: React.FormEvent) => { e.preventDefault(); setErr(null); setBusy(true); const m = await onConfirm(code, pin); setBusy(false); if (m) setErr(m) }
  return (
    <form onSubmit={go} aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 18, borderTop: '1px solid var(--line)' }}>
      <div className="cap">We sent a 6-digit code to {sentTo}. It works once and ends in 10 minutes.</div>
      <div><Cap id="ca-code">Code</Cap><input id="ca-code" className="in" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></div>
      {withPin && <div><Cap id="ca-pin">Your PIN</Cap><input id="ca-pin" className="in" type="password" autoComplete="current-password" value={pin} onChange={e => setPin(e.target.value)} /></div>}
      {err && <Note kind="err">{err}</Note>}
      <div style={{ display: 'flex', gap: 8 }}><button className="btn p" type="submit" disabled={busy || code.length !== 6 || (withPin && !pin)}>{busy ? 'Checking…' : 'Confirm'}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
    </form>)
}

/** The members list with the admin's controls: agent tool, role (confirmed with an emailed code), remove (after a confirmation). */
export function MembersPanel({ members, reload }: { members: Member[] | null; reload: () => void }) {
  const me = useMe()
  const [pending, setPending] = useState<{ member: Member; role: 'admin' | 'member'; challengeId: string; sentTo: string } | null>(null)
  const [confirmRemove, setConfirmRemove] = useState<Member | null>(null), [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const setTool = async (m: Member, agentTool: string) => { setMsg(null); const r = await api('/team/member-tool', { method: 'POST', body: { memberId: m.id, agentTool } }); if (r.ok) reload(); else setMsg({ kind: 'err', text: plain(r) }) }
  const startRole = async (m: Member, role: 'admin' | 'member') => {
    setMsg(null)
    const r = await api<{ challengeId: string; sentTo: string }>('/team/role-start', { method: 'POST', body: { memberId: m.id, role } })
    if (r.ok) setPending({ member: m, role, challengeId: r.data.challengeId, sentTo: r.data.sentTo }); else setMsg({ kind: 'err', text: plain(r) })
  }
  const remove = async (m: Member) => { setMsg(null); const r = await api('/team/member-remove', { method: 'POST', body: { memberId: m.id } }); setConfirmRemove(null); if (r.ok) { setMsg({ kind: 'ok', text: `${m.name} was removed. Their session ended.` }); reload(); changed() } else setMsg({ kind: 'err', text: plain(r) }) }
  return (
    <section className="panel" aria-label="Members"><div className="ph"><strong>Members</strong></div>
      <div className="scroll">{(members ?? []).map((m, i) => (
        <div key={m.id} className="row member-row" style={i === 0 ? { borderTop: 0 } : undefined}>
          <span className="av">{m.name.slice(0, 2).toUpperCase()}</span>
          <span style={{ flex: '1 1 160px', minWidth: 0 }}>{m.name}<span className="cap" style={{ display: 'block', overflowWrap: 'anywhere' }}>{m.email ?? 'no email yet'} · <span className={m.emailVerified ? 'vbadge ok' : 'vbadge'}>{m.emailVerified ? '✓ verified' : 'not verified'}</span></span></span>
          <span style={{ width: 190 }}><Dropdown label={`Agent tool for ${m.name}`} value={m.agentTool ?? ''} placeholder="Not chosen" onChange={v => setTool(m, v)} options={TOOLS} /></span>
          <span className="pill">{m.role}</span>
          {m.name !== me?.name && <MenuButton label={`Actions for ${m.name}`} className="chip" align="right" actions={[
            m.role === 'member' ? { key: 'make-admin', label: 'Make admin', onSelect: () => startRole(m, 'admin') } : { key: 'make-member', label: 'Make member', onSelect: () => startRole(m, 'member') },
            { key: 'remove', label: 'Remove from team', danger: true, onSelect: () => setConfirmRemove(m) }]}>⋯<span className="sr"> Actions for {m.name}</span></MenuButton>}
        </div>))}
        {members && members.length === 1 && <div className="cap" style={{ padding: 18 }}>It is just you so far. Invite a teammate: they get a link to set their own name and PIN.</div>}</div>
      {confirmRemove && <div role="alertdialog" aria-label={`Remove ${confirmRemove.name}`} style={{ padding: 18, borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>Remove <strong>{confirmRemove.name}</strong> from the team? They are signed out at once and cannot sign in again unless you invite them. Their past work and ledger entries stay.</div>
        <div style={{ display: 'flex', gap: 8 }}><button className="btn p" onClick={() => remove(confirmRemove)}>Remove {confirmRemove.name}</button><button className="btn" onClick={() => setConfirmRemove(null)}>Keep</button></div></div>}
      {pending && <CodeStep sentTo={pending.sentTo} label={`Confirm: make ${pending.member.name} ${pending.role === 'admin' ? 'an admin' : 'a member'}`}
        onCancel={() => setPending(null)}
        onConfirm={async code => {
          const r = await api('/team/role-confirm', { method: 'POST', body: { challengeId: pending.challengeId, code } })
          if (!r.ok) return plain(r)
          setMsg({ kind: 'ok', text: `${pending.member.name} is now ${pending.role === 'admin' ? 'an admin' : 'a member'}.` }); setPending(null); reload(); refreshMe(); changed(); return null
        }} />}
      {msg && <div style={{ padding: 18, borderTop: '1px solid var(--line)' }}><Note kind={msg.kind}>{msg.text}</Note></div>}
    </section>)
}

type Out = { id: string; to: string; expiresAt: string }
/** Hand the admin role to someone else: pick a member with a verified email, confirm with an emailed code and your PIN; they accept in the app. */
export function TransferPanel({ members }: { members: Member[] | null }) {
  const me = useMe()
  const [to, setTo] = useState(''), [step, setStep] = useState<{ challengeId: string; sentTo: string; to: string } | null>(null)
  const [out, setOut] = useState<Out | null>(null), [msg, setMsg] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null), [busy, setBusy] = useState(false)
  const load = () => api<{ outgoing: Out[] }>('/team?action=transfer').then(r => { if (r.ok) setOut(r.data.outgoing[0] ?? null) })
  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const others = (members ?? []).filter(m => m.name !== me?.name)
  const options = others.map(m => ({ value: m.id, label: m.name, hint: m.emailVerified ? undefined : 'email not verified', disabled: !m.emailVerified }))
  const start = async () => {
    setMsg(null); setBusy(true)
    const r = await api<{ challengeId: string; sentTo: string; to: string }>('/team/transfer-start', { method: 'POST', body: { to } })
    setBusy(false)
    if (r.ok) setStep(r.data); else setMsg({ kind: 'err', text: plain(r) })
  }
  const cancel = async () => { if (!out) return; const r = await api('/team/transfer-cancel', { method: 'POST', body: { id: out.id } }); if (r.ok) { setOut(null); setMsg({ kind: 'info', text: 'The offer was cancelled.' }) } else setMsg({ kind: 'err', text: plain(r) }) }
  return (
    <section className="panel" aria-label="Hand over the admin role" style={{ alignSelf: 'start' }}><div className="ph"><strong>Hand over the admin role</strong></div>
      <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {out ? <>
          <Note kind="info">Waiting for {out.to} to accept. The offer ends {new Date(out.expiresAt).toLocaleString()}. Nothing changes until they accept.</Note>
          <div><button className="btn" onClick={cancel}>Cancel the offer</button></div></> : !me?.emailVerified ? <Note kind="info">Verify your own email first. The code for this goes to it.</Note> : !others.length ? <Note kind="info">Invite someone first. The new admin must be in the team.</Note> : <>
          <div className="cap">You choose someone with a verified email. We email you a code; you enter it and your PIN; then they accept in the app. After that you become a member.</div>
          <div><Cap id="tp-to">New admin</Cap><Dropdown id="tp-to" label="New admin" value={to} onChange={setTo} placeholder="Choose a person" options={options} /></div>
          {!step && <div><button className="btn p" onClick={start} disabled={!to || busy}>{busy ? 'Sending code…' : 'Send me a code'}</button></div>}</>}
        {msg && <Note kind={msg.kind}>{msg.text}</Note>}
      </div>
      {step && <CodeStep sentTo={step.sentTo} withPin label={`Confirm handing the admin role to ${step.to}`} onCancel={() => setStep(null)}
        onConfirm={async (code, pin) => {
          const r = await api('/team/transfer-confirm', { method: 'POST', body: { challengeId: step.challengeId, code, pin } })
          if (!r.ok) return plain(r)
          setStep(null); setTo(''); setMsg({ kind: 'ok', text: `Offer sent to ${step.to}. They have 48 hours to accept.` }); load(); return null
        }} />}
    </section>)
}
