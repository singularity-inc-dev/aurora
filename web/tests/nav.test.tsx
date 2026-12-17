// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import Shell, { GROUPS, TABS } from '../src/components/Shell'
import { offlineDemo, setSession } from '../src/auth'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
const mount = async (tab: (typeof TABS)[number]) => { const el = document.createElement('div'); document.body.append(el); await act(async () => { createRoot(el).render(<Shell tab={tab} theme="dark" setTheme={() => {}}><div /></Shell>) }); return el }
const top = (el: HTMLElement) => [...el.querySelectorAll('nav[aria-label="Aurora"] a')].map(a => a.textContent)

describe('navigation', () => {
  beforeEach(() => { document.body.innerHTML = ''; vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 500 }))) })
  it('has at most 4 top-level tabs, and every screen is reachable from one of them', () => {
    expect(GROUPS.length).toBeLessThanOrEqual(4)
    expect(GROUPS.flatMap(g => g.tabs).sort()).toEqual([...TABS].sort())
  })
  it('demo user and real admin both see the same 4 tabs (the Team tab holds Credits for everyone, People for admins)', async () => {
    setSession(offlineDemo('Tom'))
    expect(top(await mount('Cockpit'))).toEqual(['Cockpit', 'Work', 'Ledger', 'Team'])
    document.body.innerHTML = ''
    setSession({ ...offlineDemo('Maya'), demo: false, offline: false, role: 'admin', project: 'Acme', projectId: 'p1', token: 'x' })
    expect(top(await mount('Cockpit'))).toEqual(['Cockpit', 'Work', 'Ledger', 'Team'])
  })
  it('screens that share a tab switch with a small section bar, and the tab stays highlighted', async () => {
    setSession(offlineDemo('Tom'))
    const el = await mount('Board')
    const sub = [...el.querySelectorAll('nav.sub a')].map(a => a.textContent)
    expect(sub).toEqual(['Handover', 'Board', 'Agents'])
    expect(el.querySelector('nav[aria-label="Aurora"] a[aria-current=page]')?.textContent).toBe('Work')
    expect(el.querySelector('nav.sub a[aria-current=page]')?.textContent).toBe('Board')
  })
  it('the Cockpit has no section bar', async () => {
    setSession(offlineDemo('Tom'))
    expect((await mount('Cockpit')).querySelector('nav.sub')).toBeNull()
  })
})
