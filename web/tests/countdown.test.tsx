// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act, memo, useState } from 'react'
import { Countdown } from '../src/landing/Countdown'
import { COUNTDOWN_TARGET } from '../src/config'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
const T = Date.parse(COUNTDOWN_TARGET)
let renders = 0
const Sibling = memo(function Sibling() { renders++; return <p>sibling</p> })
function Page() { const [n] = useState(0); return <div data-n={n}><Sibling /><Countdown /></div> }
const read = (el: HTMLElement) => [...el.querySelectorAll('.lp-digit-tick')].map(x => Number(x.textContent))
let root: Root, el: HTMLElement
const mount = async () => { el = document.createElement('div'); document.body.append(el); root = createRoot(el); await act(async () => { root.render(<Page />) }) }

describe('countdown', () => {
  beforeEach(() => { document.body.innerHTML = ''; renders = 0; location.hash = '#/'; vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: T - (2 * 86400 + 3 * 3600 + 4 * 60 + 5) * 1000 }) })
  afterEach(() => { vi.useRealTimers() })

  it('the target is the one constant', () => { expect(COUNTDOWN_TARGET).toBe('2027-02-01T23:59:59+05:30') })
  it('the very first paint already shows the right time (no 00:00:00 flash)', async () => {
    const e = document.createElement('div'); document.body.append(e)
    // render once, synchronously, before any timer has fired
    const html = await (async () => { let out = ''; await act(async () => { createRoot(e).render(<Countdown />) }); out = e.textContent ?? ''; return out })()
    expect(html).toContain('2Days'); expect(html).toContain('03Hours'); expect(html).toContain('04Minutes'); expect(html).toContain('05Seconds')
    expect(html).not.toContain('Pilots are open')
  })
  it('drops by exactly one second each second, always from the clock', async () => {
    await mount()
    expect(read(el)).toEqual([2, 3, 4, 5])
    await act(async () => { vi.advanceTimersByTime(8) }) // the first tick is aimed just past the second boundary
    for (let i = 1; i <= 3; i++) { await act(async () => { vi.advanceTimersByTime(1000) }); expect(read(el)).toEqual([2, 3, 4, 5 - i]) }
    // a long gap (a sleeping tab) is not "counted": the next tick shows the real time
    await act(async () => { vi.setSystemTime(Date.now() + 60_000); vi.advanceTimersByTime(1000) })
    expect(read(el)[2]).toBe(3) // 4 min 2 s -> 3 min 5x s ... recalculated from the clock
  })
  it('never touches the URL or the hash, never scrolls, never fetches, and its ticks do not re-render the page around it', async () => {
    const fetchSpy = vi.fn(); vi.stubGlobal('fetch', fetchSpy)
    const scroll = vi.fn(); window.scrollTo = scroll as any
    const url = location.href, hist = vi.spyOn(history, 'pushState'), rep = vi.spyOn(history, 'replaceState')
    await mount()
    const before = renders
    for (let i = 0; i < 5; i++) await act(async () => { vi.advanceTimersByTime(1000) })
    expect(renders).toBe(before)                       // the sibling did not re-render
    expect(location.href).toBe(url); expect(location.hash).toBe('#/')
    expect(hist).not.toHaveBeenCalled(); expect(rep).not.toHaveBeenCalled(); expect(scroll).not.toHaveBeenCalled(); expect(fetchSpy).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
  it('cannot be changed by the URL, the query string or localStorage', async () => {
    history.replaceState(null, '', '/?launch=2000-01-01&target=2000-01-01#/')
    try { localStorage.setItem('launch', '2000-01-01T00:00:00Z'); localStorage.setItem('COUNTDOWN_TARGET', '2000-01-01T00:00:00Z') } catch { /* ignore */ }
    await mount()
    expect(read(el)).toEqual([2, 3, 4, 5]); expect(el.textContent).not.toContain('Pilots are open')
    history.replaceState(null, '', '/')
  })
  it('stops at zero, shows "Pilots are open" and the Beta Version button, and never goes negative', async () => {
    vi.setSystemTime(T - 2000)
    await mount()
    await act(async () => { vi.advanceTimersByTime(1100) })
    await act(async () => { vi.advanceTimersByTime(5000) })
    expect(el.textContent).toContain('Pilots are open')
    expect(el.textContent).not.toMatch(/-\d/)
    expect(el.querySelector('[role=timer]')).toBeNull()
    expect([...el.querySelectorAll('a')].some(a => a.textContent === 'Beta Version')).toBe(true)
    await act(async () => { vi.advanceTimersByTime(60_000) })
    expect(el.textContent).toContain('Pilots are open')
    expect(vi.getTimerCount()).toBe(0)                 // nothing keeps ticking once it is zero
  })
  it('cleans its timer up when it unmounts', async () => {
    await mount()
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    await act(async () => { root.unmount() })
    expect(vi.getTimerCount()).toBe(0)
  })
})
