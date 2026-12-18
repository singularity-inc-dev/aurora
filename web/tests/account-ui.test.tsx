// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import App from '../src/App'
import { setStorageDown } from '../src/storage'
import { setSession } from '../src/auth'
import { TransferBanner, EmailNotice } from '../src/components/Account'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
let root: Root | null = null
const flush = () => act(async () => { await new Promise(r => setTimeout(r, 20)) })
const mount = async (ui: React.ReactElement) => { const el = document.createElement('div'); document.body.append(el); root = createRoot(el); await act(async () => { root!.render(ui) }); await flush(); return el }
const ok = (b: object) => new Response(JSON.stringify({ ok: true, ...b }), { status: 200 })
const bad = (status: number, code: string, message: string) => new Response(JSON.stringify({ ok: false, code, message }), { status })
beforeEach(() => { document.body.innerHTML = ''; setStorageDown(false); sessionStorage.clear(); setSession(null) })
afterEach(async () => { await act(async () => { root?.unmount() }); root = null; vi.unstubAllGlobals() })

describe('create team and sign in screens', () => {
  it('create team asks for an email; the button stays off until it looks like one; Forgot PIN is one click away', async () => {
    location.hash = '#/cockpit'
    vi.stubGlobal('fetch', vi.fn(async () => ok({ green: true, storage: 'supabase', storageOk: true })))
    const el = await mount(<App />)
    const btn = () => [...el.querySelectorAll('button')].find(b => b.textContent === 'Create team') as HTMLButtonElement
    expect(el.querySelector('#cr-e')).toBeTruthy(); expect(btn().disabled).toBe(true)
    expect(el.querySelector('a[href="#/forgot"]')?.textContent).toBe('Forgot your PIN?')
    expect(el.textContent).toContain('Working alone? Make a team of one.')
  })
  it('#/forgot says the same thing whatever was typed, and never claims the address exists', async () => {
    location.hash = '#/forgot'
    const f = vi.fn(async (url: string) => String(url).includes('pin-forgot') ? ok({ challengeId: 'x' }) : ok({ storageOk: true }))
    vi.stubGlobal('fetch', f)
    const el = await mount(<App />)
    const set = async (id: string, v: string) => { const i = el.querySelector('#' + id) as HTMLInputElement; await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })) }) }
    await set('fg-p', 'Acme'); await set('fg-e', 'a@b.co')
    await act(async () => { (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) }); await flush()
    expect(el.textContent).toContain('If that team and address match, a code is on its way.')
    expect(el.textContent).not.toMatch(/no account|not found|does not exist/i)
  })
  it('an invite link that does not work says so in plain words and offers a way back', async () => {
    location.hash = '#/join/' + 'x'.repeat(43)
    vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('join-info') ? bad(404, 'invalid_invite', 'This invite link is not valid or has expired. Ask your team admin for a new one.') : ok({ storageOk: true })))
    const el = await mount(<App />)
    expect(el.textContent).toContain('This invite link is not valid or has expired.')
    expect(el.querySelector('a[href="#/"]')).toBeTruthy()
    expect(el.querySelector('[data-brand]')).toBeTruthy() // pre-login pages keep the full lockup
  })
  it('a good invite shows the team, the role and the repo; the email is locked', async () => {
    location.hash = '#/join/' + 'y'.repeat(43)
    vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('join-info') ? ok({ team: 'Acme', role: 'member', name: 'Ben', email: 'ben@example.test', agentTool: 'own', repo: 'acme/app', people: 2 }) : ok({ storageOk: true })))
    const el = await mount(<App />)
    expect(el.textContent).toContain('Join Acme'); expect(el.textContent).toContain('acme/app')
    const email = el.querySelector('#j-e') as HTMLInputElement
    expect(email.value).toBe('ben@example.test'); expect(email.readOnly).toBe(true)
    expect((el.querySelector('#j-n') as HTMLInputElement).value).toBe('Ben')
  })
})

describe('notices', () => {
  const me = (o: object) => ({ name: 'Maya', role: 'admin', email: null, emailVerified: false, mailOn: false, ...o })
  const serve = (o: object) => vi.stubGlobal('fetch', vi.fn(async (url: string) => ok(String(url).includes('action=me') ? me(o) : {})))
  const signed = () => setSession({ token: 't', name: 'Maya', owner: 'maya', role: 'admin', projectId: 'p', project: 'Acme' })
  it('email on and no address: "Add and verify your email" on Cockpit and Team', async () => {
    signed(); serve({ mailOn: true })
    for (const tab of ['Cockpit', 'Team']) { const el = await mount(<EmailNotice tab={tab} />); expect(el.textContent).toContain('Add and verify your email') }
  })
  it('email on and unverified: not on Handover, Ledger or Credits', async () => {
    signed(); serve({ mailOn: true, email: 'm@x.co' })
    for (const tab of ['Handover', 'Ledger', 'Credits', null]) { const el = await mount(<EmailNotice tab={tab} />); expect(el.textContent).toBe('') }
  })
  it('email OFF on the server: no banner at all, so no Send code button and no "ask your admin"', async () => {
    signed(); serve({ mailOn: false, email: 'm@x.co' })
    const el = await mount(<EmailNotice tab="Cockpit" />)
    expect(el.textContent).toBe(''); expect(el.querySelector('button')).toBeNull()
  })
  it('Hide is remembered for the session', async () => {
    signed(); serve({ mailOn: true, email: 'm@x.co' })
    let el = await mount(<EmailNotice tab="Cockpit" />)
    await act(async () => { ([...el.querySelectorAll('button')].find(b => b.textContent === 'Hide') as HTMLButtonElement).click() })
    expect(el.textContent).toBe(''); expect(sessionStorage.getItem('aurora-hide-verify')).toBe('1')
    await act(async () => { root?.unmount() }); root = null
    el = await mount(<EmailNotice tab="Team" />)
    expect(el.textContent).toBe('')   // a fresh mount in the same session stays hidden
  })
  it('a verified account sees no notice', async () => {
    signed(); serve({ mailOn: true, email: 'm@x.co', emailVerified: true })
    const el = await mount(<EmailNotice tab="Cockpit" />)
    expect(el.textContent).toBe('')
  })
  it('"X wants to make you admin" has Accept and Decline, and answers the server', async () => {
    setSession({ token: 't', name: 'Ben', owner: 'ben', role: 'member', projectId: 'p', project: 'Acme' })
    const f = vi.fn(async (url: string) => String(url).includes('action=transfer') ? ok({ incoming: [{ id: 'tr1', from: 'Maya', to: 'Ben', expiresAt: new Date(Date.now() + 3e6).toISOString() }], outgoing: [] }) : String(url).includes('action=me') ? ok(me({ name: 'Ben', role: 'member', email: 'b@x.co', emailVerified: true })) : ok({ status: 'accepted' }))
    vi.stubGlobal('fetch', f)
    const el = await mount(<TransferBanner />)
    expect(el.textContent).toContain('Maya wants to make you admin')
    await act(async () => { ([...el.querySelectorAll('button')].find(b => b.textContent === 'Accept') as HTMLButtonElement).click() }); await flush()
    const call = (f.mock.calls as any[]).find(c => String(c[0]).includes('transfer-respond'))!
    expect(JSON.parse(call[1].body)).toEqual({ id: 'tr1', accept: true })
  })
})
