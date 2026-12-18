// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import Shell from '../src/components/Shell'
import { SIDEBAR_KEY } from '../src/components/Sidebar'
import { setSession } from '../src/auth'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const mount = async (tab: any = 'Cockpit', role: 'admin' | 'member' = 'admin') => {
  setSession({ token: 't', name: 'Ana', owner: 'ana', role, projectId: 'test-team', project: 'test-team' })
  const el = document.createElement('div'); document.body.append(el)
  await act(async () => { createRoot(el).render(<Shell tab={tab} theme="dark" setTheme={() => {}}><p>page</p></Shell>) })
  return el
}
const side = (el: HTMLElement) => el.querySelector('aside.side') as HTMLElement
const toggle = (el: HTMLElement) => el.querySelector('.side-toggle') as HTMLButtonElement
const click = async (n: Element) => { await act(async () => { (n as HTMLElement).click() }) }

describe('sidebar', () => {
  beforeEach(() => { document.body.innerHTML = ''; localStorage.clear(); sessionStorage.clear(); vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 401 }))) })

  it('starts collapsed with four icon items and no labels', async () => {
    const el = await mount()
    expect(side(el).classList.contains('open')).toBe(false)
    const items = side(el).querySelectorAll('.side-item')
    expect([...items].map(i => i.getAttribute('data-tip'))).toEqual(['Cockpit', 'Work', 'Ledger', 'Team'])
    expect(side(el).textContent).not.toContain('Beta Version')
    expect(toggle(el).getAttribute('aria-expanded')).toBe('false')
  })
  it('marks the active item with aria-current', async () => {
    const el = await mount('Ledger')
    const cur = side(el).querySelectorAll('[aria-current="page"]')
    expect(cur.length).toBe(1); expect(cur[0].getAttribute('data-tip')).toBe('Ledger')
  })
  it('clicking any item opens that screen and expands; the expanded panel has the badge, theme and account', async () => {
    const el = await mount()
    const ledger = [...side(el).querySelectorAll('.side-item')].find(i => i.getAttribute('data-tip') === 'Ledger')!
    expect(ledger.getAttribute('href')).toBe('#/ledger')
    await click(ledger)
    expect(side(el).classList.contains('open')).toBe(true)
    expect(toggle(el).getAttribute('aria-expanded')).toBe('true')
    expect(side(el).textContent).not.toContain('Beta Version') // the page top carries the pill, the sidebar only the logo and wordmark
    expect(side(el).querySelector('.brand-word')!.textContent).toBe('aurora')
    expect(side(el).textContent).toMatch(/Light|Dark/)
    expect(side(el).textContent).toContain('Ana')
    expect(side(el).textContent).toContain('test-team')
  })
  it('the chevron collapses it again, and the choice is remembered', async () => {
    const el = await mount()
    await click(toggle(el)); expect(localStorage.getItem(SIDEBAR_KEY)).toBe('open')
    await click(toggle(el)); expect(localStorage.getItem(SIDEBAR_KEY)).toBe('closed')
    await click(toggle(el))
    document.body.innerHTML = ''
    const again = await mount()
    expect(side(again).classList.contains('open')).toBe(true)  // a fresh mount reads the saved choice
  })
  it('still works when storage is blocked', async () => {
    const el = await mount()
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    await click(toggle(el))
    expect(side(el).classList.contains('open')).toBe(true)
    spy.mockRestore()
  })
  it('the account menu has Sign out', async () => {
    const el = await mount()
    await click(toggle(el))
    const btn = [...side(el).querySelectorAll('button')].find(b => b.getAttribute('aria-haspopup') === 'menu')!
    await click(btn)
    expect(document.body.querySelector('[role=menu]')?.textContent).toContain('Sign out')
  })
  it('members get the Team item for Credits only (no Team page); the bottom bar has the same items', async () => {
    const el = await mount('Cockpit', 'member')
    const team = [...side(el).querySelectorAll('.side-item')].find(i => i.getAttribute('data-tip') === 'Team')!
    expect(team.getAttribute('href')).toBe('#/credits')
    const admin = await mount('Cockpit', 'admin')
    expect([...admin.querySelectorAll('.side-item')].find(i => i.getAttribute('data-tip') === 'Team')!.getAttribute('href')).toBe('#/team')
    expect(el.querySelectorAll('.bottombar a').length).toBe(4)
  })
  it('Credits sits under the Team item as a section', async () => {
    const el = await mount('Credits')
    expect(side(el).querySelector('[aria-current="page"]')?.getAttribute('data-tip')).toBe('Team')
    expect(el.querySelector('nav.sub')?.textContent).toContain('Credits')
  })
  it('the old limits strip and tick text are gone', async () => {
    const el = await mount()
    expect(el.textContent).not.toMatch(/Hardy.s limits|Tick/)
  })
})

describe('signed-in header', () => {
  it('has no brand lockup: only the small Beta Version pill at the top; the logo lives in the sidebar', async () => {
    const el = await mount()
    expect(el.querySelectorAll('[data-brand]').length).toBe(1)                       // the sidebar's, nothing else
    expect(side(el).querySelector('[data-brand]')).toBeTruthy()
    expect(el.querySelector('main .topline .pill.beta')!.textContent).toBe('Beta Version')
    expect(el.querySelector('main [data-brand]')).toBeNull()
    expect(el.querySelector('.mtop [data-brand]')).toBeNull()
  })
  it('the collapsed sidebar shows the icon only; expanded it shows icon and wordmark', async () => {
    const el = await mount()
    expect(side(el).querySelector('[data-brand-icon]')).toBeTruthy(); expect(side(el).querySelector('.brand-word')).toBeNull()
    await click(toggle(el)); expect(side(el).querySelector('.brand-word')).toBeTruthy()
  })
})
