import { useEffect, type ReactNode } from 'react'
import './next.css'
import { useSession } from '../auth'
import { go, usePage, usePerson, useStore } from './store'
import { ServerStore } from './server'
import { Face, I, ThemeSwitch } from './ui'
import { Agents, Credits, Paid, Pay, Plans, Preferences, TeamPage } from './screens/Account'
import { HomeScreen, LedgerPage, Reports, Results } from './screens/Daily'
import JobPage from './screens/JobPage'
import { Forgot, Join, Landing, Lockup, Setup, SignIn, SignUp } from './screens/Outside'
import Privacy from './screens/Privacy'
import Queue from './screens/Queue'
import Review from './screens/Review'
import Write from './screens/Write'

const WORK = [['home', 'Home', I.home], ['handover', 'Hand over', I.hand], ['queue', 'Queue', I.queue], ['results', 'Results', I.sun], ['reports', 'Reports', I.report], ['ledger', 'Ledger', I.ledger]] as const
const SET = [['agents', 'Agents', I.agents], ['team', 'Team', I.team], ['credits', 'Credits', I.credits], ['preferences', 'Preferences', I.prefs]] as const
const UNDER: Record<string, string> = { review: 'handover', job: 'queue', result: 'results', plans: 'credits', pay: 'credits', paid: 'credits' }
/** Addresses from older emails and bookmarks still open the right page. */
const OLD: Record<string, string> = { cockpit: 'home', start: 'setup' }
const NAMES: Record<string, string> = { signin: 'Sign in', signup: 'Create your account', forgot: 'Reset your PIN', join: 'Join a team', privacy: 'Privacy', setup: 'Set up', review: 'Review', job: 'Job', result: 'Results', plans: 'Plans', pay: 'Payment', paid: 'Paid', ...Object.fromEntries([...WORK, ...SET].map(x => [x[0], x[1]])) }

export function Side({ at }: { at: string }) {
  const { data, note } = useStore(), me = usePerson()(data.me)
  const n: Record<string, number> = { results: data.jobs.filter(j => ['ready', 'stuck'].includes(j.state) && j.owner === data.me).length, queue: data.jobs.filter(j => ['queued', 'working'].includes(j.state)).length }
  const link = ([id, label, icon]: readonly [string, string, ReactNode]) => <a key={id} className={'n-link' + (at === id ? ' on' : '')} href={'#' + id} aria-current={at === id ? 'page' : undefined}>{icon}{label}{n[id] ? <i className={id === 'results' ? 'hot' : ''}>{n[id]}</i> : null}</a>
  return (
    <aside className="n-side"><Lockup size={24} to="#home" /><nav aria-label="Work">{WORK.map(link)}</nav><nav aria-label="Account">{SET.map(link)}</nav>
      <div className="n-foot">{note && <p className="n-note">{note}</p>}<ThemeSwitch full /><a className="n-me" href="#preferences-account" style={{ textDecoration: 'none' }}><Face who={data.me} /><div><b>{me.name}</b><span className="cap">{data.team ?? 'Just you'}</span></div></a></div></aside>)
}

/** The screens of a signed-in person. `arg` is what follows the page name: a job, a report or a tab. */
export function Inside({ name, arg }: { name: string; arg: string }) {
  const screen = () => { switch (name) {
    case 'handover': return <Write id={arg} />; case 'review': return <Review key={arg} id={arg} />; case 'queue': return <Queue />; case 'job': return <JobPage key={arg} id={arg} />
    case 'results': return <Results />; case 'result': return <Results id={arg} />; case 'reports': return <Reports id={arg} />; case 'ledger': return <LedgerPage />
    case 'agents': return <Agents />; case 'team': return <TeamPage />; case 'credits': return <Credits />; case 'plans': return <Plans />
    case 'pay': return <Pay key={arg} what={arg === 'credits' ? 'credits' : 'seats'} />; case 'paid': return <Paid />; case 'preferences': return <Preferences key={arg} first={arg} />; default: return <HomeScreen />
  } }
  if (name === 'setup') return <Setup />
  return <div className="n-app"><Side at={UNDER[name] ?? (NAMES[name] ? name : 'home')} /><main className="n-main">{screen()}</main></div>
}
export function where(page: string) {
  const cut = page.search(/[-/]/), raw = cut < 0 ? page : page.slice(0, cut)
  return { name: OLD[raw] ?? raw, arg: cut < 0 ? '' : page.slice(cut + 1) }
}

/** The whole site. The address decides the page; a page that needs an account shows the sign-in first and then opens. */
export default function AppNext({ note }: { note?: string }) {
  const s = useSession(), { name, arg } = where(usePage())
  useEffect(() => { document.title = name ? `${NAMES[name] ?? 'Home'} · Aurora` : 'Aurora. Hand over the job, come back to it done' }, [name])
  useEffect(() => { if (s && (name === 'signin' || name === 'signup')) go('home') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!name) return <Landing />
  if (name === 'privacy') return <Privacy />
  if (name === 'join') return <Join key={arg} token={arg} />
  if (name === 'signup') return <SignUp />
  if (name === 'forgot') return <Forgot />
  if (!s || name === 'signin') return <SignIn />
  return <ServerStore key={s.projectId} note={note}><Inside name={name} arg={arg} /></ServerStore>
}
