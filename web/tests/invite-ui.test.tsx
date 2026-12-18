// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import App from '../src/App'
import { setStorageDown } from '../src/storage'
import { setSession } from '../src/auth'
import { InviteForm, InviteList, MailPanel } from '../src/components/Account'
import { MembersPanel, TransferPanel } from '../src/components/TeamAdmin'
import { readLastWorker } from '../src/pages/Handover'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
let root: Root | null = null
const flush = () => act(async () => { await new Promise(r => setTimeout(r, 20)) })
const mount = async (ui: React.ReactElement) => { const el = document.createElement('div'); document.body.append(el); root = createRoot(el); await act(async () => { root!.render(ui) }); await flush(); return el }
const ok = (b: object) => new Response(JSON.stringify({ ok: true, ...b }), { status: 200 })
const fail = (status: number, code: string, message: string) => new Response(JSON.stringify({ ok: false, code, message }), { status })
const type = async (el: HTMLElement, sel: string, v: string) => { const i = el.querySelector(sel) as HTMLInputElement; await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })) }) }
const click = (el: HTMLElement, text: string) => act(async () => { ([...el.querySelectorAll('button')].find(b => b.textContent === text) as HTMLButtonElement).click() })
const ME = { name: 'Maya', role: 'admin', email: 'maya@x.co', emailVerified: true, mailOn: true }
const LINK = 'https://aurora.test/#/join/' + 'z'.repeat(43)
beforeEach(() => { document.body.innerHTML = ''; setStorageDown(false); sessionStorage.clear(); localStorage.clear(); setSession({ token: 't', name: 'Maya', owner: 'maya', role: 'admin', projectId: 'p', project: 'Acme' }) })
afterEach(async () => { await act(async () => { root?.unmount() }); root = null; vi.unstubAllGlobals() })

const invite = async (answer: Response) => {
  const f = vi.fn(async () => answer); vi.stubGlobal('fetch', f)
  const el = await mount(<InviteForm />)
  await type(el, '#pf-n', 'Ben'); await type(el, '#pf-e', 'ben@x.co'); await click(el, 'Send invite'); await flush()
  return { el, f }
}

describe('invite form', () => {
  it('has no agent-tool choice', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok({}))); const el = await mount(<InviteForm />)
    expect(el.textContent).not.toMatch(/agent tool/i); expect(el.querySelector('#pf-a')).toBeNull()
  })
  it('emailed: says so, shows the link in a read-only box under the form, Copy turns into Copied', async () => {
    const writeText = vi.fn(async () => {}); Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const { el, f } = await invite(ok({ emailed: true, link: LINK, invite: {} }))
    expect(JSON.parse((f.mock.calls[0] as any)[1].body)).toEqual({ name: 'Ben', email: 'ben@x.co', role: 'member' })
    expect(el.textContent).toContain('Invite sent to ben@x.co. You can also copy the link.')
    const box = el.querySelector('input[aria-label="Invite link"]') as HTMLInputElement
    expect(box.value).toBe(LINK); expect(box.readOnly).toBe(true)
    expect(el.querySelector('form')!.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy() // under the form
    await click(el, 'Copy link'); expect(writeText).toHaveBeenCalledWith(LINK); expect(el.textContent).toContain('Copied')
  })
  it('send failed: keeps the invite, says why in plain words, and offers the link', async () => {
    const { el } = await invite(ok({ emailed: false, reason: 'send_failed', reasonText: 'the mail provider refused the login (wrong user name, password or key)', link: LINK, invite: {} }))
    expect(el.textContent).toContain('Email could not be sent: the mail provider refused the login'); expect(el.textContent).toContain('Copy the link instead.')
    expect((el.querySelector('input[aria-label="Invite link"]') as HTMLInputElement).value).toBe(LINK)
    expect(el.textContent).not.toMatch(/server could not be reached/)
  })
  it('email off: says email is not switched on, never "server could not be reached"', async () => {
    const { el } = await invite(ok({ emailed: false, reason: 'email_off', reasonText: 'Email is not switched on for this Aurora server yet.', link: LINK, invite: {} }))
    expect(el.textContent).toContain('Email is not switched on for this Aurora server yet. Copy the link'); expect(el.textContent).not.toMatch(/No email was sent|could not be reached/)
  })
  it('a 409 email_not_configured from any action shows its own message', async () => {
    const { el } = await invite(fail(409, 'email_not_configured', 'Email is not switched on for this Aurora server yet, so no message can be sent.'))
    expect(el.textContent).toContain('not switched on'); expect(el.textContent).not.toContain('could not be reached')
  })
})

describe('open invites on the Team page', () => {
  it('each has Copy link and Revoke; an old invite says its link is not available', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok({ invites: [{ id: 'a', name: 'Ben', email: 'b@x.co', role: 'member', emailed: true, expiresAt: new Date(Date.now() + 1e8).toISOString(), link: LINK }, { id: 'b', name: 'Old', email: 'o@x.co', role: 'member', emailed: false, expiresAt: new Date(Date.now() + 1e8).toISOString(), link: null }] })))
    const writeText = vi.fn(async () => {}); Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const el = await mount(<InviteList />)
    expect(el.textContent).toContain('link not available'); expect(el.querySelector('button[aria-label="Revoke the invite for Ben"]')).toBeTruthy()
    await act(async () => { (el.querySelector('button[aria-label="Copy the invite link for Ben"]') as HTMLButtonElement).click() })
    expect(writeText).toHaveBeenCalledWith(LINK); expect(el.textContent).toContain('Copied')
  })
})

describe('email status row and the admin actions that need a code', () => {
  const serve = (me: object, mail: object, extra: Record<string, () => Response> = {}) => vi.stubGlobal('fetch', vi.fn(async (url: string) => { for (const [k, v] of Object.entries(extra)) if (String(url).includes(k)) return v(); return String(url).includes('action=me') ? ok(me) : String(url).includes('mail-status') ? ok(mail) : ok({}) }))
  it('off: "Not set up", the one quiet line, and the test button is disabled', async () => {
    serve({ ...ME, mailOn: false }, { state: 'off', provider: null }); const el = await mount(<MailPanel />)
    expect(el.textContent).toContain('Not set up'); expect(el.textContent).toContain('Email is not switched on for this Aurora server yet.')
    expect((el.querySelector('button') as HTMLButtonElement).disabled).toBe(true)
  })
  it('working / failing show their state; the test button sends and reports', async () => {
    serve(ME, { state: 'working', provider: 'smtp' }, { 'mail-test': () => ok({ sentTo: 'm****@x.co' }) }); let el = await mount(<MailPanel />)
    expect(el.textContent).toContain('Working'); await click(el, 'Send a test email to me'); await flush(); expect(el.textContent).toContain('Test email sent to m****@x.co')
    await act(async () => { root?.unmount() }); root = null
    serve(ME, { state: 'failing', reason: 'cannot_connect', text: 'Aurora could not connect to the mail server (check the host and port)', provider: 'smtp' }); el = await mount(<MailPanel />)
    expect(el.textContent).toContain('Failing: Aurora could not connect')
  })
  it('a failing test send shows its plain reason, not "could not be reached"', async () => {
    serve(ME, { state: 'working', provider: 'smtp' }, { 'mail-test': () => fail(502, 'email_failed', 'The email could not be sent: the mail provider refused the login (wrong user name, password or key).') }); const el = await mount(<MailPanel />)
    await click(el, 'Send a test email to me'); await flush(); expect(el.textContent).toContain('refused the login'); expect(el.textContent).not.toContain('could not be reached')
  })
  it('email off: role changes and the admin hand-over are disabled and give the same reason', async () => {
    serve({ ...ME, mailOn: false }, {}, { 'action=transfer': () => ok({ outgoing: [], incoming: [] }) }); const members = [{ id: 'm1', name: 'Maya', role: 'admin', email: 'maya@x.co', emailVerified: true }, { id: 'm2', name: 'Ben', role: 'member', email: 'b@x.co', emailVerified: true }]
    const el = await mount(<><MembersPanel members={members as any} reload={() => {}} /><TransferPanel members={members as any} /></>)
    expect(el.textContent).toContain('Email is not switched on for this Aurora server yet.'); expect(el.textContent).not.toMatch(/Ask your admin/)
    expect([...el.querySelectorAll('button')].some(b => b.textContent === 'Send me a code')).toBe(false)
    await act(async () => { ([...el.querySelectorAll('button')].find(b => b.textContent?.includes('Actions for Ben')) as HTMLButtonElement).click() }); await flush()
    const item = [...document.querySelectorAll('[role=menuitem]')].find(x => x.textContent?.includes('Make admin')) as HTMLElement
    expect(item.getAttribute('aria-disabled')).toBe('true')
  })
})

describe('A: agent tool only at handover and not on the join page', () => {
  it('the member list has no agent-tool control', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ok(String(url).includes('action=me') ? ME : {})))
    const el = await mount(<MembersPanel members={[{ id: 'm2', name: 'Ben', role: 'member', email: 'b@x.co', emailVerified: true }] as any} reload={() => {}} />)
    expect(el.textContent).not.toMatch(/agent tool/i)
  })
  it('the join page has no agent-tool field, and after joining there are two screens: Welcome, then Your first handover', async () => {
    setSession(null); location.hash = '#/join/' + 'y'.repeat(43)
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: any) => String(url).includes('join-info') ? ok({ team: 'Acme', role: 'member', name: 'Ben', email: 'ben@example.test', repo: 'acme/app', people: 2 }) : String(url).includes('/team/join') ? ok({ token: 'tok', me: { name: 'Ben', role: 'member', owner: 'ben', projectId: 'p', project: 'Acme' } }) : ok({ storageOk: true })))
    const el = await mount(<App />)
    expect(el.textContent).not.toMatch(/agent tool/i)
    await type(el, '#j-k', 'ben-pin-123'); await click(el, 'Join the team'); await flush()
    expect(el.textContent).toContain('Welcome to Acme'); expect(el.textContent).toContain('acme/app'); expect(el.querySelector('[role=progressbar]')!.getAttribute('aria-valuetext')).toBe('Step 1 of 2')
    await click(el, 'Next'); expect(el.textContent).toContain('Your first handover'); expect(el.querySelector('[role=progressbar]')!.getAttribute('aria-valuetext')).toBe('Step 2 of 2')
    expect(el.textContent).toContain('you choose who does the task')
  })
  it('the handover choice defaults to the last one used in this browser, else Hardy’s built-in agent, and survives blocked storage', () => {
    expect(readLastWorker()).toBe('gemini')
    localStorage.setItem('aurora-last-worker', 'agent'); expect(readLastWorker()).toBe('agent')
    localStorage.setItem('aurora-last-worker', 'junk'); expect(readLastWorker()).toBe('gemini')
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') }); expect(readLastWorker()).toBe('gemini'); spy.mockRestore()
  })
})
