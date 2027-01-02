import { useEffect, useRef, useState, type ReactNode } from 'react'
import './next.css'
import './look.css'
import { useSession } from '../auth'
import { go, usePage, usePerson, useStore } from './store'
import { ServerStore } from './server'
import Top from './Top'
import { usedPart } from './alert'
import { Lane } from './light'
import Mind from './Hardy'
import { Do, Face, I, ThemeSwitch } from './ui'
import { Agents, Credits, Preferences, TeamPage } from './screens/Account'
import { Billing, Cancelled, Paid, Pay, Plans } from './screens/Billing'
import { Lost, Safe } from './screens/Lost'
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
import Space, { Memory } from './screens/Space'
import LivePage from './screens/Live'
import Flow, { FlowBar } from './screens/Flow'
import Overview, { Insights } from './screens/Overview'
import Keys from './screens/Keys'
import Health from './screens/Health'
import Schedule from './screens/Schedule'
import HardyPage from './screens/Hardy'
import Refund from './screens/Refund'
import Admin from './screens/Admin'
import { Tour } from './Tour'
import './space.css'
import './sky.css'

const WORK = [['home', 'Home', I.home], ['hardy', 'Hardy', I.home], ['overview', 'Overview', I.pulse], ['space', 'Workspace', I.space], ['results', 'Results', I.sun], ['schedule', 'Schedule', I.again]] as const
const SET = [['projects', 'Project map', I.map], ['team', 'Team and agents', I.team], ['keys', 'Keys', I.key], ['credits', 'Credits', I.credits], ['connections', 'Settings', I.prefs]] as const
/** Only for the people who run Aurora. The server decides who that is. */
const STAFF = ['admin', 'Aurora admin', I.shield] as const
/** The four places at the thumb on a phone. The rest is under More. */
const THUMB = WORK.filter(x => ['home', 'hardy', 'space', 'results'].includes(x[0])), REST = WORK.filter(x => !THUMB.includes(x))
/** Pages that answer the same question share one place in the menu and one row of tabs. */
const TABS: Record<string, ReadonlyArray<readonly [string, string, ReactNode]>> = {
  overview: [['overview', 'Now', I.pulse], ['insights', 'Insights', I.chart]], space: [['space', 'Board', I.space], ['live', 'Live code', I.live], ['queue', 'Queue', I.queue], ['flow', 'Workflow', I.flow]], results: [['results', 'Finished jobs', I.sun], ['reports', 'Reports', I.report], ['ledger', 'Ledger', I.ledger]],
  projects: [['projects', 'Map', I.map], ['memory', 'Memory', I.note]], team: [['team', 'People', I.team], ['agents', 'Agents', I.agents]], credits: [['credits', 'Credits', I.credits], ['plans', 'Plans', I.report], ['billing', 'Billing', I.ledger]],
  connections: [['connections', 'Where reports go', I.link], ['rules', 'Rules', I.ledger], ['limits', 'Limits', I.gear], ['account', 'Account', I.team], ['health', 'Health', I.shield]] }
const PAGES: Array<readonly [string, string, ReactNode]> = [...[...WORK, ...SET].filter(x => !['team', 'connections'].includes(x[0])), ['team', 'Team', I.team], ['connections', 'Where reports go', I.link], ...Object.values(TABS).flatMap(t => t.slice(1))]
const UNDER: Record<string, string> = { insights: 'overview', map: 'projects', memory: 'projects', chat: 'home', review: 'home', handover: 'home', job: 'space', live: 'space', queue: 'space', flow: 'space', result: 'results', reports: 'results', ledger: 'results', agents: 'team', plans: 'credits', pay: 'credits', paid: 'credits', cancelled: 'credits', billing: 'credits', refund: 'credits', rules: 'connections', limits: 'connections', account: 'connections', health: 'connections' }
/** Addresses from older emails and bookmarks still open the right page. */
const OLD: Record<string, string> = { cockpit: 'home', start: 'setup' }, PREFS = ['reports', 'rules', 'limits', 'account']
const NAMES: Record<string, string> = { signin: 'Sign in', signup: 'Create your account', forgot: 'Reset your password', join: 'Join a team', privacy: 'Privacy', terms: 'Terms', setup: 'Set up', job: 'Job', result: 'Results', plans: 'Plans', pay: 'Payment', paid: 'Paid', cancelled: 'Not paid', refund: 'Refund', admin: 'Aurora admin', review: 'Review', handover: 'Hand over', map: 'Project map', chat: 'Chat', help: 'Help', ...Object.fromEntries(PAGES.map(x => [x[0], x[1]])) }

const useCounts = (): Record<string, number> => { const { data, all } = useStore(); return { hardy: all.jobs.filter(j => j.state === 'working').length, results: data.jobs.filter(j => ['ready', 'stuck'].includes(j.state) && j.owner === data.me).length, space: data.jobs.filter(j => ['queued', 'working'].includes(j.state)).length } }
/** Hardy in the menu: he turns while agents work, and each one circles around him. */
const HardyIcon = ({ n }: { n: number }) => <Mind size={26} live={n > 0} agents={Math.min(3, n)} />
const THIN = 'aurora-side-thin'
type Item = readonly [string, string, ReactNode]
export function Side({ at }: { at: string }) {
  const { data, note } = useStore(), me = usePerson()(data.me), n = useCounts(), [thin, setThin] = useState(() => { try { return localStorage.getItem(THIN) === '1' } catch { return false } })
  const fold = () => { setThin(!thin); try { localStorage.setItem(THIN, thin ? '0' : '1') } catch { /* not remembered */ } }
  const list = (items: readonly Item[], label: string) => { const i = items.findIndex(x => x[0] === at); return <nav aria-label={label}><span className="n-here" aria-hidden="true" style={{ transform: `translateY(calc(var(--row, 38px) * ${Math.max(0, i)}))`, opacity: i < 0 ? 0 : 1 }} />{items.map(link)}</nav> }
  const link = ([id, label, icon]: Item) => <a key={id} className={'n-link' + (at === id ? ' on' : '')} href={'#' + id} title={thin ? (n[id] ? `${label}, ${n[id]}` : label) : undefined} aria-current={at === id ? 'page' : undefined}>{id === 'hardy' ? <HardyIcon n={n[id]} /> : icon}<span>{label}</span>{n[id] ? <i className={id === 'results' ? 'hot' : id === 'hardy' ? 'run' : ''} title={id === 'hardy' ? `${n[id]} at work` : undefined}>{n[id]}</i> : null}</a>
  return (
    <aside className={'n-side' + (thin ? ' thin' : '')}><div className="n-sidetop"><Lockup size={24} to="#home" /><button type="button" className="n-fold" aria-label={thin ? 'Open the menu' : 'Fold the menu'} title={thin ? 'Open the menu' : 'Fold the menu'} aria-expanded={!thin} onClick={fold}>{I.side}</button></div><div className="n-navs">{list(WORK, 'Work')}{list(SET, 'Set up')}{data.staff && list([STAFF], 'Aurora')}</div>
      <div className="n-foot">{note && <p className="n-note">{note}</p>}<a className="n-cred" href="#credits" aria-label={`${data.credits.left} credits left`}><span><span>Credits left</span><b className="num">{data.credits.left}</b></span><Lane at={1 - usedPart(data.credits).part} move={false} h={14} /></a><div className="n-base"><a className={'n-link' + (at === 'help' ? ' on' : '')} href="#help" title={thin ? 'Help' : undefined}>{I.help}<span>Help</span></a><ThemeSwitch full one={thin} /><a className="n-me" href="#account" title={thin ? me.name : undefined}><Face who={data.me} size={28} /><div><b>{me.name}</b><span className="cap">{data.team ?? 'Just you'}</span></div></a></div></div></aside>)
}

/** On a phone: the four places of the work at the thumb, everything else one tap away. */
function PhoneBar({ at }: { at: string }) {
  const [more, setMore] = useState(false), n = useCounts(), { data, note } = useStore(), page = usePage()
  useEffect(() => setMore(false), [page])
  return (<>
    {more && <><button className="n-shade" aria-label="Close the menu" onClick={() => setMore(false)} /><nav className="n-more" aria-label="More pages">{[...REST, ...SET, ...(data.staff ? [STAFF] : [])].map(([id, label, icon]) => <a key={id} className={'n-link' + (at === id ? ' on' : '')} href={'#' + id} onClick={() => setMore(false)}>{icon}{label}</a>)}<a className={'n-link' + (at === 'help' ? ' on' : '')} href="#help" onClick={() => setMore(false)}>{I.help}Help</a>{note && <p className="n-note cap">{note}</p>}<ThemeSwitch full /></nav></>}
    <nav className="n-tabbar" aria-label="Pages">{THUMB.map(([id, label, icon]) => <a key={id} className={at === id && !more ? 'on' : ''} href={'#' + id} aria-current={at === id ? 'page' : undefined}>{id === 'hardy' ? <HardyIcon n={n[id]} /> : icon}{label}{n[id] && id === 'results' ? <i aria-label={`${n[id]} to decide`} /> : null}</a>)}<button type="button" className={more || [...REST, ...SET].some(x => x[0] === at) ? 'on' : ''} aria-expanded={more} onClick={() => setMore(!more)}><Face who={data.me} size={18} />More</button></nav></>)
}

/** The tabs of a place that holds several pages. Each tab has its own address, so Back and bookmarks work. */
function Sub({ at, name }: { at: string; name: string }) {
  const t = TABS[at], box = useRef<HTMLElement>(null)
  useEffect(() => { const b = box.current, on = b?.querySelector<HTMLElement>('.on'); if (b && on) b.scrollLeft = on.offsetLeft - b.offsetLeft - 16 }, [name])
  return t && t.some(x => x[0] === name) ? <nav ref={box} className="n-tabs n-sub" aria-label={NAMES[at]}>{t.map(([id, label]) => <a key={id} href={'#' + id} className={id === name ? 'on' : ''} aria-current={id === name ? 'page' : undefined}>{label}</a>)}</nav> : null
}

/** A teammate offers a job: it stands on top of every page until it is answered, so a handover does not wait behind the bell. */
function Offers() {
  const { all, act } = useStore(), person = usePerson(), mine = all.jobs.filter(j => j.pass?.to === all.me)
  return <>{mine.map(j => <div key={j.id} className="n-news offer" role="status"><p><b>{person(j.pass!.from).name} wants to pass you "{j.title}".</b> The plan, the checks and everything done so far come along.</p><Do className="n-btn sm go" run={() => act.answerPass(j.id, true)}>Take it</Do><Do className="n-btn sm quiet" run={() => act.answerPass(j.id, false)}>No</Do></div>)}</>
}
/** One line from the people who run Aurora. Closing it hides this message, not the next one. */
function News() {
  const { all } = useStore(), [shut, setShut] = useState(() => { try { return sessionStorage.getItem('aurora-news') } catch { return null } })
  if (!all.notice || shut === all.notice) return null
  return <div className="n-news" role="status"><p>{all.notice}</p><button className="n-icon" aria-label="Close this message" onClick={() => { setShut(all.notice); try { sessionStorage.setItem('aurora-news', all.notice!) } catch { /* shown again */ } }}>{I.x}</button></div>
}

/** The screens of a signed-in person. `arg` is what follows the page name: a job, a report or a tab. */
export function Inside({ name, arg }: { name: string; arg: string }) {
  const screen = () => { switch (name) {
    case 'chat': return <HomeScreen chat={arg} />; case 'handover': return <HomeScreen words={arg} hand={!arg} />; case 'review': return <HomeScreen card={arg} />; case 'queue': return <Queue />; case 'job': return <JobPage key={arg} id={arg} />
    case 'results': return <Results />; case 'result': return <Results id={arg} />; case 'reports': return <Reports id={arg} />; case 'ledger': return <LedgerPage />
    case 'space': return <Space />; case 'live': return <LivePage />; case 'flow': return <Flow id={arg} />; case 'projects': return <Projects />; case 'map': return <CodeMap key={arg} id={arg} />
    case 'agents': return <Agents />; case 'team': return <TeamPage />; case 'credits': return <Credits />; case 'plans': return <Plans />
    case 'pay': return <Pay key={arg} what={arg === 'credits' ? 'credits' : 'seats'} />; case 'paid': return <Paid />; case 'cancelled': return <Cancelled />; case 'billing': return <Billing />; case 'refund': return <Refund key={arg} short={arg === 'withdraw'} />; case 'hardy': return <HardyPage />; case 'admin': return <Admin tab={arg} />; case 'help': return <Help />; case 'overview': return <Overview />; case 'insights': return <Insights />; case 'keys': return <Keys />; case 'health': return <Health />; case 'schedule': return <Schedule />; case 'memory': return <Memory />
    case 'connections': case 'rules': case 'limits': case 'account': return <Preferences key={name} tab={name} />; case 'home': return <HomeScreen />; default: return <Lost />
  } }
  if (name === 'setup') return <Setup />
  const at = UNDER[name] ?? (NAMES[name] ? name : 'none')
  return <div className="n-app"><Side at={at} /><div className="n-right"><Top pages={PAGES} /><FlowBar /><News /><Tour /><Offers /><main className="n-main"><Sub at={at} name={name} /><div className="n-page" key={at === 'home' ? at : name + (name === 'job' ? arg : '')}>{screen()}</div></main></div><PhoneBar at={at} /></div>
}
export function where(page: string) {
  const cut = page.search(/[-/]/), raw = cut < 0 ? page : page.slice(0, cut)
  const arg = cut < 0 ? '' : page.slice(cut + 1)
  if (raw === 'preferences') return { name: PREFS.includes(arg) && arg !== 'reports' ? arg : 'connections', arg: '' }
  return { name: OLD[raw] ?? raw, arg }
}

/** The whole site. The address decides the page; a page that needs an account shows the sign-in first and then opens. */
export default function AppNext({ note }: { note?: ReactNode }) { return <Safe><Site note={note} /></Safe> }
function Site({ note }: { note?: ReactNode }) {
  const s = useSession(), { name, arg } = where(usePage())
  useEffect(() => { document.title = name ? `${NAMES[name] ?? 'Not found'} · Aurora` : 'Aurora. Hand over the job, come back to it done' }, [name])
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
