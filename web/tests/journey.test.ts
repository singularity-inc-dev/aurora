import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import team from '../api/team'
import handover from '../api/handover'
import approve from '../api/approve'
import ledger from '../api/ledger'
import tick from '../api/tick'
import report from '../api/_lib/agent/report'
import agentToken from '../api/_lib/agent/token'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { verifyChain } from '../api/_lib/ledger'
import { setMailTransportForTests, type Mail } from '../api/_lib/mailer'
import { APP, clearAppEnv, fakeGithub, setAppEnv } from './githubFake'
import { linkFromMail } from './people'

async function call(h: unknown, method: string, body?: unknown, headers: Record<string, string> = {}, query: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers }, res)
  return { status, json }
}
const bearer = (t: string) => ({ authorization: 'Bearer ' + t })
const act = (action: string, body: unknown, tok?: string) => call(team, 'POST', body, tok ? bearer(tok) : {}, { action })
const get = (action: string, tok?: string) => call(team, 'GET', undefined, tok ? bearer(tok) : {}, { action })

let outbox: Mail[] = []
linkFromMail(() => { const m = [...outbox].reverse().find(x => x.text.includes('/join/')); return m ? 'x/join/' + m.text.split('/join/')[1].split(/\s/)[0] : null })
const lastCode = () => /code is (\d{6})/.exec(outbox[outbox.length - 1].text)![1]
const SHA = 'b'.repeat(40)
beforeEach(() => { clearAppEnv(); for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'RESEND_API_KEY', 'EMAIL_FROM', 'APP_URL']) delete process.env[k]; process.env.AUTH_SECRET = 'test-secret-0123456789abcdef'; resetStoreForTests(); outbox = []; setMailTransportForTests(async m => { outbox.push(m) }) })
afterEach(() => { setMailTransportForTests(null); vi.unstubAllGlobals(); clearAppEnv() })

/** Hand one task over, let the agent report it finished, and tick until it is ready. */
async function finish(tok: string, title: string, claims: string) {
  const t = (await call(handover, 'PUT', { title, claims, estCents: 200 }, bearer(tok))).json.task
  expect((await call(handover, 'POST', { taskIds: [t.id], capCents: 500, worker: 'agent' }, bearer(tok))).status).toBe(201)
  const at = (await call(agentToken, 'POST', {}, bearer(tok))).json.token
  await call(report, 'POST', { taskId: t.id, branch: t.branch, headSha: SHA, changedFiles: [claims + '/x.js'], changedLines: 5, testResult: 'passed' }, bearer(at))
  await call(tick, 'POST', {}, bearer(tok))
  return t
}

describe('the whole journey, with a stub mailer and a pretend GitHub', () => {
  it('create, verify, link repo, invite, join, task, handover, approve ledger-only, connect GitHub, approve for real, admin transfer', async () => {
    setAppEnv()
    // 1. create the team and verify the email with the code
    const maya = (await act('create', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: 'maya-pin-1' })).json
    expect((await act('email-verify', { challengeId: maya.verify.challengeId, code: lastCode() }, maya.token)).json.verified).toBe(true)
    // 2. link the repo (nothing connected yet)
    expect((await act('repo', { url: 'acme/app' }, maya.token)).status).toBe(200)
    expect((await get('x', maya.token)).json.github).toEqual({ appOn: true, connected: false })
    // 3. invite a teammate and let them join through the link only
    const inv = await act('invite-create', { name: 'Ben', email: 'ben@example.test', role: 'member' }, maya.token)
    expect(inv.status).toBe(201)
    const link = [...outbox].reverse().find(x => x.to === 'ben@example.test')!.text.split('/join/')[1].split(/\s/)[0]
    expect((await act('join', { token: 'wrong' + link, name: 'Ben', pin: 'ben-pin-1234' })).status).toBeGreaterThanOrEqual(400)
    const ben = await act('join', { token: link, name: 'Ben', pin: 'ben-pin-1234' })
    expect(ben.status).toBeLessThan(300)
    expect((await act('join', { token: link, name: 'Ben', pin: 'ben-pin-1234' })).status).toBeGreaterThanOrEqual(400) // one use
    expect((await get('x', maya.token)).json.members.map((m: any) => m.name).sort()).toEqual(['Ben', 'Maya'])
    // 4. first task, handover, finished work; GitHub not connected so Approve is ledger-only and says so
    const t1 = await finish(maya.token, 'Invoice PDF', 'src/invoices')
    const f = vi.fn(async () => new Response('{}')); vi.stubGlobal('fetch', f)
    const a1 = await call(approve, 'POST', { taskId: t1.id, headSha: SHA }, bearer(maya.token))
    expect(a1.status).toBe(200); expect(a1.json.ledgerOnly).toBe(true); expect(f).not.toHaveBeenCalled()
    // a teammate cannot approve someone else's task
    const t2 = await finish(maya.token, 'Refund API', 'src/refunds')
    expect((await call(approve, 'POST', { taskId: t2.id, headSha: SHA }, bearer(ben.json.token))).status).toBeGreaterThanOrEqual(400)
    // 5. connect GitHub and approve for real
    const g = fakeGithub({ covers: 'acme/app', refSha: SHA }); vi.stubGlobal('fetch', g.f)
    const state = new URL((await act('github-connect', {}, maya.token)).json.url).searchParams.get('state')!
    expect((await act('github-return', { installationId: APP.installation, state }, maya.token)).json.connected).toBe(true)
    const a2 = await call(approve, 'POST', { taskId: t2.id, headSha: SHA }, bearer(maya.token))
    expect(a2.json.ledgerOnly).toBe(false); expect(a2.json.message).toContain('Merged as PR')
    // 6. hand the admin role to Ben: code + PIN, then Ben accepts
    outbox = []
    const benId = (await get('x', maya.token)).json.members.find((m: any) => m.name === 'Ben').id
    const s = await act('transfer-start', { to: benId }, maya.token)
    expect((await act('transfer-confirm', { challengeId: s.json.challengeId, code: lastCode(), pin: 'maya-pin-1' }, maya.token)).status).toBe(201)
    const id = (await get('transfer', ben.json.token)).json.incoming[0].id
    expect((await act('transfer-respond', { id, accept: true }, ben.json.token)).json.status).toBe('accepted')
    expect((await get('x', ben.json.token)).json.me.role).toBe('admin')
    expect((await get('x', maya.token)).json.me.role).toBe('member')
    expect((await get('invites', maya.token)).status).toBe(403)
    // 7. the ledger holds every step, in one unbroken chain, and no code, PIN or link
    const rows = (await call(ledger, 'GET', undefined, bearer(ben.json.token))).json.rows.map((r: any) => r.what).join('\n')
    expect(rows).toContain('Invoice PDF'); expect(rows).toContain('Refund API'); expect(rows).toContain('Accepted the admin role')
    for (const secret of ['maya-pin-1', 'ben-pin-1234', link]) expect(rows).not.toContain(secret)
    expect(verifyChain(await getStore().allLedger()).ok).toBe(true)
  })
})
