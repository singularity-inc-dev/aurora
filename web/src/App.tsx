import { useEffect, useState, type ReactElement } from 'react'
import Shell, { TABS, type Tab } from './components/Shell'
import Cockpit from './pages/Cockpit'
import Board from './pages/Board'
import Agents from './pages/Agents'
import Handover from './pages/Handover'
import Ledger from './pages/Ledger'
import Credits from './pages/Credits'

const pages: Record<Tab, () => ReactElement> = { Cockpit, Board, Agents, Handover, Ledger, Credits }
const fromHash = (): Tab => TABS.find(t => '#/' + t.toLowerCase() === location.hash) ?? 'Cockpit'

export default function App() {
  const [tab, setTab] = useState<Tab>(fromHash)
  const [theme, setThemeState] = useState<'dark' | 'light'>(() => (document.documentElement.dataset.theme as 'dark' | 'light') || 'dark')
  useEffect(() => { const h = () => { setTab(fromHash()); window.scrollTo(0, 0) }; window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h) }, [])
  useEffect(() => { document.title = `Aurora · ${tab}` }, [tab])
  const setTheme = (t: 'dark' | 'light') => { document.documentElement.dataset.theme = t; try { localStorage.setItem('aurora-theme', t) } catch {} setThemeState(t) }
  const Page = pages[tab]
  return <Shell tab={tab} theme={theme} setTheme={setTheme}><Page /></Shell>
}
