// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { GithubConnect, RepoForm } from '../src/components/SetupForms'
import Brand from '../src/components/Brand'
import { captureGithubReturn } from '../src/githubReturn'
import { setSession } from '../src/auth'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
let root: Root, el: HTMLElement
let team: { repoUrl: string | null; github: { appOn: boolean; connected: boolean } }
let posts: Array<{ url: string; body: any }>
let repoReply: (body: any) => { status: number; json: any }

const stub = () => vi.stubGlobal('fetch', vi.fn(async (url: string, init: any = {}) => {
  if (init.method === 'POST') {
    const body = JSON.parse(init.body); posts.push({ url, body })
    if (url.endsWith('/team/repo')) { const r = repoReply(body); if (r.status === 200) team.repoUrl = r.json.repoUrl; return new Response(JSON.stringify(r.json), { status: r.status }) }
    if (url.endsWith('/team/github-connect')) return new Response(JSON.stringify({ ok: true, url: 'https://github.com/apps/x/installations/new?state=s' }), { status: 200 })
  }
  return new Response(JSON.stringify({ ok: true, project: 'T', members: [], me: { name: 'Ana', role: 'admin' }, ...team }), { status: 200 })
}))
const mount = async (node: React.ReactNode) => { el = document.createElement('div'); document.body.append(el); root = createRoot(el); await act(async () => { root.render(node) }) }
const type = async (v: string) => { const i = el.querySelector('#rf-url') as HTMLInputElement; await act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!; set.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })) }) }
const submit = async () => { await act(async () => { (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) }) ; await act(async () => { await Promise.resolve() }) }
const kinds = () => [...el.querySelectorAll('.note')].map(n => n.getAttribute('data-kind'))

beforeEach(() => {
  document.body.innerHTML = ''; team = { repoUrl: null, github: { appOn: false, connected: false } }; posts = []
  repoReply = b => ({ status: 200, json: { ok: true, repoUrl: 'https://github.com/' + String(b.url).replace(/^.*github\.com[:/]/, '').replace(/\.git$/, ''), slug: String(b.url).replace(/^.*github\.com[:/]/, '').replace(/\.git$/, ''), already: false, connected: false } })
  setSession({ token: 't', name: 'Ana', owner: 'ana', role: 'admin', projectId: 'p', project: 'T' }); stub()
})
afterEach(() => { vi.unstubAllGlobals() })

describe('link repo: info, success and error never mix', () => {
  it('before anything is linked: no notes at all, nothing green, nothing that says "Repo linked"', async () => {
    await mount(<RepoForm />)
    expect(kinds()).toEqual([])
    expect(el.textContent).not.toContain('Repo linked'); expect(el.textContent).not.toContain('Linked:')
    expect((el.querySelector('button[type=submit]') as HTMLButtonElement).disabled).toBe(true) // nothing typed yet
  })
  it('notes are styled by kind: grey info, green success, red error: not green, not red (styled by kind, not by colour literals)', () => {
    const css = readFileSync(join(__dirname, '../src/theme.css'), 'utf8')
    expect(css).toMatch(/\.note\.info\{[^}]*color:var\(--mute\)/)
    expect(css).toMatch(/\.note\.ok\{[^}]*color:var\(--atext\)/)
    expect(css).toMatch(/\.note\.err\{[^}]*color:var\(--bad\)/)
    expect(css).toMatch(/--bad:#[0-9A-Fa-f]{6}/)
  })
  it('a wrong address is a red error with the plain reason, nothing is sent, and the box keeps the text', async () => {
    await mount(<RepoForm />)
    await type('https://gitlab.com/a/b'); await submit()
    expect(kinds()).toEqual(['err']); expect(el.querySelector('[data-kind=err]')!.textContent).toContain('not a GitHub address')
    expect(el.querySelector('[data-kind=err]')!.getAttribute('role')).toBe('alert')
    expect(posts).toEqual([]); expect((el.querySelector('#rf-url') as HTMLInputElement).value).toBe('https://gitlab.com/a/b')
  })
  it('green appears only after the server saved it: "Linked: owner/repo" with a check, the value stays, and the caller hears about it', async () => {
    const heard: string[] = []
    await mount(<RepoForm onLinked={s => heard.push(s)} />)
    await type('git@github.com:Acme-Co/app.git')
    expect(kinds()).toEqual([])                       // typing is not saving
    await submit()
    expect(posts).toHaveLength(1)
    expect(kinds()).toEqual(['ok'])
    const ok = el.querySelector('[data-kind=ok]')!
    expect(ok.textContent).toContain('✓'); expect(ok.textContent).toContain('Linked: Acme-Co/app')
    expect((el.querySelector('#rf-url') as HTMLInputElement).value).toBe('Acme-Co/app')
    expect(heard).toEqual(['Acme-Co/app'])
    expect(el.querySelector('button[type=submit]')!.textContent).toBe('Change repo')
  })
  it('a server refusal is red and never green; a network failure says nothing was saved', async () => {
    repoReply = () => ({ status: 400, json: { ok: false, code: 'bad_repo_url', message: 'The owner is too long.' } })
    await mount(<RepoForm />)
    await type('a/b'); await submit()
    expect(kinds()).toEqual(['err']); expect(el.textContent).toContain('The owner is too long.')
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    await submit()
    expect(el.querySelector('[data-kind=err]')!.textContent).toContain('nothing was saved'); expect(kinds()).not.toContain('ok')
  })
  it('while saving the button shows a loading state and cannot be pressed twice', async () => {
    let release: () => void = () => {}
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: any = {}) => {
      if (init.method === 'POST') { await new Promise<void>(r => { release = r }); return new Response(JSON.stringify({ ok: true, repoUrl: 'https://github.com/a/b', slug: 'a/b' }), { status: 200 }) }
      return new Response(JSON.stringify({ ok: true, repoUrl: null, github: { appOn: false, connected: false } }), { status: 200 })
    }))
    await mount(<RepoForm />)
    await type('a/b')
    await act(async () => { (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
    const btn = el.querySelector('button[type=submit]') as HTMLButtonElement
    expect(btn.textContent).toBe('Linking…'); expect(btn.disabled).toBe(true); expect(btn.getAttribute('aria-busy')).toBe('true')
    await act(async () => { release() }); await act(async () => { await Promise.resolve() })
    expect(el.querySelector('[data-kind=ok]')).toBeTruthy()
  })
  it('already linked: it is remembered, shown green on a fresh visit, and the person is never asked again', async () => {
    team.repoUrl = 'https://github.com/acme/app'
    await mount(<RepoForm />); await act(async () => { await Promise.resolve() })
    expect((el.querySelector('#rf-url') as HTMLInputElement).value).toBe('acme/app')
    expect(kinds()).toEqual(['ok'])
  })
})

describe('connect GitHub', () => {
  it('says so, in grey, when the server does not have the App; offers nothing to press', async () => {
    team.repoUrl = 'https://github.com/acme/app'
    await mount(<GithubConnect />); await act(async () => { await Promise.resolve() })
    expect(kinds()).toEqual(['info']); expect(el.textContent).toContain('Real merges are not switched on for this Aurora server yet. Approvals are recorded in the ledger only.')
    expect(el.querySelector('button')).toBeNull()
    root.unmount(); document.body.innerHTML = ''
    await mount(<GithubConnect mode="action" />); await act(async () => { await Promise.resolve() })
    expect(el.textContent).toBe('')                    // on a setup step it says nothing when it cannot work
  })
  it('shows the button when the App is on and a repo is linked, and nothing when no repo is linked', async () => {
    await mount(<GithubConnect />); await act(async () => { await Promise.resolve() })
    expect(el.textContent).toBe('')
    root.unmount(); document.body.innerHTML = ''
    team = { repoUrl: 'https://github.com/acme/app', github: { appOn: true, connected: false } }
    await mount(<GithubConnect />); await act(async () => { await Promise.resolve() })
    expect(el.querySelector('button')!.textContent).toBe('Connect GitHub for real merges')
  })
  it('once connected it is green', async () => {
    team = { repoUrl: 'https://github.com/acme/app', github: { appOn: true, connected: true } }
    await mount(<GithubConnect />); await act(async () => { await Promise.resolve() })
    expect(kinds()).toEqual(['ok']); expect(el.querySelector('button')).toBeNull()
  })
})

describe('GitHub sends the browser back', () => {
  it('keeps installation_id and state for this tab only and cleans the address bar', () => {
    sessionStorage.clear()
    history.replaceState(null, '', '/?installation_id=123&state=abc.def&setup_action=install#/')
    captureGithubReturn()
    expect(JSON.parse(sessionStorage.getItem('aurora-gh-return')!)).toEqual({ installationId: '123', state: 'abc.def' })
    expect(location.search).toBe(''); expect(location.hash).toBe('#/team')
    sessionStorage.clear(); history.replaceState(null, '', '/#/')
    captureGithubReturn(); expect(sessionStorage.getItem('aurora-gh-return')).toBeNull() // a normal visit stores nothing
  })
})

describe('the brand lockup', () => {
  it('is one flex row with icon, wordmark and pill; the collapsed form is the icon only', async () => {
    await mount(<Brand />)
    const b = el.querySelector('[data-brand]')!
    expect(b.querySelector('[data-brand-icon]')).toBeTruthy(); expect(b.querySelector('.brand-word')!.textContent).toBe('aurora'); expect(b.querySelector('.brand-pill')!.textContent).toBe('Beta Version')
    root.unmount(); document.body.innerHTML = ''
    await mount(<Brand iconOnly />)
    const c = el.querySelector('[data-brand]')!
    expect(c.querySelector('[data-brand-icon]')).toBeTruthy(); expect(c.querySelector('.brand-word')).toBeNull(); expect(c.querySelector('.brand-pill')).toBeNull()
  })
  it('the CSS puts all three on one centre line: flex, align-items:center, one gap, line-height 1', () => {
    const css = readFileSync(join(__dirname, '../src/theme.css'), 'utf8')
    expect(css).toMatch(/\.brand\{display:inline-flex;align-items:center;gap:10px;line-height:1/)
    expect(css).toMatch(/\.brand-mark\{display:inline-flex;align-items:center/)
    expect(css).toMatch(/\.pill\.beta\.brand-pill\{display:inline-flex;align-items:center;align-self:center;line-height:1/)
  })
  it('every screen draws the brand with this component only (no hand-made wordmark or pill left)', () => {
    for (const f of ['pages/Gate.tsx', 'components/Sidebar.tsx', 'landing/Nav.tsx']) {
      const s = readFileSync(join(__dirname, '../src', f), 'utf8')
      expect(s, f).toMatch(/import Brand from ['"](\.\/|\.\.\/components\/)Brand['"]/) // imported from the one place
      expect(s, f).not.toMatch(/>aurora<\/|>Aurora<\/span>|pill beta">Beta/)
    }
  })
})
