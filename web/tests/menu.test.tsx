// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import Account from '../src/components/Account'
import { offlineDemo, setSession, getSession } from '../src/auth'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
const mount = async () => { const el = document.createElement('div'); document.body.append(el); await act(async () => { createRoot(el).render(<Account />) }); return el }
const btn = (t: RegExp, root: ParentNode = document) => [...root.querySelectorAll('button')].find(b => t.test(b.textContent ?? '')) as HTMLButtonElement

describe('account menu (storage down)', () => {
  beforeEach(() => { document.body.innerHTML = ''; vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 500 }))); setSession({ ...offlineDemo('Tom'), offline: false, token: 'x' }) })
  it('opens and lists switch user, team, repo, exit', async () => {
    await mount()
    await act(async () => { btn(/Tom · Demo/).click() })
    const d = document.querySelector('[role=dialog]')!
    expect(d).toBeTruthy()
    for (const n of ['Asha', 'Tom', 'Rui']) expect(btn(new RegExp('^' + n + '$'), d)).toBeTruthy()
    expect(d.textContent).toContain('GitHub repo')
    expect(d.querySelector('a')!.getAttribute('href')).toBe('https://github.com/hemanphadvas/operon-ai-procurement')
    expect(d.querySelector('input')).toBeNull() // demo repo is read-only
    expect(btn(/Exit demo/, d)).toBeTruthy()
  })
  it('switches user even when the backend fails', async () => {
    await mount()
    await act(async () => { btn(/Tom · Demo/).click() })
    await act(async () => { btn(/^Rui$/, document).click() })
    expect(getSession()?.name).toBe('Rui')
    expect(getSession()?.demo).toBe(true)
  })
})
