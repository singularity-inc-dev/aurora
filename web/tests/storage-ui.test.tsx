// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import App from '../src/App'
import { setStorageDown } from '../src/storage'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
beforeEach(() => { document.body.innerHTML = ''; location.hash = '#/cockpit'; setStorageDown(false); sessionStorage.clear() })
afterEach(() => { vi.unstubAllGlobals(); setStorageDown(false) })

describe('storage banner', () => {
  it('when the server says storage is not connected: a full-width banner, and every form control is switched off', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ green: false, storage: 'missing', storageOk: false }), { status: 503 })))
    const el = document.createElement('div'); document.body.append(el)
    await act(async () => { createRoot(el).render(<App />) }); await act(async () => { await Promise.resolve() })
    const b = el.querySelector('.storage-banner')!
    expect(b.textContent).toBe('Storage is not connected. Nothing you enter can be saved.'); expect(b.getAttribute('role')).toBe('alert')
    expect((el.querySelector('fieldset.storage-guard') as HTMLFieldSetElement).disabled).toBe(true)
  })
  it('when storage is fine there is no banner and the forms are on', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ green: true, storage: 'supabase', storageOk: true }), { status: 200 })))
    const el = document.createElement('div'); document.body.append(el)
    await act(async () => { createRoot(el).render(<App />) }); await act(async () => { await Promise.resolve() })
    expect(el.querySelector('.storage-banner')).toBeNull(); expect((el.querySelector('fieldset.storage-guard') as HTMLFieldSetElement).disabled).toBe(false)
  })
})
