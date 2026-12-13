import type { ReactNode } from 'react'
import Account from './Account'
import Logo from './Logo'
import TickStatus from './TickStatus'

export const TABS = ['Cockpit', 'Board', 'Agents', 'Handover', 'Ledger', 'Credits'] as const
export type Tab = (typeof TABS)[number]

export default function Shell({ tab, theme, setTheme, children }: {
  tab: Tab; theme: 'dark' | 'light'; setTheme: (t: 'dark' | 'light') => void; children: ReactNode
}) {
  return (
    <div className="app">
      <header style={{ borderBottom: '1px solid var(--line)', background: 'var(--panel)' }}>
        <div className="wrap hdr">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Logo theme={theme} />
            <span style={{ fontFamily: "'Space Grotesk',Inter,sans-serif", fontWeight: 700, fontSize: 20 }}>aurora</span>
          </div>
          <span className="pill">checkout-service ▾</span>
          <nav aria-label="Aurora" style={{ display: 'flex', flexWrap: 'wrap', gap: '0 24px', fontSize: 14 }}>
            {TABS.map(t => (
              <a key={t} className={'l' + (t === tab ? ' a' : '')} href={'#/' + t.toLowerCase()} aria-current={t === tab ? 'page' : undefined}>{t}</a>
            ))}
          </nav>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 10, alignItems: 'center' }}>
            <button className="theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
              {theme === 'dark' ? '☀ Light' : '☾ Dark'}
            </button>
            <Account />
            <span style={{ display: 'flex', gap: 6 }}><span className="av">AK</span><span className="av">TS</span><span className="av">RM</span></span>
          </div>
        </div>
      </header>
      <div className="rules" role="note" aria-label="What Hardy will never do">
        <div className="wrap">
          <b>Hardy’s limits</b>
          <span className="ok">No merge to main without a human</span>
          <span className="ok">Never spends over the credit cap</span>
          <span className="ok">Never touches secrets</span>
          <TickStatus />
        </div>
      </div>
      <main className="wrap page">{children}</main>
    </div>
  )
}
