// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import Landing from '../src/pages/Landing'
import { remaining } from '../src/countdown'
import { COUNTDOWN_TARGET } from '../src/config'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
const T = Date.parse(COUNTDOWN_TARGET)
const mount = async (now: number) => { const el = document.createElement('div'); document.body.append(el); await act(async () => { createRoot(el).render(<Landing now={() => now} />) }); return el }

describe('countdown', () => {
  it('counts down and reports live at and after the target', () => {
    expect(remaining('2030-01-02T00:00:00Z', Date.parse('2030-01-01T00:00:00Z'))).toEqual({ live: false, days: 1, hours: 0, minutes: 0, seconds: 0 })
    expect(remaining('2030-01-01T00:00:00Z', Date.parse('2030-01-01T00:00:00Z')).live).toBe(true)
    expect(remaining('not a date', 0).live).toBe(true)
  })
})
describe('landing page', () => {
  beforeEach(() => { document.body.innerHTML = ''; vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 500 }))) })
  it('before the date: shows the timer and a demo button, not "Live now"', async () => {
    const el = await mount(T - 5 * 86400_000)
    expect(el.querySelector('[role=timer]')).toBeTruthy()
    expect(el.textContent).not.toContain('Live now')
    expect([...el.querySelectorAll('button')].some(b => /Try the demo/.test(b.textContent ?? ''))).toBe(true)
  })
  it('after the date: shows "Live now" and an Open app link into the app', async () => {
    const el = await mount(T + 1000)
    expect(el.textContent).toContain('Live now')
    expect(el.querySelector('[role=timer]')).toBeNull()
    expect([...el.querySelectorAll('a')].filter(a => a.textContent === 'Open app' && a.getAttribute('href') === '#/cockpit').length).toBeGreaterThan(0)
  })
})
