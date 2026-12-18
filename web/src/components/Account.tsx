import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { EMAIL_OFF, hasPendingChallenge, plain, refreshMe, takePendingChallenge, useMe } from '../account'
import { CHANGED_EVENT } from '../onboarding'
import { Dropdown } from './Dropdown'
import { Note } from './SetupForms'

const Label = ({ id, children, hint }: { id: string; children: React.ReactNode; hint?: string }) => <label htmlFor={id} className="cap" style={{ display: 'block', marginBottom: 6 }}>{children}{hint && <span style={{ fontWeight: 400 }}> · {hint}</span>}</label>
const changed = () => window.dispatchEvent(new Event(CHANGED_EVENT))

/**
 * Add and verify an email address: send a code, type it. Used on the first setup step, in the notice for older accounts, and wherever a code is asked for.
 * If the server has no email provider it says so, once, and no Send code button is offered.
 */
export function VerifyEmail({ onDone }: { onDone?: () => void }) {
  const me = useMe()
  const [email, setEmail] = useState(''), [challenge, setChallenge] = useState<{ id: string; to?: string } | null>(null)
  const [code, setCode] = useState(''), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), [done, setDone] = useState(false)
  useEffect(() => { const p = takePendingChallenge(); if (p) setChallenge({ id: p.challengeId, to: p.sentTo }) }, [])
  useEffect(() => { if (me?.email && !email) setEmail(me.email) }, [me?.email]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!me) return null
  if (me.emailVerified || done) return <Note kind="ok">Email verified{me.email ? `: ${me.email}` : ''}</Note>
  if (!me.mailOn) return <Note kind="info">{EMAIL_OFF} You can carry on without it.</Note>
  const send = async () => {
    setErr(null); setBusy(true)
    const r = await api<{ challengeId?: string; sentTo?: string; alreadyVerified?: boolean }>('/team/email-send', { method: 'POST', body: email && email !== me.email ? { email } : {} })
    setBusy(false)
    if (!r.ok) { setErr(plain(r)); return }
    if (r.data.alreadyVerified) { refreshMe(); return }
    setChallenge({ id: r.data.challengeId!, to: r.data.sentTo }); setCode('')
  }
  const verify = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true)
    const r = await api('/team/email-verify', { method: 'POST', body: { challengeId: challenge!.id, code } })
    setBusy(false)
    if (!r.ok) { setErr(plain(r)); return }
    setDone(true); refreshMe(); changed(); onDone?.()
  }
  return (
    <form onSubmit={verify} aria-label="Verify email" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div><Label id="ve-email">Email address</Label>
        <input id="ve-email" className="in" type="email" value={email} onChange={e => { setEmail(e.target.value); setChallenge(null) }} autoComplete="email" placeholder="you@example.com" /></div>
      {!challenge && <div><button type="button" className="btn p" onClick={send} disabled={busy || !email.includes('@')}>{busy ? 'Sending…' : 'Send code'}</button></div>}
      {challenge && <>
        <div><Label id="ve-code" hint={challenge.to ? `sent to ${challenge.to}` : undefined}>6-digit code</Label>
          <input id="ve-code" className="in" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="btn p" type="submit" disabled={busy || code.length !== 6}>Verify</button><button type="button" className="btn" onClick={send} disabled={busy}>Send a new code</button></div></>}
      {err && <Note kind="err">{err}</Note>}
    </form>)
}

const HIDE_KEY = 'aurora-hide-verify'
const hiddenNow = () => { try { return sessionStorage.getItem(HIDE_KEY) === '1' } catch { return false } }
/**
 * A slim notice, shown only when the server can send email AND this person's address is missing or not verified, and only on Cockpit and Team.
 * Hide is remembered for the session (this tab). With email off there is nothing to verify with, so nothing is shown.
 */
export function EmailNotice({ tab }: { tab: string | null }) {
  const me = useMe(), [open, setOpen] = useState(hasPendingChallenge), [thanks, setThanks] = useState(false), [hidden, setHidden] = useState(hiddenNow)
  useEffect(() => { if (!thanks) return; const t = setTimeout(() => setThanks(false), 5000); return () => clearTimeout(t) }, [thanks])
  if (tab !== 'Cockpit' && tab !== 'Team') return null
  if (thanks) return <div className="notice" role="status"><Note kind="ok">Email verified</Note></div>
  if (!me || !me.mailOn || me.emailVerified || hidden) return null
  const hide = () => { try { sessionStorage.setItem(HIDE_KEY, '1') } catch { /* private mode: hidden until the page is reloaded */ } setHidden(true) }
  return (
    <div className="notice" role="region" aria-label="Verify your email">
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong>{me.email ? 'Verify your email' : 'Add and verify your email'}</strong>
        <span className="cap">{me.email ? 'Not verified yet.' : 'Your account has no email yet.'} It lets you reset a forgotten PIN and confirm admin changes.</span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <button className="btn" onClick={() => setOpen(o => !o)} aria-expanded={open}>{open ? 'Close' : me.email ? 'Verify' : 'Add email'}</button>
          <button className="btn" onClick={hide}>Hide</button>
        </span>
      </div>
      {open && <div style={{ marginTop: 12, maxWidth: 420 }}><VerifyEmail onDone={() => { setOpen(false); setThanks(true) }} /></div>}
    </div>)
}

type Transfer = { id: string; from: string; to: string; expiresAt: string }
/** "X wants to make you admin": shown on every page for the person who was offered the role. */
export function TransferBanner() {
  const [t, setT] = useState<Transfer | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const me = useMe()
  useEffect(() => { let on = true; if (me) api<{ incoming: Transfer[] }>('/team?action=transfer').then(r => { if (on && r.ok) setT(r.data.incoming[0] ?? null) }); return () => { on = false } }, [me?.name, me?.role]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const h = () => api<{ incoming: Transfer[] }>('/team?action=transfer').then(r => { if (r.ok) setT(r.data.incoming[0] ?? null) }); window.addEventListener('aurora:tick', h); return () => window.removeEventListener('aurora:tick', h) }, [])
  if (!t) return null
  const answer = async (accept: boolean) => {
    setErr(null); setBusy(true)
    const r = await api('/team/transfer-respond', { method: 'POST', body: { id: t.id, accept } })
    setBusy(false)
    if (!r.ok) { setErr(plain(r)); if (r.code === 'expired' || r.code === 'transfer_void' || r.code === 'not_found') setT(null); return }
    setT(null); refreshMe(); changed()
  }
  return (
    <div className="notice" role="region" aria-label="Admin role offered">
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong>{t.from} wants to make you admin</strong>
        <span className="cap">You become admin and {t.from} becomes a member. Ends {new Date(t.expiresAt).toLocaleString()}.</span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}><button className="btn p" disabled={busy} onClick={() => answer(true)}>Accept</button><button className="btn" disabled={busy} onClick={() => answer(false)}>Decline</button></span>
      </div>
      {err && <div style={{ marginTop: 8 }}><Note kind="err">{err}</Note></div>}
    </div>)
}

export type Invite = { id: string; name: string; email: string; role: 'admin' | 'member'; emailed: boolean; expiresAt: string; link: string | null }

/** A read-only box with a link and a Copy button that says "Copied". */
function LinkBox({ link, label }: { link: string; label: string }) {
  const [copied, setCopied] = useState(false), ref = useRef<HTMLInputElement>(null)
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true) }
    catch { ref.current?.select(); try { setCopied(document.execCommand('copy')) } catch { setCopied(false) } }   // older browsers: select it so Ctrl+C works
  }
  return <div style={{ display: 'flex', gap: 8 }}><input ref={ref} className="in" readOnly value={link} aria-label={label} onFocus={e => e.currentTarget.select()} /><button type="button" className="btn" style={{ whiteSpace: 'nowrap', flexShrink: 0 }} onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button></div>
}

/** Admin: invite a person by email. Aurora sends a single-use link (7 days, that address only) and always shows the link, so it can be copied too. */
export function InviteForm({ onDone }: { onDone?: () => void }) {
  const [f, setF] = useState({ name: '', email: '', role: 'member' })
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null), [link, setLink] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const result = useRef<HTMLDivElement>(null)
  useEffect(() => { if (link || msg) result.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }) }, [link, msg])
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null); setLink(null); setBusy(true)
    const sentTo = f.email
    const r = await api<{ emailed: boolean; link?: string; reasonText?: string; reason?: string }>('/team/invite-create', { method: 'POST', body: f })
    setBusy(false)
    if (!r.ok) { setMsg({ kind: 'err', text: plain(r) }); return }
    setLink(r.data.link ?? null)
    if (r.data.emailed) setMsg({ kind: 'ok', text: `Invite sent to ${sentTo}. You can also copy the link.` })
    else if (r.data.reason === 'email_off') setMsg({ kind: 'info', text: `${EMAIL_OFF} Copy the link and send it to them yourself.` })
    else setMsg({ kind: 'err', text: `Email could not be sent: ${r.data.reasonText ?? 'the mail provider refused it'}. Copy the link instead.` })
    setF({ name: '', email: '', role: 'member' }); changed(); onDone?.()
  }
  const field = (id: string, label: string, el: React.ReactNode, hint?: string) => <div><Label id={id}>{label}</Label>{el}{hint && <div className="cap" style={{ marginTop: 4 }}>{hint}</div>}</div>
  return (<>
    <form onSubmit={add} aria-label="Invite a person" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {field('pf-n', 'Name', <input id="pf-n" className="in" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} autoComplete="off" />, 'Letters, numbers, - or _')}
      {field('pf-e', 'Email', <input id="pf-e" className="in" type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} autoComplete="off" />)}
      {field('pf-r', 'Role', <Dropdown id="pf-r" label="Role" value={f.role} onChange={v => setF({ ...f, role: v })} options={[{ value: 'member', label: 'Member' }, { value: 'admin', label: 'Admin' }]} />)}
      <div><button className="btn p" type="submit" disabled={!f.name || !f.email || busy}>{busy ? 'Inviting…' : 'Send invite'}</button></div>
    </form>
    <div ref={result} aria-live="polite" style={msg || link ? { padding: '0 18px 18px', display: 'flex', flexDirection: 'column', gap: 12 } : undefined}>
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}
      {link && <><LinkBox link={link} label="Invite link" /><div className="cap">The link works once, for that address only, for 7 days.</div></>}
    </div>
  </>)
}

function CopyButton({ link, name }: { link: string; name: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 4000) } catch { setCopied(false) } }
  return <button className="btn" style={{ whiteSpace: 'nowrap' }} onClick={copy} aria-label={`Copy the invite link for ${name}`}>{copied ? 'Copied' : 'Copy link'}</button>
}

/** Open invites, each with Copy link and Revoke. */
export function InviteList({ reloadKey = 0 }: { reloadKey?: number }) {
  const [list, setList] = useState<Invite[] | null>(null), [err, setErr] = useState<string | null>(null)
  const load = () => api<{ invites: Invite[] }>('/team?action=invites').then(r => { if (r.ok) setList(r.data.invites) })
  useEffect(() => { load(); window.addEventListener(CHANGED_EVENT, load); return () => window.removeEventListener(CHANGED_EVENT, load) }, [reloadKey]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!list || !list.length) return null
  const revoke = async (id: string) => { setErr(null); const r = await api('/team/invite-revoke', { method: 'POST', body: { id } }); if (r.ok) { changed(); load() } else setErr(plain(r)) }
  return (
    <section className="panel" aria-label="Open invites"><div className="ph"><strong>Open invites</strong></div>
      {list.map((i, n) => <div key={i.id} className="row" style={{ flexWrap: 'wrap', ...(n === 0 ? { borderTop: 0 } : {}) }}><span style={{ flex: '1 1 200px', minWidth: 0, overflowWrap: 'anywhere' }}>{i.name}<span className="cap"> · {i.email} · {i.role} · ends {new Date(i.expiresAt).toLocaleDateString()}</span></span><span style={{ display: 'flex', gap: 8 }}>{i.link ? <CopyButton link={i.link} name={i.name} /> : <span className="cap" title="Made before links could be shown again">link not available</span>}<button className="btn" onClick={() => revoke(i.id)} aria-label={`Revoke the invite for ${i.name}`}>Revoke</button></span></div>)}
      {err && <div style={{ padding: 12 }}><Note kind="err">{err}</Note></div>}
    </section>)
}

type MailInfo = { state: 'off' | 'working' | 'untested' | 'failing'; text?: string; provider: 'resend' | 'smtp' | null }
/** Admin: is email working, and a button that sends a test message to the admin's own address. */
export function MailPanel() {
  const me = useMe(), [info, setInfo] = useState<MailInfo | null>(null), [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null), [busy, setBusy] = useState(false)
  const load = () => api<MailInfo>('/team?action=mail-status').then(r => { if (r.ok) setInfo(r.data) })
  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const test = async () => {
    setMsg(null); setBusy(true)
    const r = await api<{ sentTo: string }>('/team/mail-test', { method: 'POST', body: {} })
    setBusy(false)
    if (r.ok) setMsg({ kind: 'ok', text: `Test email sent to ${r.data.sentTo}. Check that inbox (and spam).` }); else setMsg({ kind: 'err', text: plain(r) })
    load()
  }
  const status = !info ? 'Checking…' : info.state === 'off' ? 'Not set up' : info.state === 'working' ? 'Working' : info.state === 'untested' ? 'Set up, not tested yet' : `Failing: ${info.text}`
  const off = info?.state === 'off'
  return (
    <section className="panel" aria-label="Email"><div className="ph"><strong>Email</strong>{info && <span className={'vbadge' + (info.state === 'working' ? ' ok' : '')} style={{ marginLeft: 'auto' }}>{status}</span>}</div>
      <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {off && <div className="cap">{EMAIL_OFF}</div>}
        {info?.state === 'failing' && <Note kind="err">{status}</Note>}
        {msg && <Note kind={msg.kind}>{msg.text}</Note>}
        <div><button className="btn" onClick={test} disabled={busy || off || !me?.email}>{busy ? 'Sending…' : 'Send a test email to me'}</button>{me && !me.email && !off && <span className="cap"> Add your email first.</span>}</div>
      </div>
    </section>)
}
