import { useEffect, useState } from 'react'
import { api } from '../api'
import { CHANGED_EVENT } from '../onboarding'
import { useRepo } from './RepoLink'
import { Dropdown } from './Dropdown'
import { parseRepoInput } from '../../api/_lib/repo'

const note = (m: { text: string; bad: boolean } | null) => m && <div role={m.bad ? 'alert' : 'status'} style={{ color: m.bad ? 'var(--warn)' : 'var(--atext)' }}>{m.text}</div>
const changed = () => window.dispatchEvent(new Event(CHANGED_EVENT))

const slugOf = (url: string | null | undefined) => (url ? url.replace('https://github.com/', '') : null)

/** The three kinds of message, never mixed: grey information, green only for something that really happened, red for a problem. */
export function Note({ kind, children }: { kind: 'info' | 'ok' | 'err'; children: React.ReactNode }) {
  return <div className={`note ${kind}`} data-kind={kind} role={kind === 'err' ? 'alert' : kind === 'ok' ? 'status' : 'note'}>{kind === 'ok' && <span aria-hidden="true">✓ </span>}{children}</div>
}

/**
 * Link the team's GitHub repo, once. Any repo, no approval. Green only after the server has saved it ("Linked: owner/repo");
 * the value stays in the box; errors are red with the plain reason. The server is the judge of the address; the same rules run
 * here first so a typo is caught without a round trip.
 */
export function RepoForm({ onLinked }: { onLinked?: (slug: string) => void }) {
  const info = useRepo()
  const [url, setUrl] = useState(''), [dirty, setDirty] = useState(false), [saved, setSaved] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const current = saved ?? slugOf(info?.repoUrl)
  useEffect(() => { if (!dirty && current) setUrl(current) }, [current, dirty])
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null)
    const p = parseRepoInput(url)
    if (!p.ok) { setErr(p.message); return }
    setBusy(true)
    const r = await api<{ repoUrl: string; slug: string }>('/team/repo', { method: 'POST', body: { url } })
    setBusy(false)
    if (!r.ok) { setErr(r.down ? 'The server could not be reached, so nothing was saved. Check your connection and try again.' : r.message); return }
    setSaved(r.data.slug); setUrl(r.data.slug); setDirty(false)
    changed(); onLinked?.(r.data.slug)
  }
  return (
    <form onSubmit={save} aria-label="Link repo" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div><label htmlFor="rf-url" className="cap" style={{ display: 'block', marginBottom: 6 }}>GitHub repo (owner/repo or the GitHub address)</label>
        <input id="rf-url" className="in" value={url} onChange={e => { setUrl(e.target.value); setDirty(true); setErr(null) }} autoComplete="off" spellCheck={false} placeholder="owner/repo" aria-invalid={err ? true : undefined} aria-describedby={err ? 'rf-err' : undefined} /></div>
      {err && <div id="rf-err"><Note kind="err">{err}</Note></div>}
      {current && !err && <Note kind="ok">Linked: {current}</Note>}
      <div><button className="btn p" type="submit" disabled={!url.trim() || busy} aria-busy={busy}>{busy ? 'Linking…' : current ? 'Change repo' : 'Link repo'}</button></div>
    </form>)
}

/**
 * Connect the Aurora GitHub App so Approve can merge for real into the linked repo.
 *  - mode "action" (setup steps): only the button, and only when it can work. No explanation, no status.
 *  - mode "status" (the Team page): one status row. Connected, or the button, or one calm line when the server has no App.
 */
export function GithubConnect({ mode = 'status' }: { mode?: 'action' | 'status' }) {
  const info = useRepo()
  const [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false)
  if (!info?.repoUrl) return null
  const go = async () => {
    setErr(null); setBusy(true)
    const r = await api<{ url: string }>('/team/github-connect', { method: 'POST', body: {} })
    if (!r.ok) { setBusy(false); setErr(r.down ? 'The server could not be reached. Try again in a moment.' : r.message); return }
    window.location.assign(r.data.url)
  }
  const button = <button className="btn" type="button" onClick={go} disabled={busy} aria-busy={busy}>{busy ? 'Opening GitHub…' : 'Connect GitHub for real merges'}</button>
  if (mode === 'action') return info.github.appOn && !info.github.connected ? <div style={{ padding: '0 18px' }}>{err && <Note kind="err">{err}</Note>}<div>{button}</div></div> : null
  return (
    <div className="status-row" aria-label="Real merges" style={{ padding: '0 18px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      {info.github.connected ? <Note kind="ok">GitHub connected: Approve merges for real into {slugOf(info.repoUrl)}.</Note>
        : !info.github.appOn ? <Note kind="info">Real merges are not switched on for this Aurora server yet. Approvals are recorded in the ledger only.</Note>
        : <><Note kind="info">GitHub is not connected. Approvals are recorded in the ledger only.</Note>{err && <Note kind="err">{err}</Note>}<div>{button}</div></>}
    </div>)
}

/** Add a teammate with a PIN and say which agent tool they use. Real: creates the account. PINs are never shown or returned. */
export function PersonForm({ onDone }: { onDone?: () => void }) {
  const [f, setF] = useState({ name: '', pin: '', role: 'member', agentTool: 'hardy' }), [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null), [busy, setBusy] = useState(false)
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null); setBusy(true)
    const r = await api<{ member: { name: string } }>('/team/member', { method: 'POST', body: f })
    setBusy(false)
    if (r.ok) { setMsg({ text: `Added ${r.data.member.name}. Tell them the team name, their name and their PIN.`, bad: false }); setF({ name: '', pin: '', role: 'member', agentTool: 'hardy' }); changed(); onDone?.() }
    else setMsg({ text: r.down ? 'The server is not reachable. Try again in a moment.' : r.message, bad: true })
  }
  const field = (id: string, label: string, el: React.ReactNode, hint?: string) => <div><label htmlFor={id} className="cap" style={{ display: 'block', marginBottom: 6 }}>{label}</label>{el}{hint && <div className="cap" style={{ marginTop: 4 }}>{hint}</div>}</div>
  return (
    <form onSubmit={add} aria-label="Add a person" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {field('pf-n', 'Name', <input id="pf-n" className="in" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} autoComplete="off" />, 'Letters, numbers, - or _')}
      {field('pf-k', 'PIN (at least 6 characters)', <input id="pf-k" className="in" type="password" value={f.pin} onChange={e => setF({ ...f, pin: e.target.value })} autoComplete="new-password" />)}
      {field('pf-r', 'Role', <Dropdown id="pf-r" label="Role" value={f.role} onChange={v => setF({ ...f, role: v })} options={[{ value: 'member', label: 'Member' }, { value: 'admin', label: 'Admin' }]} />)}
      {field('pf-a', 'Their agent tool', <Dropdown id="pf-a" label="Their agent tool" value={f.agentTool} onChange={v => setF({ ...f, agentTool: v })} options={[{ value: 'hardy', label: 'Hardy’s built-in agent' }, { value: 'own', label: 'Their own agent (on their machine)' }]} />, 'This is what their Handover screen starts with. They can change it each time.')}
      {note(msg)}
      <div><button className="btn p" type="submit" disabled={!f.name || f.pin.length < 6 || busy}>Add person</button></div>
    </form>)
}
