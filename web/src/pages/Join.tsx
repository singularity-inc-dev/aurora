import { useEffect, useState } from 'react'
import { api } from '../api'
import { plain } from '../account'
import { setSession, type Session } from '../auth'
import Brand from '../components/Brand'
import { Dropdown } from '../components/Dropdown'
import { Note } from '../components/SetupForms'

type Info = { team: string; role: 'admin' | 'member'; name: string; email: string; agentTool: 'hardy' | 'own' | null; repo: string | null; people: number }
const TOOLS = [{ value: 'hardy', label: 'Hardy’s built-in agent' }, { value: 'own', label: 'My own agent (on my machine)' }]
export const joinToken = () => decodeURIComponent(location.hash.replace(/^#\/join\//, '')).trim()

/** #/join/<token>: the page an invite link opens. Before joining there is no sidebar (so the full lockup shows); after joining, three short screens. */
export default function Join({ theme, setTheme }: { theme: 'dark' | 'light'; setTheme: (t: 'dark' | 'light') => void }) {
  const [token] = useState(joinToken)
  const [info, setInfo] = useState<Info | null>(null), [bad, setBad] = useState<string | null>(null)
  const [f, setF] = useState({ name: '', pin: '', agentTool: 'hardy' }), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const [step, setStep] = useState<0 | 1 | 2 | 3>(0), [saved, setSaved] = useState<string | null>(null)
  useEffect(() => {
    api<Info>(`/team?action=join-info&token=${encodeURIComponent(token)}`).then(r => {
      if (r.ok) { setInfo(r.data); setF(x => ({ ...x, name: r.data.name, agentTool: r.data.agentTool ?? 'hardy' })) }
      else setBad(r.down ? 'The server could not be reached. Try again in a moment.' : r.message)
    })
  }, [token])
  const join = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true)
    const r = await api<{ token: string; me: object }>('/team/join', { method: 'POST', body: { token, ...f } })
    setBusy(false)
    if (!r.ok) { setErr(plain(r)); return }
    setSession({ token: r.data.token, ...(r.data.me as object) } as NonNullable<Session>)
    setStep(1)
  }
  const saveTool = async () => {
    setErr(null); setBusy(true)
    const r = await api('/team/member-tool', { method: 'POST', body: { agentTool: f.agentTool } })
    setBusy(false)
    if (!r.ok) { setErr(plain(r)); return }
    setSaved(f.agentTool); setStep(3)
  }
  const head = <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><Brand /><button className="theme" style={{ marginLeft: 'auto' }} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>{theme === 'dark' ? '☀ Light' : '☾ Dark'}</button></div>
  const shell = (body: React.ReactNode) => <div className="app" style={{ ['--sw' as string]: '0px' }}><main className="main wrap page" style={{ marginLeft: 'auto' }}>{head}<section className="panel" aria-label="Join a team" style={{ maxWidth: 560 }}>{body}</section></main></div>
  if (bad) return shell(<><div className="ph"><strong>This invite does not work</strong></div><div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}><Note kind="err">{bad}</Note><div><a className="btn" href="#/">Back to the start</a></div></div></>)
  if (!info) return shell(<div style={{ padding: 18 }}>Opening your invite…</div>)
  if (step === 0) return shell(<>
    <div className="ph"><strong>Join {info.team}</strong><span className="pill" style={{ marginLeft: 'auto' }}>{info.role}</span></div>
    <form onSubmit={join} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {info.repo ? <div className="cap">The team works in <a href={`https://github.com/${info.repo}`} target="_blank" rel="noopener noreferrer">{info.repo} ↗</a></div> : <div className="cap">The team has not linked a repo yet.</div>}
      <div><label htmlFor="j-e" className="cap" style={{ display: 'block', marginBottom: 6 }}>Email (from your invite)</label><input id="j-e" className="in" value={info.email} readOnly aria-readonly="true" /></div>
      <div><label htmlFor="j-n" className="cap" style={{ display: 'block', marginBottom: 6 }}>Your name</label><input id="j-n" className="in" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} autoComplete="off" /><div className="cap" style={{ marginTop: 4 }}>Letters, numbers, - or _</div></div>
      <div><label htmlFor="j-k" className="cap" style={{ display: 'block', marginBottom: 6 }}>Choose a PIN</label><input id="j-k" className="in" type="password" autoComplete="new-password" value={f.pin} onChange={e => setF({ ...f, pin: e.target.value })} /><div className="cap" style={{ marginTop: 4 }}>At least 6 characters</div></div>
      <div><label htmlFor="j-a" className="cap" style={{ display: 'block', marginBottom: 6 }}>Your agent tool</label><Dropdown id="j-a" label="Your agent tool" value={f.agentTool} onChange={v => setF({ ...f, agentTool: v })} options={TOOLS} /></div>
      {err && <Note kind="err">{err}</Note>}
      <div><button className="btn p" type="submit" disabled={busy || !f.name || f.pin.length < 6}>{busy ? 'Joining…' : 'Join the team'}</button></div>
    </form></>)
  const dots = <div className="steps" role="progressbar" aria-label="Welcome" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step} aria-valuetext={`Step ${step} of 3`}>{[1, 2, 3].map(n => <i key={n} className={n < step ? 'd' : n === step ? 'c' : ''} />)}</div>
  if (step === 1) return shell(<><div className="ph"><strong>Welcome to {info.team}</strong></div><div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>{dots}
    <div>You are signed in as <strong>{f.name}</strong>. You decide while you are signed in. After a handover, your agent builds. The work comes back as a short list of decisions, and nothing shared changes until you approve it.</div>
    <div><button className="btn p" onClick={() => setStep(2)}>Next</button></div></div></>)
  if (step === 2) return shell(<><div className="ph"><strong>Your agent tool</strong></div><div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>{dots}
    <div><label htmlFor="j-a2" className="cap" style={{ display: 'block', marginBottom: 6 }}>Which agent does your work?</label><Dropdown id="j-a2" label="Your agent tool" value={f.agentTool} onChange={v => setF({ ...f, agentTool: v })} options={TOOLS} /></div>
    {err && <Note kind="err">{err}</Note>}
    <div><button className="btn p" onClick={saveTool} disabled={busy}>{busy ? 'Saving…' : 'Save and continue'}</button></div></div></>)
  return shell(<><div className="ph"><strong>Your first handover</strong></div><div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>{dots}
    {saved && <Note kind="ok">Saved: {saved === 'own' ? 'your own agent' : 'Hardy’s built-in agent'}</Note>}
    <div>Write a task note, pick it on the Handover page and hand it over. When your agent is done, the result waits for you on the Cockpit.</div>
    <div><button className="btn p" onClick={() => { location.hash = '#/handover' }}>Go to Handover</button></div></div></>)
}
