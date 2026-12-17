import { useEffect, useState, type ReactElement } from 'react'
import Shell, { TABS, type Tab } from './components/Shell'
import Cockpit from './pages/Cockpit'
import Board from './pages/Board'
import Agents from './pages/Agents'
import Handover from './pages/Handover'
import Ledger from './pages/Ledger'
import Credits from './pages/Credits'
import Team from './pages/Team'
import Welcome from './pages/Welcome'
import Landing, { LANDING_TITLE } from './landing/Landing'
import { useSession } from './auth'

const pages: Record<Tab, () => ReactElement> = { Cockpit, Board, Agents, Handover, Ledger, Credits, Team }
const isHome = () => location.hash === '' || location.hash === '#' || location.hash === '#/'
const isPrivacy = () => location.hash === '#/privacy'
const fromHash = (): Tab => TABS.find(t => '#/' + t.toLowerCase() === location.hash) ?? 'Cockpit'

export default function App() {
  const [tab, setTab] = useState<Tab>(fromHash)
  const [home, setHome] = useState(isHome)
  const [privacy, setPrivacy] = useState(isPrivacy)
  const [theme, setThemeState] = useState<'dark' | 'light'>(() => (document.documentElement.dataset.theme as 'dark' | 'light') || 'dark')
  useEffect(() => { const h = () => { setTab(fromHash()); setHome(isHome()); setPrivacy(isPrivacy()); window.scrollTo(0, 0) }; window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h) }, [])
  useEffect(() => { document.title = home ? LANDING_TITLE : privacy ? 'Privacy · Aurora' : `Aurora · ${tab}` }, [tab, home, privacy])
  const setTheme = (t: 'dark' | 'light') => { document.documentElement.dataset.theme = t; try { localStorage.setItem('aurora-theme', t) } catch {} setThemeState(t) }
  const s = useSession()
  const Page = pages[tab]
  if (home) return <Landing />
  if (privacy) return <Landing page="privacy" />
  // Nobody signed in: only the sign-in screen. Every real team needs a PIN; the demo is a labelled button.
  if (!s) return <Shell tab={null} theme={theme} setTheme={setTheme}><Welcome /></Shell>
  return <Shell tab={tab} theme={theme} setTheme={setTheme}><Page /></Shell>
}
