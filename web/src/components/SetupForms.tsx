import { useState } from 'react'
import { api } from '../api'
import { CHANGED_EVENT } from '../onboarding'

const note = (m: { text: string; bad: boolean } | null) => m && <div role={m.bad ? 'alert' : 'status'} style={{ color: m.bad ? 'var(--warn)' : 'var(--atext)' }}>{m.text}</div>
const changed = () => window.dispatchEvent(new Event(CHANGED_EVENT))

/** Link the team's GitHub repo. Real: it is saved on the team and written to the ledger. */
export function RepoForm({ linked, onDone }: { linked: boolean; onDone?: () => void }) {
  const [url, setUrl] = useState(''), [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null), [busy, setBusy] = useState(false)
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null); setBusy(true)
    const r = await api<{ repoUrl: string }>('/team/repo', { method: 'POST', body: { url } })
    setBusy(false)
    if (r.ok) { setMsg({ text: 'Repo linked. Approve merges for real only when the server is also set up with a GitHub token for this repo; otherwise an approval is recorded in the ledger only, and Aurora says so each time.', bad: false }); setUrl(''); changed(); onDone?.() }
    else setMsg({ text: r.down ? 'The server is not reachable. Try again in a moment.' : r.message, bad: true })
  }
  return (
    <form onSubmit={save} aria-label="Link repo" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div><label htmlFor="rf-url" className="cap" style={{ display: 'block', marginBottom: 6 }}>GitHub address (https://github.com/owner/repo)</label>
        <input id="rf-url" className="in" value={url} onChange={e => setUrl(e.target.value)} autoComplete="off" spellCheck={false} placeholder="https://github.com/owner/repo" /></div>
      {note(msg)}
      <div><button className="btn p" type="submit" disabled={!url || busy}>{linked ? 'Change repo link' : 'Link repo'}</button></div>
    </form>)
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
      {field('pf-r', 'Role', <select id="pf-r" className="in" value={f.role} onChange={e => setF({ ...f, role: e.target.value })}><option value="member">Member</option><option value="admin">Admin</option></select>)}
      {field('pf-a', 'Their agent tool', <select id="pf-a" className="in" value={f.agentTool} onChange={e => setF({ ...f, agentTool: e.target.value })}><option value="hardy">Hardy’s built-in agent</option><option value="own">Their own agent (on their machine)</option></select>, 'This is what their Handover screen starts with. They can change it each time.')}
      {note(msg)}
      <div><button className="btn p" type="submit" disabled={!f.name || f.pin.length < 6 || busy}>Add person</button></div>
    </form>)
}
