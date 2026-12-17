import { useEffect, useRef, useState } from 'react'
import Logo from './Logo'
import { RepoLink, useRepo } from './RepoLink'
import { setSession, useSession } from '../auth'

export type NavItem = { label: string; href: string; icon: React.ReactNode }
const svg = (d: React.ReactNode) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
export const ICONS = {
  Cockpit: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 12l4-4" /><path d="M7 12h.01M12 7v.01M17 12h.01" /></>),
  Work: svg(<><path d="M4 7h12" /><path d="M12 3l4 4-4 4" /><path d="M20 17H8" /><path d="M12 13l-4 4 4 4" /></>),
  Ledger: svg(<><path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3V4z" /><path d="M9 9h6M9 13h6" /></>),
  Team: svg(<><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M16 5.2a3 3 0 010 5.6M18 14.5c1.7.8 3 2.6 3 5.5" /></>),
}
export const SIDEBAR_KEY = 'aurora-sidebar'
export const readSidebar = (): boolean => { try { return localStorage.getItem(SIDEBAR_KEY) === 'open' } catch { return false } }
const writeSidebar = (open: boolean) => { try { localStorage.setItem(SIDEBAR_KEY, open ? 'open' : 'closed') } catch { /* private mode: the choice just is not remembered */ } }

/** Collapsed (64px): logo and four icons. Choosing any item opens that screen and expands to 240px. A chevron collapses it again. */
export function useSidebar() {
  const [open, setOpenState] = useState(readSidebar)
  const setOpen = (o: boolean) => { setOpenState(o); writeSidebar(o) }
  return { open, setOpen }
}

export default function Sidebar({ items, activeLabel, open, setOpen, theme, setTheme }: {
  items: NavItem[]; activeLabel: string | null; open: boolean; setOpen: (o: boolean) => void; theme: 'dark' | 'light'; setTheme: (t: 'dark' | 'light') => void
}) {
  const s = useSession(), repo = useRepo()
  const [menu, setMenu] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const out = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setMenu(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false) }
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc) }
  }, [menu])
  return (
    <aside className={'side' + (open ? ' open' : '')} aria-label="Aurora">
      <a className="side-logo" href="#/" aria-label="Aurora home" data-tip="Aurora home"><Logo />{open && <span className="side-word">aurora</span>}</a>
      <nav aria-label="Main" className="side-nav">
        {items.map(it => (
          <a key={it.label} className={'side-item' + (it.label === activeLabel ? ' a' : '')} href={it.href} aria-current={it.label === activeLabel ? 'page' : undefined}
            aria-label={open ? undefined : it.label} data-tip={it.label} onClick={() => setOpen(true)}>
            {it.icon}{open && <span>{it.label}</span>}
          </a>))}
      </nav>
      {open && s && (
        <div className="side-panel">
          <div className="side-proj"><span className="cap">Project</span><strong style={{ overflowWrap: 'anywhere' }}>{s.project}</strong>
            {repo?.repoUrl ? <RepoLink info={repo} /> : s.role === 'admin' ? <a className="cap" href="#/team" style={{ color: 'var(--atext)' }}>Link a GitHub repo</a> : <span className="cap">No repo linked</span>}</div>
          <span className="pill beta" title="Aurora is in Beta">Beta Version</span>
          <button className="theme" style={{ width: '100%' }} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>{theme === 'dark' ? '☀ Light' : '☾ Dark'}</button>
          <div ref={box} style={{ position: 'relative' }}>
            <button className="theme" style={{ width: '100%', textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu(!menu)}>{s.name} ▴</button>
            {menu && (
              <div role="menu" aria-label="Account" className="panel side-menu">
                <div><strong>{s.name}</strong> <span className="pill">{s.role}</span></div>
                <div className="cap">Team: {s.project}</div>
                {s.role === 'admin' && <a className="l" role="menuitem" href="#/team" onClick={() => setMenu(false)}>Manage team →</a>}
                <button className="btn" role="menuitem" style={{ minHeight: 40 }} onClick={() => { setSession(null); setMenu(false) }}>Sign out</button>
              </div>)}
          </div>
        </div>)}
      <button className="side-toggle" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Collapse the sidebar' : 'Expand the sidebar'} data-tip={open ? '' : 'Expand'}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: open ? 'none' : 'rotate(180deg)', transition: 'transform .2s' }}><path d="M15 6l-6 6 6 6" /></svg>
      </button>
    </aside>
  )
}

/** Under 768px: the same four icons in a bar at the bottom. No expansion. */
export function BottomBar({ items, activeLabel }: { items: NavItem[]; activeLabel: string | null }) {
  return (
    <nav className="bottombar" aria-label="Main">
      {items.map(it => (
        <a key={it.label} className={'bb-item' + (it.label === activeLabel ? ' a' : '')} href={it.href} aria-current={it.label === activeLabel ? 'page' : undefined} aria-label={it.label}>{it.icon}<span>{it.label}</span></a>))}
    </nav>
  )
}
