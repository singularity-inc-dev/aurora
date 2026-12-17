// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import Landing from '../src/landing/Landing'
import { COUNTDOWN_TARGET } from '../src/config'
import { getTimeLeft, parseLaunchAt } from '../src/landing/countdown'
import { scopeLanding } from '../vite.config'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
// The 3D scene needs WebGL; the page must work without it (it falls back to the CSS aurora).
vi.mock('../src/landing/scene/HeroScene', () => { throw new Error('no webgl in tests') })

const T = Date.parse(COUNTDOWN_TARGET)
const mount = async (page: 'home' | 'privacy' = 'home') => { const el = document.createElement('div'); document.body.append(el); await act(async () => { createRoot(el).render(<Landing page={page} />) }); return el }

describe('landing page (the standalone page, ported)', () => {
  beforeEach(() => { document.body.innerHTML = ''; location.hash = '#/'; vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 500 }))) })
  afterEach(() => { vi.useRealTimers() })

  it('has the original sections and copy', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T - 5 * 86400_000 })
    const el = await mount()
    const t = el.textContent ?? ''
    expect(el.querySelector('h1')?.textContent).toContain('night shift.')
    for (const s of ['The problem', 'How it works', 'Built for trust', 'Questions.', 'Write the note', 'The agent works overnight', 'Approve from the handback', 'Owner-only approval', 'Honest results', 'What do I need?', 'Pilots are free.']) expect(t).toContain(s)
    expect(el.querySelectorAll('.lp-step').length).toBe(3)
    expect(el.querySelectorAll('details').length).toBe(4)
    expect(el.querySelector('.lp')).toBeTruthy()
  })
  it('before the date: the original timer runs, with a demo link and no "Pilots are open"', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T - 5 * 86400_000 })
    const el = await mount()
    expect(el.querySelector('[role=timer]')).toBeTruthy()
    expect(el.textContent).not.toContain('Pilots are open')
    expect([...el.querySelectorAll('button')].some(b => /Try the demo/.test(b.textContent ?? ''))).toBe(true)
  })
  it('after the date: "Pilots are open" and an Open app link into the app', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T + 1000 })
    const el = await mount()
    expect(el.textContent).toContain('Pilots are open')
    expect(el.querySelector('[role=timer]')).toBeNull()
    expect([...el.querySelectorAll('a')].filter(a => a.textContent === 'Open app' && a.getAttribute('href') === '#/cockpit').length).toBeGreaterThan(0)
  })
  it('"Try the demo" signs in to the demo team (offline fallback) and opens the app', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T - 86400_000 })
    const el = await mount()
    const b = [...el.querySelectorAll('button')].find(x => /Try the demo/.test(x.textContent ?? ''))!
    await act(async () => { b.click() })
    await vi.waitFor(() => expect(location.hash).toBe('#/cockpit'))
  })
  it('section links scroll and never change the URL hash (the app routes on it)', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T - 86400_000 })
    const el = await mount()
    const spy = vi.fn(); (document.getElementById('faq') as HTMLElement).scrollIntoView = spy
    const a = [...el.querySelectorAll('a')].find(x => x.textContent === 'FAQ')!
    await act(async () => { a.click() })
    expect(spy).toHaveBeenCalled()
    expect(location.hash).toBe('#/')
  })
  it('the privacy page is part of it', async () => {
    const el = await mount('privacy')
    expect(el.textContent).toContain('What we store, and why.')
  })
  it('an unreadable COUNTDOWN date falls back to the original launch date, not to "live"', () => {
    expect(parseLaunchAt('nonsense')).toBe(Date.parse('2027-02-01T23:59:59+05:30'))
    expect(getTimeLeft(parseLaunchAt(COUNTDOWN_TARGET), T + 1).done).toBe(true)
  })
})

describe('landing CSS stays inside .lp', () => {
  it('prefixes top-level selectors, drops layers, keeps html.lp-mode, leaves keyframes alone', async () => {
    const root: any = { source: { input: { file: '/x/src/landing/landing.css' } }, nodes: [] }
    const mkRule = (selectors: string[], parent: any) => ({ type: 'rule', selectors, parent })
    const flat = mkRule(['.btn', 'body', ':root', '.lp', '.lp .lp-x'], root); const pre = mkRule(['html.lp-mode body'], root); const kf = { type: 'atrule', name: 'keyframes', parent: root }; const inKf = mkRule(['from'], kf)
    const rules = [flat, pre, inKf]
    root.walkAtRules = () => {}; root.walkRules = (cb: (r: any) => void) => rules.forEach(cb)
    scopeLanding().OnceExit(root)
    expect(flat.selectors).toEqual(['.lp .btn', '.lp', '.lp .lp-x'])
    expect(pre.selectors).toEqual(['html.lp-mode body'])
    expect(inKf.selectors).toEqual(['from'])
  })
  it('ignores every other stylesheet', () => {
    const root: any = { source: { input: { file: '/x/src/theme.css' } }, walkRules: vi.fn(), walkAtRules: vi.fn() }
    scopeLanding().OnceExit(root)
    expect(root.walkRules).not.toHaveBeenCalled()
  })
})
