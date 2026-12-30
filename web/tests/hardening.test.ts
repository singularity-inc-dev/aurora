import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { seenOnGithub } from '../api/_lib/github'
import { limit, resetRateLimits } from '../api/_lib/ratelimit'
import { addRule, saveSettings } from '../api/_lib/settings'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { APP, clearAppEnv, fakeGithub, setAppEnv } from './githubFake'

const SHA = 'a'.repeat(40), json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })
beforeEach(() => { delete process.env.SUPABASE_URL; process.env.AUTH_SECRET = 'test-secret-0123456789abcdef'; resetStoreForTests(); resetRateLimits() })
afterEach(() => { vi.unstubAllGlobals(); clearAppEnv() })

describe('before a merge, GitHub itself is asked', () => {
  const ask = async (files: unknown[], runs: Response) => { setAppEnv(); const g = fakeGithub({ override: u => (u.includes('/compare/') ? json({ files }) : u.includes('/check-runs') ? runs : null) }); vi.stubGlobal('fetch', g.f); return seenOnGithub(APP.installation, 'acme/app', null, SHA, ['src/a']) }
  it('passes when only files of the job changed and no check is red', async () => { expect(await ask([{ filename: 'src/a/x.ts' }], json({ check_runs: [{ name: 'build', conclusion: 'success' }] }))).toBeNull() })
  it('refuses a file outside the job, whatever the helper said', async () => { expect(await ask([{ filename: 'src/a/x.ts' }, { filename: '.github/workflows/deploy.yml' }], json({ check_runs: [] }))).toMatchObject({ code: 'outside_files', message: expect.stringContaining('deploy.yml') }) })
  it('refuses a file that was moved out of a place the job may not touch', async () => { expect(await ask([{ filename: 'src/a/x.ts', previous_filename: 'src/secret/x.ts' }], json({ check_runs: [] }))).toMatchObject({ code: 'outside_files' }) })
  it('refuses when a check on GitHub is red', async () => { expect(await ask([{ filename: 'src/a/x.ts' }], json({ check_runs: [{ name: 'tests', conclusion: 'failure' }, { name: 'lint', conclusion: null }] }))).toMatchObject({ code: 'checks_failed', message: expect.stringContaining('tests') }) })
  it('does not block when the App may not read checks', async () => { expect(await ask([{ filename: 'src/a/x.ts' }], json({ message: 'no' }, 403))).toBeNull() })
})

describe('small things that would hurt a pilot', () => {
  it('two people who save settings at the same moment both keep their change', async () => {
    const store = getStore(), p = (await store.createProject('Harbour'))!, me = { memberId: 'm', projectId: p.id, name: 'Tom', owner: 'tom', role: 'admin' as const, agent: false }
    await Promise.all(['Rule one', 'Rule two', 'Rule three'].map(t => saveSettings(store, me, s => addRule(s, t, 'Tom'))))
    expect((await store.project(p.id))!.settings!.rules!.map(r => r.text).sort()).toEqual(['Rule one', 'Rule three', 'Rule two'])
  })
  it('a full office behind one address does not share one limit when people are signed in', () => {
    const req = { headers: { 'x-forwarded-for': '10.0.0.1' }, query: {} }
    for (let i = 0; i < 3; i++) { limit(req, 'x', 3, 60_000, 'tom'); limit(req, 'x', 3, 60_000, 'abi') }
    expect(() => limit(req, 'x', 3, 60_000, 'tom')).toThrow(/Too many/)
  })
  it('the page may only run its own scripts, and nobody can put Aurora in a frame', () => {
    const root = join(__dirname, '..'), html = readFileSync(join(root, 'index.html'), 'utf8'), all = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)], rule = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')).headers[0].headers.find((h: { key: string }) => h.key === 'Content-Security-Policy').value as string
    for (const m of all) expect(rule).toContain(`'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`) // changed the small script in index.html? Put its new sum in vercel.json
    expect(rule).toContain("frame-ancestors 'none'"); expect(rule).not.toMatch(/script-src[^;]*unsafe/)
  })
})
