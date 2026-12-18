import { useEffect, useState, type ReactElement } from 'react'
import Shell, { TABS, type Tab } from './components/Shell'
import Cockpit from './pages/Cockpit'
import Handover from './pages/Handover'
import Ledger from './pages/Ledger'
import Credits from './pages/Credits'
import Team from './pages/Team'
import Start from './pages/Start'
import Gate from './pages/Gate'
import Landing, { LANDING_TITLE } from './landing/Landing'
import { useSession } from './auth'
import { STORAGE_MESSAGE, useStorageDown } from './storage'

const pages: Record<Tab, () => ReactElement> = { Cockpit, Handover, Ledger, Credits, Team }
const isHome = () => location.hash === '' || location.hash === '#' || location.hash === '#/'
const isPrivacy = () => location.hash === '#/privacy'
const isStart = () => location.hash === '#/start'
const fromHash = (): Tab => TABS.find(t => '#/' + t.toLowerCase() === location.hash) ?? 'Cockpit'

export default function App() {
  const [tab, setTab] = useState<Tab>(fromHash)
  const [home, setHome] = useState(isHome)
  const [privacy, setPrivacy] = useState(isPrivacy)
  const [start, setStart] = useState(isStart)
  const [theme, setThemeState] = useState<'dark' | 'light'>(() => (document.documentElement.dataset.theme as 'dark' | 'light') || 'dark')
  useEffect(() => { const h = () => { setTab(fromHash()); setHome(isHome()); setPrivacy(isPrivacy()); setStart(isStart()); window.scrollTo(0, 0) }; window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h) }, [])
  useEffect(() => { document.title = home ? LANDING_TITLE : privacy ? 'Privacy · Aurora' : start ? 'Aurora · Set up' : `Aurora · ${tab}` }, [tab, home, privacy, start])
  const setTheme = (t: 'dark' | 'light') => { document.documentElement.dataset.theme = t; try { localStorage.setItem('aurora-theme', t) } catch {} setThemeState(t) }
  const s = useSession()
  const storageDown = useStorageDown()
  const Page = pages[tab]
  if (home) return <Landing />
  if (privacy) return <Landing page="privacy" />
  // Nobody signed in: only the sign-in / create-team screen. Every team needs a PIN.
  const banner = storageDown && <div role="alert" className="storage-banner">{STORAGE_MESSAGE}</div>
  // With no storage nothing can be saved: the banner says so and the fieldset switches every form control inside it off.
  const guard = (inner: ReactElement) => <>{banner}<fieldset disabled={storageDown} className="storage-guard">{inner}</fieldset></>
  if (!s) return guard(<Gate theme={theme} setTheme={setTheme} />)
  return guard(<Shell tab={start ? null : tab} theme={theme} setTheme={setTheme}>{start ? <Start /> : <Page />}</Shell>)
}
