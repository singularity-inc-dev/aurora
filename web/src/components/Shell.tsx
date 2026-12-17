import type { ReactNode } from 'react'
import Account from './Account'
import Logo from './Logo'
import TickStatus from './TickStatus'
import { useSession } from '../auth'
import { RepoLink, useRepo } from './RepoLink'

export const TABS = ['Cockpit', 'Board', 'Agents', 'Handover', 'Ledger', 'Credits', 'Team'] as const
export type Tab = (typeof TABS)[number]
/** The top bar has four tabs. Screens that belong together share one tab and switch with the small bar under the header. */
export const GROUPS: Array<{ label: string; tabs: Tab[] }> = [
  { label: 'Cockpit', tabs: ['Cockpit'] },
  { label: 'Work', tabs: ['Handover', 'Board', 'Agents'] },
  { label: 'Ledger', tabs: ['Ledger'] },
  { label: 'Team', tabs: ['Team', 'Credits'] },
]

export default function Shell({ tab, theme, setTheme, children }: {
  tab: Tab | null; theme: 'dark' | 'light'; setTheme: (t: 'dark' | 'light') => void; children: ReactNode
}) {
  const s = useSession(), repo = useRepo()
  const shown = (t: Tab) => t !== 'Team' || !!(s && s.role === 'admin' && !s.demo)
  const groups = GROUPS.map(g => ({ ...g, tabs: g.tabs.filter(shown) })).filter(g => g.tabs.length > 0)
  const here = groups.find(g => tab && g.tabs.includes(tab))
  return (
    <div className="app">
      <header style={{ borderBottom: '1px solid var(--line)', background: 'var(--panel)' }}>
        <div className="wrap hdr">
          <a href="#/" aria-label="Aurora home" style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'inherit', textDecoration: 'none' }}>
            <Logo />
            <span style={{ fontFamily: "'Space Grotesk',Inter,sans-serif", fontWeight: 700, fontSize: 20 }}>aurora</span>
          </a>
          {s && <span className="pill">{s.demo ? 'DEMO · checkout-service' : s.project}{s.offline ? ' · offline demo' : ''}</span>}
          {s && <RepoLink info={repo} compact />}
          <nav aria-label="Aurora" style={{ display: 'flex', flexWrap: 'wrap', gap: '0 16px', fontSize: 14 }}>
            {s && groups.map(g => (
              <a key={g.label} className={'l' + (g === here ? ' a' : '')} href={'#/' + g.tabs[0].toLowerCase()} aria-current={g === here ? 'page' : undefined}>{g.label}</a>
            ))}
          </nav>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 10, alignItems: 'center' }}>
            <button className="theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
              {theme === 'dark' ? '☀ Light' : '☾ Dark'}
            </button>
            <Account />
          </div>
        </div>
      </header>
      <div className="rules" role="note" aria-label="What Hardy will never do">
        <div className="wrap">
          <b>Hardy’s limits</b>
          <span className="ok">No merge to main without a human</span>
          <span className="ok">Never spends over the credit cap</span>
          <span className="ok">Never touches secrets</span>
          {s && <TickStatus />}
        </div>
      </div>
      <main className="wrap page">
        {here && here.tabs.length > 1 && <nav className="sub" aria-label={`${here.label} sections`}>{here.tabs.map(t => <a key={t} className={t === tab ? 'a' : ''} href={'#/' + t.toLowerCase()} aria-current={t === tab ? 'page' : undefined}>{t}</a>)}</nav>}
        {children}
      </main>
    </div>
  )
}
