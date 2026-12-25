import { useEffect, useState, type ReactNode } from 'react'
import './next.css'
import './look.css'
import { useSession } from '../auth'
import { go, usePage, usePerson, useStore } from './store'
import { ServerStore } from './server'
import Top from './Top'
import { Face, I, ThemeSwitch } from './ui'
import { Agents, Credits, Paid, Pay, Plans, Preferences, TeamPage } from './screens/Account'
import { LedgerPage, Reports, Results } from './screens/Daily'
import HomeScreen from './screens/Home'
import JobPage from './screens/JobPage'
import { Forgot, Frame, Join, Landing, Lockup, Setup, SignIn, SignUp } from './screens/Outside'
import Privacy from './screens/Privacy'
import Terms from './screens/Terms'
import Help from './screens/Help'
import Queue from './screens/Queue'
import Projects from './screens/Projects'
import CodeMap from './screens/CodeMap'
import Space from './screens/Space'
import LivePage from './screens/Live'
import Flow, { FlowBar } from './screens/Flow'
import './space.css'

const WORK = [['home', 'Home', I.home], ['space', 'Workspace', I.space], ['flow', 'Workflow', I.flow], ['results', 'Results', I.sun]] as const
const SET = [['projects', 'Project map', I.map], ['team', 'Team and agents', I.team], ['credits', 'Credits', I.credits], ['preferences', 'Preferences', I.prefs]] as const
/** Pages that answer the same question share one place in the menu and one row of tabs. */
const TABS: Record<string, ReadonlyArray<readonly [string, string, ReactNode]>> = { space: [['space', 'Board', I.space], ['live', 'Live code', I.live], ['queue', 'Queue', I.queue]], results: [['results', 'Finished jobs', I.sun], ['reports', 'Reports', I.report], ['ledger', 'Ledger', I.ledger]], team: [['team', 'People', I.team], ['agents', 'Agents', I.agents]] }
const PAGES: Array<readonly [string, string, ReactNode]> = [...[...WORK, ...SET].filter(x => x[0] !== 'team'), ['team', 'Team', I.team], ...Object.values(TABS).flatMap(t => t.slice(1))]
const UNDER: Record<string, string> = { map: 'projects', chat: 'home', review: 'home', handover: 'home', job: 'space', live: 'space', queue: 'space', result: 'results', reports: 'results', ledger: 'results', agents: 'team', plans: 'credits', pay: 'credits', paid: 'credits' }
/** Addresses from older emails and bookmarks still open the right page. */
const OLD: Record<string, string> = { cockpit: 'home', start: 'setup' }
const NAMES: Record<string, string> = { signin: 'Sign in', signup: 'Create your account', forgot: 'Reset your password', join: 'Join a team', privacy: 'Privacy', terms: 'Terms', setup: 'Set up', review: 'Review', job: 'Job', result: 'Results', plans: 'Plans', pay: 'Payment', paid: 'Paid', chat: 'Chat', help: 'Help', ...Object.fromEntries(PAGES.map(x => [x[0], x[1]])) }

const useCounts = (): Record<string, number> => { const { data } = useStore(); return { results: data.jobs.filter(j => ['ready', 'stuck'].includes(j.state) && j.owner === data.me).length, space: data.jobs.filter(j => ['queued', 'working'].includes(j.state)).length } }
const THIN = 'aurora-side-thin'
type Item = readonly [string, string, ReactNode]
export function Side({ at }: { at: string }) {
  const { data, note } = useStore(), me = usePerson()(data.me), n = useCounts(), [thin, setThin] = useState(() => { try { return localStorage.getItem(THIN) === '1' } catch { return false } })
  const fold = () => { setThin(!thin); try { localStorage.setItem(THIN, thin ? '0' : '1') } catch { /* not remembered */ } }
  const list = (items: readonly Item[], label: string) => { const i = items.findIndex(x => x[0] === at); return <nav aria-label={label}><span className="n-here" aria-hidden="true" style={{ transform: `translateY(${Math.max(0, i) * 38}px)`, opacity: i < 0 ? 0 : 1 }} />{items.map(link)}</nav> }
  const link = ([id, label, icon]: Item) => <a key={id} className={'n-link' + (at === id ? ' on' : '')} href={'#' + id} title={thin ? label : undefined} aria-current={at === id ? 'page' : undefined}>{icon}<span>{label}</span>{n[id] ? <i className={id === 'results' ? 'hot' : ''}>{n[id]}</i> : null}</a>
  return (
    <aside className={'n-side' + (thin ? ' thin' : '')}><div className="n-sidetop"><Lockup size={24} to="#home" /><button type="button" className="n-fold" aria-label={thin ? 'Open the menu' : 'Fold the menu'} title={thin ? 'Open the menu' : 'Fold the menu'} aria-expanded={!thin} onClick={fold}>{I.side}</button></div>{list(WORK, 'Work')}{list(SET, 'Account')}
      <div className="n-foot">{note && <p className="n-note">{note}</p>}<a className={'n-link' + (at === 'help' ? ' on' : '')} href="#help" title={thin ? 'Help' : undefined}>{I.help}<span>Help</span></a><ThemeSwitch full /><a className="n-me" href="#preferences-account" style={{ textDecoration: 'none' }}><Face who={data.me} /><div><b>{me.name}</b><span className="cap">{data.team ?? 'Just you'}</span></div></a></div></aside>)
}

/** On a phone: the four places of the work at the thumb, everything else one tap away. */
function PhoneBar({ at }: { at: string }) {
  const [more, setMore] = useState(false), n = useCounts(), { data, note } = useStore(), page = usePage()
  useEffect(() => setMore(false), [page])
  return (<>
    {more && <><button className="n-shade" aria-label="Close the menu" onClick={() => setMore(false)} /><nav className="n-more" aria-label="More pages">{SET.map(([id, label, icon]) => <a key={id} className={'n-link' + (at === id ? ' on' : '')} href={'#' + id} onClick={() => setMore(false)}>{icon}{label}</a>)}<a className={'n-link' + (at === 'help' ? ' on' : '')} href="#help" onClick={() => setMore(false)}>{I.help}Help</a>{note && <p className="n-note cap">{note}</p>}<ThemeSwitch full /></nav></>}
    <nav className="n-tabbar" aria-label="Pages">{WORK.map(([id, label, icon]) => <a key={id} className={at === id && !more ? 'on' : ''} href={'#' + id} aria-current={at === id ? 'page' : undefined}>{icon}{label}{n[id] && id === 'results' ? <i aria-label={`${n[id]} to decide`} /> : null}</a>)}<button type="button" className={more || SET.some(x => x[0] === at) ? 'on' : ''} aria-expanded={more} onClick={() => setMore(!more)}><Face who={data.me} size={18} />More</button></nav></>)
}

/** The tabs of a place that holds several pages. Each tab has its own address, so Back and bookmarks work. */
const Sub = ({ at, name }: { at: string; name: string }) => { const t = TABS[at]; return t && t.some(x => x[0] === name) ? <nav className="n-tabs n-sub" aria-label={NAMES[at]}>{t.map(([id, label]) => <a key={id} href={'#' + id} className={id === name ? 'on' : ''} aria-current={id === name ? 'page' : undefined}>{label}</a>)}</nav> : null }

/** The screens of a signed-in person. `arg` is what follows the page name: a job, a report or a tab. */
export function Inside({ name, arg }: { name: string; arg: string }) {
  const screen = () => { switch (name) {
    case 'chat': return <HomeScreen chat={arg} />; case 'handover': return <HomeScreen words={arg} hand={!arg} />; case 'review': return <HomeScreen card={arg} />; case 'queue': return <Queue />; case 'job': return <JobPage key={arg} id={arg} />
    case 'results': return <Results />; case 'result': return <Results id={arg} />; case 'reports': return <Reports id={arg} />; case 'ledger': return <LedgerPage />
    case 'space': return <Space />; case 'live': return <LivePage />; case 'flow': return <Flow id={arg} />; case 'projects': return <Projects />; case 'map': return <CodeMap key={arg} id={arg} />
    case 'agents': return <Agents />; case 'team': return <TeamPage />; case 'credits': return <Credits />; case 'plans': return <Plans />
    case 'pay': return <Pay key={arg} what={arg === 'credits' ? 'credits' : 'seats'} />; case 'paid': return <Paid />; case 'help': return <Help />; case 'preferences': return <Preferences key={arg} first={arg} />; default: return <HomeScreen />
  } }
  if (name === 'setup') return <Setup />
  const at = UNDER[name] ?? (NAMES[name] ? name : 'home')
  return <div className="n-app"><Side at={at} /><div className="n-right"><Top pages={PAGES} /><FlowBar /><main className="n-main"><Sub at={at} name={name} /><div className="n-page" key={at === 'home' ? at : name + (name === 'job' ? arg : '')}>{screen()}</div></main></div><PhoneBar at={at} /></div>
}
export function where(page: string) {
  const cut = page.search(/[-/]/), raw = cut < 0 ? page : page.slice(0, cut)
  return { name: OLD[raw] ?? raw, arg: cut < 0 ? '' : page.slice(cut + 1) }
}

/** The whole site. The address decides the page; a page that needs an account shows the sign-in first and then opens. */
export default function AppNext({ note }: { note?: ReactNode }) {
  const s = useSession(), { name, arg } = where(usePage())
  useEffect(() => { document.title = name ? `${NAMES[name] ?? 'Home'} · Aurora` : 'Aurora. Hand over the job, come back to it done' }, [name])
  useEffect(() => { if (s && (name === 'signin' || name === 'signup')) go('home') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!name) return <Landing />
  if (name === 'privacy') return <Privacy />
  if (name === 'terms') return <Terms />
  if (name === 'join') return <Join key={arg} token={arg} />
  if (name === 'signup') return <SignUp />
  if (name === 'forgot') return <Forgot />
  if (!s && name === 'help') return <Frame wide><Help /></Frame>
  if (!s || name === 'signin') return <SignIn />
  return <ServerStore key={s.projectId} note={note}><Inside name={name} arg={arg} /></ServerStore>
}
