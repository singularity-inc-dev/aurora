// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act, useState } from 'react'
import { Dropdown, MenuButton } from '../src/components/Dropdown'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
const OPTS = [{ value: 'member', label: 'Member' }, { value: 'admin', label: 'Admin' }, { value: 'viewer', label: 'Viewer', disabled: true }, { value: 'owner', label: 'Owner' }]
let root: Root, el: HTMLElement, picked: string[]
const Demo = () => { const [v, setV] = useState('member'); return <div><label htmlFor="r">Role</label><Dropdown id="r" label="Role" value={v} onChange={x => { picked.push(x); setV(x) }} options={OPTS} /><input id="next" /></div> }
const mount = async (node: React.ReactNode = <Demo />) => { el = document.createElement('div'); document.body.append(el); root = createRoot(el); await act(async () => { root.render(node) }) }
const trigger = () => el.querySelector('#r') as HTMLButtonElement
const list = () => document.body.querySelector('[role=listbox]') as HTMLElement | null
const flush = async () => { await act(async () => { await new Promise(r => setTimeout(r, 170)) }) }
const key = async (target: Element, k: string) => { await act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })) }) }

beforeEach(() => { document.body.innerHTML = ''; picked = [] })
afterEach(async () => { vi.restoreAllMocks(); await act(async () => { root?.unmount() }); await act(async () => { await new Promise(r => setTimeout(r, 170)) }) })

describe('Dropdown', () => {
  it('is a button with listbox semantics; the list is drawn in a portal on <body>, not inside the card', async () => {
    await mount()
    expect(trigger().getAttribute('aria-haspopup')).toBe('listbox'); expect(trigger().getAttribute('aria-expanded')).toBe('false'); expect(trigger().textContent).toContain('Member')
    expect(document.querySelector('label[for=r]')).toBeTruthy()
    await act(async () => { trigger().click() }); await flush()
    const l = list()!
    expect(l.parentElement).toBe(document.body); expect(el.contains(l)).toBe(false)
    expect(trigger().getAttribute('aria-expanded')).toBe('true')
    expect([...l.querySelectorAll('[role=option]')].map(o => [o.textContent, o.getAttribute('aria-selected')])).toEqual([['Member✓', 'true'], ['Admin', 'false'], ['Viewer', 'false'], ['Owner', 'false']])
    expect(l.style.position).toBe('fixed')
  })
  it('arrow keys skip disabled options; Enter picks; the list closes and focus returns to the trigger', async () => {
    await mount()
    trigger().focus(); await key(trigger(), 'ArrowDown'); await flush()
    expect(document.activeElement).toBe(list())
    await key(list()!, 'ArrowDown'); await key(list()!, 'ArrowDown')       // Member -> Admin -> (Viewer is disabled) -> Owner
    await key(list()!, 'Enter'); await flush()
    expect(picked).toEqual(['owner']); expect(trigger().textContent).toContain('Owner')
    expect(list()).toBeNull(); expect(document.activeElement).toBe(trigger())
  })
  it('Escape closes without choosing and returns focus; Home and End jump', async () => {
    await mount()
    await act(async () => { trigger().click() }); await flush()
    await key(list()!, 'End'); await key(list()!, 'Home'); await key(list()!, 'Escape'); await flush()
    expect(picked).toEqual([]); expect(list()).toBeNull(); expect(document.activeElement).toBe(trigger())
  })
  it('type-ahead jumps to a matching option', async () => {
    await mount()
    await act(async () => { trigger().click() }); await flush()
    await key(list()!, 'o'); await key(list()!, 'Enter'); await flush()
    expect(picked).toEqual(['owner'])
  })
  it('a click outside closes it; a click on an option picks it', async () => {
    await mount()
    await act(async () => { trigger().click() }); await flush()
    await act(async () => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) }); await flush()
    expect(list()).toBeNull(); expect(picked).toEqual([])
    await act(async () => { trigger().click() }); await flush()
    await act(async () => { (list()!.querySelectorAll('[role=option]')[1] as HTMLElement).click() }); await flush()
    expect(picked).toEqual(['admin']); expect(list()).toBeNull()
  })
  it('a disabled option cannot be picked', async () => {
    await mount()
    await act(async () => { trigger().click() }); await flush()
    await act(async () => { (list()!.querySelectorAll('[role=option]')[2] as HTMLElement).click() }); await flush()
    expect(picked).toEqual([]); expect(list()).not.toBeNull()
  })
  it('it flips above the trigger when there is no room below, and scrolls inside when it is taller than the room', async () => {
    Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.id === 'r' ? ({ left: 100, right: 300, top: 520, bottom: 564, width: 200, height: 44, x: 100, y: 520, toJSON() {} } as DOMRect) : ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {} } as DOMRect)
    })
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(200)
    await mount()
    await act(async () => { trigger().click() }); await flush()
    let l = list()!
    expect(l.classList.contains('up')).toBe(true)
    const top = parseFloat(l.style.top), h = parseFloat(l.style.maxHeight)
    expect(top).toBeGreaterThanOrEqual(8); expect(top + h).toBeLessThanOrEqual(520 - 6 + 0.5)      // entirely above the trigger, inside the window
    await key(l, 'Escape'); await flush()
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(900)               // taller than any room
    await act(async () => { trigger().click() }); await flush()
    l = list()!
    expect(parseFloat(l.style.maxHeight)).toBeLessThanOrEqual(520 - 6 - 8); expect(parseFloat(l.style.top)).toBeGreaterThanOrEqual(8)
  })
  it('it opens below when there is room', async () => {
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.id === 'r' ? ({ left: 100, right: 300, top: 100, bottom: 144, width: 200, height: 44, x: 100, y: 100, toJSON() {} } as DOMRect) : ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {} } as DOMRect)
    })
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(200)
    await mount()
    await act(async () => { trigger().click() }); await flush()
    expect(list()!.classList.contains('up')).toBe(false); expect(parseFloat(list()!.style.top)).toBe(150)
  })
  it('no native <select> is left anywhere in the app', async () => {
    const { readdirSync, readFileSync, statSync } = await import('node:fs'); const { join } = await import('node:path')
    const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })
    expect(walk(join(__dirname, '../src')).filter(f => /\.tsx$/.test(f) && /<select[\s>]/.test(readFileSync(f, 'utf8')))).toEqual([])
  })
})

describe('MenuButton', () => {
  it('a menu with items; Enter runs the action; Esc closes; focus returns', async () => {
    const out = vi.fn()
    await mount(<MenuButton label="Account" header={<strong>Ana</strong>} actions={[{ key: 'team', label: 'Manage team', href: '#/team' }, { key: 'out', label: 'Sign out', onSelect: out }]}>Ana ▴</MenuButton>)
    const t = el.querySelector('button')!
    expect(t.getAttribute('aria-haspopup')).toBe('menu')
    await act(async () => { t.click() }); await flush()
    const m = document.body.querySelector('[role=menu]') as HTMLElement
    expect(m.textContent).toContain('Ana'); expect([...m.querySelectorAll('[role=menuitem]')].map(x => x.textContent)).toEqual(['Manage team', 'Sign out'])
    await key(m, 'ArrowDown'); await key(m, 'Enter'); await flush()
    expect(out).toHaveBeenCalledTimes(1); expect(document.body.querySelector('[role=menu]')).toBeNull(); expect(document.activeElement).toBe(t)
    await act(async () => { t.click() }); await flush(); await key(document.body.querySelector('[role=menu]')!, 'Escape'); await flush()
    expect(document.body.querySelector('[role=menu]')).toBeNull(); expect(out).toHaveBeenCalledTimes(1)
  })
})
