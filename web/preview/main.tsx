import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import AppNext from '../src/next/AppNext'
import { enter } from '../src/next/server'
import { pretend, settle, wants } from './server'
import './screens.css'

/** Every screen, in the order of the menu. Only in the preview. */
const ALL: Array<[string, Array<[string, string]>]> = [
  ['Before you sign in', [['', 'Front page'], ['signin', 'Sign in'], ['signup', 'Create account'], ['forgot', 'Reset password'], ['join/preview', 'Join a team'], ['setup', 'Set up'], ['privacy', 'Privacy'], ['terms', 'Terms']]],
  ['Work', [['home', 'Home'], ['hardy', 'Hardy'], ['handover', 'Hand over'], ['review-reset', "Hardy's card"], ['overview', 'Overview'], ['insights', 'Insights'], ['schedule', 'Schedule']]],
  ['Workspace', [['space', 'Board'], ['live', 'Live code'], ['queue', 'Queue'], ['flow', 'Workflow'], ['job-limit', 'One job']]],
  ['Results', [['results', 'Finished jobs'], ['reports', 'Reports'], ['ledger', 'Ledger']]],
  ['Project and team', [['projects', 'Project map'], ['map-first', 'Open map'], ['memory', 'Memory'], ['team', 'People'], ['agents', 'Agents'], ['keys', 'Keys']]],
  ['Credits', [['credits', 'Credits'], ['plans', 'Plans'], ['pay-seats', 'Order seats'], ['pay-credits', 'Order credits'], ['stripe', 'Stripe opens here'], ['paid', 'Paid'], ['cancelled', 'Not paid'], ['billing', 'Billing'], ['refund', 'Ask for a refund'], ['refund-withdraw', 'Withdraw (EU and UK)']]],
  ['Settings', [['connections', 'Where reports go'], ['rules', 'Rules'], ['limits', 'Limits'], ['account', 'Account'], ['health', 'Health'], ['help', 'Help'], ['nowhere', 'Page not found']]]]
const sign = () => enter({ token: 'preview', me: { name: 'Tom', role: 'admin', owner: 'tom', projectId: 'ptom', project: 'Harbour' } })
const FLAT = ALL.flatMap(([, l]) => l)

/** Stripe's page belongs to Stripe, so the preview does not draw it. It says what happens there and lets each ending be tried. */
function StripeHere() {
  const b = wants()
  return <main className="o-mid"><div><h1>Stripe's own page opens here</h1><p>In the real app you type your card on Stripe's site, not in Aurora. This preview takes no card and no money.</p></div>{b && <p className="n-say num">{b.kind === 'seats' ? `Order: ${b.seats} ${b.seats === 1 ? 'seat' : 'seats'}, monthly` : 'Order: one credit pack'}</p>}<div className="n-col" style={{ gap: 10 }}><button className="n-btn go big full" onClick={() => settle('paid')}>The payment works</button><button className="n-btn big full" onClick={() => settle('left')}>I go back without paying</button><button className="n-btn big full" onClick={() => settle('failed')}>A later monthly payment fails</button></div></main>
}
const usePage = () => { const [h, set] = useState(location.hash); useEffect(() => { const f = () => set(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, []); return h }
const Root = () => usePage() === '#stripe' ? <StripeHere /> : <AppNext note="Preview with made-up people and jobs." />

function Screens() {
  const now = () => location.hash.replace(/^#\/?/, ''), [open, setOpen] = useState(false), [at, setAt] = useState(now), i = FLAT.findIndex(x => x[0] === at)
  useEffect(() => { const h = () => setAt(now()), k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }; addEventListener('hashchange', h); addEventListener('keydown', k); return () => { removeEventListener('hashchange', h); removeEventListener('keydown', k) } }, [])
  // An open card makes everything behind it unreachable, so the button moves onto the card.
  const [card, setCard] = useState<Element | null>(null); useEffect(() => { const h = () => setCard(null), t = setInterval(() => setCard(document.querySelector('dialog.hc[open]')), 250); addEventListener('hashchange', h); return () => { clearInterval(t); removeEventListener('hashchange', h) } }, [])
  const to = (id: string) => { sign(); location.hash = id }, turn = (d: number) => to(FLAT[((i < 0 ? 0 : i) + d + FLAT.length) % FLAT.length][0])
  const it = <div className="pv">{open && <nav className="pv-l" aria-label="All screens"><div>{ALL.map(([t, l]) => <section key={t}><h2>{t}</h2>{l.map(([id, n]) => <button type="button" key={id} className={id === at ? 'on' : ''} onClick={() => { to(id); setOpen(false) }}>{n}</button>)}</section>)}</div></nav>}
    <div className="pv-b"><button type="button" aria-label="The screen before" onClick={() => turn(-1)}>‹</button><button type="button" className="pv-a" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'All screens'}<span>{i < 0 ? FLAT.length : `${i + 1} of ${FLAT.length}`}</span></button><button type="button" aria-label="The next screen" onClick={() => turn(1)}>›</button></div></div>
  return card ? createPortal(it, card) : it
}

pretend()
// The preview opens inside the app. The front page is the first screen in the list.
if (!location.hash) { sign(); history.replaceState(null, '', '#home') }
createRoot(document.getElementById('root')!).render(<><Root /><Screens /></>)
