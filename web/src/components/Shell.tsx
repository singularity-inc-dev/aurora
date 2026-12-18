import type { ReactNode } from 'react'
import Sidebar, { BottomBar, ICONS, useSidebar, type NavItem } from './Sidebar'
import { setSession, useSession } from '../auth'
import { useTick } from '../useTick'
import { useGithubReturn } from '../githubReturn'
import { Note } from './SetupForms'
import { EmailNotice, TransferBanner } from './Account'

export const TABS = ['Cockpit', 'Handover', 'Ledger', 'Credits', 'Team'] as const
export type Tab = (typeof TABS)[number]
/** Four sidebar items. Screens that belong together share one item and switch with the small bar above the page. */
export const GROUPS: Array<{ label: 'Cockpit' | 'Work' | 'Ledger' | 'Team'; tabs: Tab[] }> = [
  { label: 'Cockpit', tabs: ['Cockpit'] },
  { label: 'Work', tabs: ['Handover'] },
  { label: 'Ledger', tabs: ['Ledger'] },
  { label: 'Team', tabs: ['Team', 'Credits'] },
]

export default function Shell({ tab, theme, setTheme, children }: {
  tab: Tab | null; theme: 'dark' | 'light'; setTheme: (t: 'dark' | 'light') => void; children: ReactNode
}) {
  const s = useSession()
  const { open, setOpen } = useSidebar()
  const [gh, closeGh] = useGithubReturn()
  useTick() // Hardy's tick does real work on the server; it runs here with nothing shown
  const shown = (t: Tab) => t !== 'Team' || !!(s && s.role === 'admin')
  const groups = GROUPS.map(g => ({ ...g, tabs: g.tabs.filter(shown) })).filter(g => g.tabs.length > 0)
  const here = groups.find(g => tab && g.tabs.includes(tab))
  const items: NavItem[] = groups.map(g => ({ label: g.label, href: '#/' + g.tabs[0].toLowerCase(), icon: ICONS[g.label] }))
  return (
    <div className="app" style={{ ['--sw' as string]: open ? '208px' : '48px' }}>
      <Sidebar items={items} activeLabel={here?.label ?? null} open={open} setOpen={setOpen} theme={theme} setTheme={setTheme} />
      <header className="mtop">
        <span className="pill beta" title="Aurora is in Beta">Beta Version</span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <button className="theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>{theme === 'dark' ? '☀' : '☾'}</button>
          <button className="theme" onClick={() => setSession(null)}>Sign out</button>
        </span>
      </header>
      <main className="main wrap page">
        <div className="topline"><span className="pill beta" title="Aurora is in Beta">Beta Version</span></div>
        {here && here.tabs.length > 1 && <nav className="sub" aria-label={`${here.label} sections`}>{here.tabs.map(t => <a key={t} className={t === tab ? 'a' : ''} href={'#/' + t.toLowerCase()} aria-current={t === tab ? 'page' : undefined}>{t}</a>)}</nav>}
        {gh && <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><div style={{ flex: 1 }}><Note kind={gh.kind}>{gh.text}</Note></div><button className="chip" onClick={closeGh} aria-label="Dismiss">×</button></div>}
        <EmailNotice tab={tab} /><TransferBanner />
        {children}
      </main>
      <BottomBar items={items} activeLabel={here?.label ?? null} />
    </div>
  )
}
