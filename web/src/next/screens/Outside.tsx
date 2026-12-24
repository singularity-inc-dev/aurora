import { useEffect, useRef, useState, type ReactNode } from 'react'
import { API_BASE, api } from '../../api'
import { useSession, setStaying, staying } from '../../auth'
import Brand from '../../components/Brand'
import Hardy, { type Mood } from '../Hardy'
import { enter, explain } from '../server'
import { go, useStore } from '../store'
import { Do, Field, Form, I, Switch, ThemeSwitch } from '../ui'
import { Connect, Github } from './Account'
import { ReviewCard } from './Review'

export const Lockup = ({ size = 26, to = '#' }: { size?: number; to?: string }) => <a className="n-brand" href={to} aria-label="Aurora"><Brand size={size} noPill home={x => x} /></a>
const Frame = ({ children, wide }: { children: ReactNode; wide?: boolean }) => <><header className="o-top"><Lockup /><ThemeSwitch /></header><main className={'o-mid' + (wide ? ' wide' : '')}>{children}</main></>
const Err = ({ children }: { children: ReactNode }) => (children ? <p className="n-say bad" role="alert">{children}</p> : null)
type Signed = Parameters<typeof enter>[0]
/** An invite that was opened before the person had an account. It is used once they are in. */
const INVITE = 'aurora-invite'
const held = () => { try { return sessionStorage.getItem(INVITE) } catch { return null } }
const hold = (t: string | null) => { try { t ? sessionStorage.setItem(INVITE, t) : sessionStorage.removeItem(INVITE) } catch { /* storage blocked: they open the link again */ } }
async function inside(next: string) { const t = held(); go(t ? 'join/' + t : next) }

/** An account belongs to a person. Teams are made later, inside Aurora (Team page). */
export function SignIn() {
  const [f, setF] = useState({ email: '', pin: '' }), [err, setErr] = useState(''), [stay, setStay] = useState(staying)
  const run = async () => { setErr(''); setStaying(stay); const r = await api<Signed>('/auth/signin', { method: 'POST', body: { ...f, stay } }); if (!r.ok) { setErr(explain(r)); return } enter(r.data); await inside('home') }
  return <Frame><div><h1>Welcome back</h1><p>Your finished work is waiting inside.</p></div>
    <Form big button="Sign in" wait="Signing in" disabled={!f.email.includes('@') || !f.pin} run={run}><Field id="e" label="Email"><input id="e" className="n-in" type="email" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field><Field id="p" label="PIN"><input id="p" className="n-in" type="password" autoComplete="current-password" value={f.pin} onChange={e => setF({ ...f, pin: e.target.value })} /></Field><label className="o-stay"><input type="checkbox" checked={stay} onChange={e => setStay(e.target.checked)} /><span>Stay signed in on this computer for 14 days</span></label><Err>{err}</Err></Form>
    <p className="cap"><a href="#forgot">Forgot your PIN?</a></p><p className="cap">New to Aurora? <a href="#signup">Create your account</a></p></Frame>
}
export function SignUp() {
  const [f, setF] = useState({ name: '', email: '', pin: '' }), [err, setErr] = useState(''), [code, setCode] = useState<{ id: string; signed: Signed; v: string } | null>(null)
  const create = async () => {
    setErr(''); const r = await api<Signed & { verify: { sent: boolean; challengeId?: string } }>('/team?action=signup', { method: 'POST', body: f }); if (!r.ok) { setErr(explain(r)); return }
    // The email is checked now when the server can send one. When it cannot, the person goes on and can check it later.
    if (r.data.verify.sent && r.data.verify.challengeId) { setCode({ id: r.data.verify.challengeId, signed: r.data, v: '' }); return }
    enter(r.data); await inside('setup')
  }
  const check = async () => { setErr(''); const r = await fetchAs(code!.signed.token, '/team?action=email-verify', { challengeId: code!.id, code: code!.v }); if (r) { setErr(r); return } enter(code!.signed); await inside('setup') }
  if (code) return <Frame><div><h1>Check your email</h1><p>We sent a 6-digit code to {f.email}.</p></div><Form big button="Continue" disabled={!/^\d{6}$/.test(code.v)} run={check}><Field id="code" label="Code" hint="It works for 10 minutes."><input id="code" autoFocus className="n-in num" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code.v} onChange={e => setCode({ ...code, v: e.target.value.replace(/\D/g, '') })} /></Field><Err>{err}</Err></Form><button className="n-btn quiet" onClick={() => { enter(code.signed); inside('setup') }}>Do this later</button></Frame>
  return <Frame><div><h1>Create your account</h1><p>Just you for now. You can make a team later, inside Aurora.</p></div>
    <Form big button="Create account" wait="Creating" disabled={f.name.trim().length < 2 || !f.email.includes('@') || f.pin.length < 6} run={create}><Field id="un" label="Your name" hint="One word. It shows on your work."><input id="un" className="n-in" maxLength={24} autoComplete="given-name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field><Field id="ue" label="Email"><input id="ue" className="n-in" type="email" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field><Field id="up" label="PIN" hint="At least 6 characters."><input id="up" className="n-in" type="password" autoComplete="new-password" value={f.pin} onChange={e => setF({ ...f, pin: e.target.value })} /></Field><Err>{err}</Err></Form>
    <p className="cap">Already have an account? <a href="#signin">Sign in</a></p><p className="cap">By creating an account you agree to the <a href="#terms">terms</a> and to how we <a href="#privacy">store your data</a>.</p></Frame>
}
/** One call with a token that is not saved yet: the person is not signed in until the code is right. */
async function fetchAs(token: string, path: string, body: object): Promise<string | null> {
  try { const r = await fetch(API_BASE + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(body) }), j = await r.json(); return r.ok ? null : String(j.message ?? 'That did not work.') } catch { return 'The server could not be reached. Try again in a moment.' }
}
export function Forgot() {
  const [mail, setMail] = useState(''), [ch, setCh] = useState<string | null>(null), [code, setCode] = useState(''), [pin, setPin] = useState(''), [err, setErr] = useState(''), [done, setDone] = useState(false)
  const send = async () => { setErr(''); const r = await api<{ challengeId: string }>('/team?action=pin-forgot', { method: 'POST', body: { email: mail } }); if (!r.ok) setErr(explain(r)); else setCh(r.data.challengeId) }
  const save = async () => { setErr(''); const r = await api('/team?action=pin-reset', { method: 'POST', body: { challengeId: ch, code, pin } }); if (!r.ok) setErr(explain(r)); else setDone(true) }
  return <Frame><div><h1>{done ? 'Your new PIN is saved' : 'Reset your PIN'}</h1><p>{done ? 'Sign in with it now.' : ch ? 'If that address has an account, a code is on its way. It works for 10 minutes.' : 'We email you a code. It works for 10 minutes.'}</p></div>
    {done ? <a className="n-btn go big full" href="#signin">Sign in</a> : ch ? <Form big key="c" button="Save new PIN" disabled={!/^\d{6}$/.test(code) || pin.length < 6} run={save}><Field id="c" label="6-digit code"><input id="c" autoFocus className="n-in num" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></Field><Field id="np" label="New PIN" hint="At least 6 characters."><input id="np" className="n-in" type="password" autoComplete="new-password" value={pin} onChange={e => setPin(e.target.value)} /></Field><Err>{err}</Err></Form>
      : <Form big key="m" button="Send code" wait="Sending" disabled={!mail.includes('@')} run={send}><Field id="fe" label="Email"><input id="fe" className="n-in" type="email" autoComplete="email" value={mail} onChange={e => setMail(e.target.value)} /></Field><Err>{err}</Err></Form>}
    {!done && <a className="cap" href="#signin">Back to sign in</a>}</Frame>
}
/** Where an invite link lands. New people pick a name and PIN here; people with an account join with one press. */
export function Join({ token }: { token: string }) {
  const s = useSession(), [info, setInfo] = useState<{ team: string; name: string; email: string; people: number } | null>(null), [err, setErr] = useState(''), [f, setF] = useState({ name: '', pin: '' })
  useEffect(() => { if (s) hold(null) }, [s]) // opened once while signed in: it must not come back after every sign-in
  useEffect(() => { api<{ team: string; name: string; email: string; people: number }>('/team?action=join-info&token=' + encodeURIComponent(token)).then(r => { if (r.ok) { setInfo(r.data); setF({ name: r.data.name, pin: '' }) } else { hold(null); setErr(explain(r)) } }) }, [token])
  const join = async () => { setErr(''); const r = await api<Signed>('/team?action=join', { method: 'POST', body: { token, ...f } }); if (!r.ok) { setErr(explain(r)); return } hold(null); enter(r.data); go('agents') }
  const more = async () => { setErr(''); const r = await api<Signed>('/team?action=join-more', { method: 'POST', body: { token } }); if (!r.ok) { setErr(explain(r)); return } hold(null); enter(r.data); go('home') }
  if (!info) return <Frame>{err ? <><h1>This invite does not work</h1><Err>{err}</Err><a className="n-btn" href="#">Go to Aurora</a></> : <p role="status">Opening your invite</p>}</Frame>
  return <Frame><div><h1>Join {info.team}</h1><p>{info.people} {info.people === 1 ? 'person is' : 'people are'} already in. You bring your own agent and hand over your own work.</p></div>
    {s ? <><Err>{err}</Err><Do className="n-btn go big full" run={more}>Join as {s.name}</Do><p className="cap">This invite is for {info.email}.</p></>
      : <><Form big button="Join the team" disabled={f.name.trim().length < 2 || f.pin.length < 6} run={join}><Field id="jn" label="Your name" hint="One word."><input id="jn" className="n-in" maxLength={24} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field><Field id="jp" label="Choose a PIN" hint={`At least 6 characters. You sign in with ${info.email} and this PIN.`}><input id="jp" className="n-in" type="password" autoComplete="new-password" value={f.pin} onChange={e => setF({ ...f, pin: e.target.value })} /></Field><Err>{err}</Err></Form><button className="n-btn full" onClick={() => { hold(token); go('signin') }}>I already have an account</button></>}</Frame>
}

const STEPS = ['Link your code', 'Connect your agent', 'Choose where reports go'] as const
export function Setup() {
  const { data, act } = useStore(), [at, setAt] = useState(0), done = [!!data.repo, data.agents.some(a => a.owner === data.me), false], last = at === STEPS.length - 1
  const body = [
    <><p>Aurora works on its own branches in your GitHub project. It never writes to main without your approval.</p><Github /></>,
    done[1] ? <><p className="n-say ok">Your agent is connected. {data.agents.find(a => a.owner === data.me)?.seenAt ? 'The helper has called in.' : 'Start the helper with the line you copied, and it shows up as ready.'}</p><a href="#agents">Open the Agents page</a></> : <Connect />,
    <><p>You get a short message and a PDF after each step.</p><ul className="n-col" style={{ gap: 14 }}>{data.channels.map(c => <li key={c.id} style={{ display: 'flex', gap: 14, alignItems: 'center' }}><Switch on={c.on && c.connected} label={c.name} set={v => (c.connected ? act.settings({ channel: { id: c.id, on: v } }) : go('preferences'))} /><span><b style={{ fontWeight: 600 }}>{c.name}</b><br /><span className="cap">{c.connected ? c.to : c.id === 'gmail' ? 'Email is not switched on for this server yet' : 'Connect it in Preferences'}</span></span></li>)}</ul></>,
  ][at]
  return <Frame wide><div className="st"><div><h1 style={{ marginBottom: 24 }}>Set up Aurora</h1><ol>{STEPS.map((s, i) => <li key={s}><button className={i === at ? 'on' : ''} aria-current={i === at ? 'step' : undefined} onClick={() => setAt(i)}><span className={'j-n' + (done[i] ? ' done' : i === at ? ' working' : '')}>{done[i] ? I.check : i + 1}</span>{s}</button></li>)}</ol></div>
    <section style={{ minWidth: 0 }}><h2 style={{ fontSize: 20, marginBottom: 16 }}>{STEPS[at]}</h2><div className="n-col" style={{ gap: 20 }}>{body}</div><div style={{ display: 'flex', gap: 10, marginTop: 30 }}><button className="n-btn go" onClick={() => (last ? go('home') : setAt(at + 1))}>{last ? 'Finish' : done[at] ? 'Continue' : 'Skip for now'}</button><button className="n-btn quiet" onClick={() => go('home')}>Go to Home</button></div></section></div></Frame>
}

/** The aurora from the live home page, drawn flat: dots on slow waves, no glow. Still when the person asks for less motion. */
function Dots() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d'); if (!g) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches, seed = Array.from({ length: 5200 }, (_, i) => { const r = (n: number) => { const x = Math.sin(i * n) * 43758.5453; return x - Math.floor(x) }; return [r(12.9898), r(78.233), r(37.719)] })
    let raf = 0, w = 0, h = 0, seen = true
    const size = () => { const b = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); w = b.width; h = b.height; c.width = w * d; c.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); draw(0) }
    const draw = (t: number) => {
      g.clearRect(0, 0, w, h)
      const light = document.documentElement.dataset.theme === 'light', col = light ? ['#0B7A36', '#2B857B', '#3D74B8'] : ['#2BE05E', '#27B9A6', '#4C82D8']
      for (const [a, b, s] of seed) {
        const x = (w < 821 ? a * 1.04 : 0.36 + a * 0.68) * w, k = a * 6.2 + t * 0.00012, ridge = h * ((w < 821 ? 0.8 : 0.62) + (w < 821 ? 0.05 : 0.13) * Math.sin(k) + 0.06 * Math.sin(k * 2.3 + 1)), tall = h * (w < 821 ? 0.2 : 0.52), y = ridge - Math.pow(b, 2.4) * tall + (s - 0.5) * 16, lift = (ridge - y) / tall
        g.globalAlpha = Math.min(1, a * 3.2) * (0.85 - lift * 0.6); g.fillStyle = col[lift < 0.28 ? 0 : lift < 0.6 ? 1 : 2]; g.fillRect(x, y, 1.5, 1.5)
      }
      g.globalAlpha = 1
    }
    const loop = (t: number) => { if (seen) draw(t); raf = requestAnimationFrame(loop) }
    const io = new IntersectionObserver(e => { seen = e[0].isIntersecting }); io.observe(c)
    const paint = () => draw(0); addEventListener('aurora:theme', paint)
    size(); addEventListener('resize', size); if (!still) raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', size); removeEventListener('aurora:theme', paint); io.disconnect() }
  }, [])
  return <canvas ref={ref} aria-hidden="true" />
}

const FAQ: Array<[string, string]> = [
  ['How is this different from Claude Code or Codex?', 'They can run for hours, and Aurora uses them. The difference is who says it is done. Hardy runs the whole job across your agents and your team, and checks it against what you agreed before the work began.'],
  ['Do I have to leave my own tools?', 'No. Aurora starts your own Claude Code or Codex on your own computer, with your own login. You can also show what you type in Claude Code in the same chat in Aurora.'],
  ['Who can merge?', 'Only the person who handed the work over. Hardy never merges by itself.'],
  ['Does it work for one person?', 'Yes. You sign up on your own and can stay that way. Make a team inside Aurora when you need one.'],
  ['What if Hardy gets it wrong?', 'You see the proof first and can decline with a reason. Hardy keeps that reason as a rule for next time.'],
]
/** Drawn on the front page to show what a review card is. It says "an example" right above it. */
const CARD: Parameters<typeof ReviewCard>[0]['job'] = {
  outcome: 'Someone who forgot their password can ask for an email, open the link within 30 minutes, choose a new password and sign in with it.',
  asked: ['A reset link sent by email', 'The link stops working after 30 minutes', 'Pages that match your sign in page'],
  guesses: [{ id: '1', text: 'Each link works once', why: 'Otherwise an old email could be used again.' }, { id: '2', text: 'Same message if the email is unknown', why: 'So nobody can find out who has an account.' }],
  checks: ([['The link fails after 30 minutes', 'A new test that moves the clock forward', 'proof'], ['The link fails the second time', 'A new test that opens it twice', 'proof'], ['Everything that worked before still works', 'Your own tests, run after every step', 'tests'], ['It looks like your sign in page', 'You look', 'you']] as const).map(([text, how, kind]) => ({ id: text, text, how, kind, state: 'waiting' as const, proof: null })),
}
export function Landing() {
  const s = useSession(), to = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }
  const start = s ? { href: '#home', t: 'Open Aurora' } : { href: '#signup', t: 'Join a pilot' }
  return (<>
    <header className="h-nav"><div><Lockup /><nav aria-label="Page"><a href="#" onClick={to('how')}>How it works</a><a href="#" onClick={to('who')}>Alone or as a team</a><a href="#" onClick={to('cost')}>Price</a><a href="#" onClick={to('faq')}>Questions</a></nav><ThemeSwitch />{!s && <a className="n-btn quiet" href="#signin">Sign in</a>}<a className="n-btn go" href={start.href}>{start.t}</a></div></header>
    <main>
      <section className="h-hero"><Dots /><div className="h-w"><h1>Hand over the job. <em>Come back to it done.</em></h1><p>Give Hardy a night, a weekend or a holiday's worth of work. It runs your own Claude Code and Codex, checks every step, and comes back to you with the proof.</p><div className="h-cta"><a className="n-btn go big" href={start.href}>{start.t}</a><a className="n-btn big" href="#" onClick={to('how')}>See how it works</a></div><Hardy mood="work" size={150} /></div></section>
      <section className="h-sec" id="how"><div className="h-w"><h2>You see what Hardy understood before anything starts.</h2><p className="lead">Write the job in your own words. Hardy shows the exact result it will bring back, what it filled in for you, and how it will prove it. This is an example.</p>
        <div className="h-shot"><ReviewCard job={CARD} /></div>
        <ol className="h-steps">{[['Hand over', 'Say what you want finished. Check what Hardy understood. Say yes and log off.'], ['Hardy runs the night', 'It splits the job, picks the agents, checks each step and sends back anything that fails.'], ['Decide once', 'One page of proof in the morning. Approve it, or say why not and Hardy remembers.']].map(([b, t], i) => <li key={b}><i>{i + 1}</i><b>{b}</b><span>{t}</span></li>)}</ol></div></section>
      <section className="h-sec" id="who"><div className="h-w"><h2>The same Aurora, alone or as a team.</h2><div className="h-two"><div><h3>On your own</h3><p>Get your Saturday back. Bring the plans you already pay for, line up several jobs, and let Hardy work out the order.</p></div><div><h3>With your team</h3><p>Everyone brings their own agent. When two jobs touch the same files, Hardy spots it before the work starts and decides which goes first.</p></div></div></div></section>
      <section className="h-sec" id="hardy"><div className="h-w"><h2>Meet Hardy.</h2><p className="lead">He keeps watch over the job while you are away. You can see how it is going by looking at him.</p>
        <div className="h-meet">{([['idle', 'Waiting for you'], ['work', 'On the job'], ['done', 'Ready for your yes'], ['stuck', 'Needs an answer'], ['sleep', 'Nothing to do']] as Array<[Mood, string]>).map(([m, t]) => <figure key={m}><Hardy mood={m} size={112} label={t} /><b>{t}</b></figure>)}</div></div></section>
      <section className="h-sec" id="cost"><div className="h-w"><h2>Free while we are in pilot.</h2><p className="lead">After that, the price we are testing is $25 a person each month. Your agents keep using the plan you already have.</p></div></section>
      <section className="h-sec" id="faq"><div className="h-w h-faq"><h2>Questions</h2><div>{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div></div></section>
    </main>
    <footer className="h-foot"><div className="h-w"><span>Aurora, by Singularity. In beta.</span><a href="#terms">Terms</a><a href="#privacy">Privacy</a></div></footer>
  </>)
}
