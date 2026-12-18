import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import team from '../api/team'
import ledger from '../api/ledger'
import { getStore, resetStoreForTests } from '../api/_lib/store'
import { verifyChain } from '../api/_lib/ledger'
import { setMailTransportForTests, type Mail } from '../api/_lib/mailer'
import { invitePerson, linkFromMail } from './people'

async function call(h: unknown, method: string, body?: unknown, headers: Record<string, string> = {}, query: Record<string, string> = {}) {
  let status = 0; let json: any
  const res: any = { setHeader() {}, status(n: number) { status = n; return res }, json(b: unknown) { json = b }, end() {} }
  await (h as any)({ method, body, query, headers }, res)
  return { status, json }
}
const bearer = (t: string) => ({ authorization: 'Bearer ' + t })
const act = (action: string, body: unknown, tok?: string) => call(team, 'POST', body, tok ? bearer(tok) : {}, { action })
const get = (action: string, tok?: string, query: Record<string, string> = {}) => call(team, 'GET', undefined, tok ? bearer(tok) : {}, { action, ...query })

let outbox: Mail[] = []
linkFromMail(() => { const m = [...outbox].reverse().find(x => x.text.includes('/join/')); return m ? m.text.split('/join/')[1].split(/\s/)[0].replace(/^/, 'x/join/') : null })
const codeOf = (m: Mail) => /code is (\d{6})/.exec(m.text)![1]
const lastCode = () => codeOf(outbox[outbox.length - 1])
beforeEach(() => { for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'RESEND_API_KEY', 'EMAIL_FROM', 'APP_URL']) delete process.env[k]; resetStoreForTests(); outbox = []; setMailTransportForTests(async m => { outbox.push(m) }) })
afterEach(() => { setMailTransportForTests(null); vi.useRealTimers(); vi.restoreAllMocks() })

const mk = async (project = 'Acme', name = 'Maya', pin = 'maya-pin-1') => (await act('create', { project, name, email: `${name.toLowerCase()}@example.test`, pin })).json
/** A team whose admin has a verified email. */
const verified = async () => {
  const m = await mk()
  const r = await act('email-verify', { challengeId: m.verify.challengeId, code: lastCode() }, m.token)
  expect(r.json.verified).toBe(true)
  return m
}

describe('email verification', () => {
  it('creating a team needs an address, makes the creator admin and emails a code', async () => {
    expect((await act('create', { project: 'Acme', name: 'Maya', pin: 'maya-pin-1' })).json.code).toBe('bad_email')
    const m = await mk()
    expect(m.me.role).toBe('admin'); expect(m.verify).toMatchObject({ sent: true, configured: true }); expect(m.verify.challengeId).toBeTruthy()
    expect(outbox).toHaveLength(1); expect(outbox[0].to).toBe('maya@example.test'); expect(lastCode()).toMatch(/^\d{6}$/)
    expect((await get('me', m.token)).json).toMatchObject({ email: 'maya@example.test', emailVerified: false })
  })
  it('the right code verifies once; the same code again is refused', async () => {
    const m = await mk(), code = lastCode()
    expect((await act('email-verify', { challengeId: m.verify.challengeId, code }, m.token)).json.verified).toBe(true)
    expect((await get('me', m.token)).json.emailVerified).toBe(true)
    const again = await act('email-verify', { challengeId: m.verify.challengeId, code }, m.token)
    expect(again.status).toBe(400); expect(again.json.code).toBe('bad_code')
  })
  it('only a hash is stored, never the code; the code is not in the ledger or in any reply', async () => {
    const m = await mk(), code = lastCode()
    const rows = (getStore() as any).ot
    expect(JSON.stringify(rows)).not.toContain(code)
    expect(rows[0].code_hash).toMatch(/^[0-9a-f]{64}$/)
    await act('email-verify', { challengeId: m.verify.challengeId, code }, m.token)
    expect(JSON.stringify((await call(ledger, 'GET', undefined, bearer(m.token))).json)).not.toContain(code)
    expect(JSON.stringify(m)).not.toContain(code)
  })
  it('5 wrong tries kill the code, even for the right code afterwards', async () => {
    const m = await mk(), code = lastCode(), wrong = code === '000000' ? '111111' : '000000'
    for (let i = 0; i < 5; i++) expect((await act('email-verify', { challengeId: m.verify.challengeId, code: wrong }, m.token)).json.code).toBe('bad_code')
    expect((await act('email-verify', { challengeId: m.verify.challengeId, code }, m.token)).json.code).toBe('bad_code')
  })
  it('a code expires after 10 minutes', async () => {
    const m = await mk(), code = lastCode()
    vi.useFakeTimers(); vi.setSystemTime(Date.now() + 10 * 60_000 + 1000)
    expect((await act('email-verify', { challengeId: m.verify.challengeId, code }, m.token)).json.code).toBe('bad_code')
  })
  it('a code belongs to one person: a teammate cannot use it, and a wrong purpose does not match', async () => {
    const maya = await mk(), code = lastCode()
    const ben = (await invitePerson(act, maya.token, 'Ben', 'ben-pin-123')).json
    expect((await act('email-verify', { challengeId: maya.verify.challengeId, code }, ben.token)).json.code).toBe('bad_code')
    expect((await act('role-confirm', { challengeId: maya.verify.challengeId, code }, maya.token)).status).toBe(409) // needs a verified address first
    expect((await act('email-verify', { challengeId: maya.verify.challengeId, code }, maya.token)).json.verified).toBe(true) // still unused
  })
  it('sends are limited to 3 an hour per person, counted in the database (so a fresh instance cannot reset it)', async () => {
    const m = await mk() // 1
    expect((await act('email-send', {}, m.token)).status).toBe(200) // 2
    expect((await act('email-send', {}, m.token)).status).toBe(200) // 3
    const r = await act('email-send', {}, m.token)
    expect(r.status).toBe(429); expect(r.json.code).toBe('slow_down')
    resetStoreForTests; // memory store here, but the count comes from stored rows: a new rate-limit window does not help
    const { resetRateLimits } = await import('../api/_lib/ratelimit'); resetRateLimits()
    expect((await act('email-send', {}, m.token)).status).toBe(429)
    expect(outbox).toHaveLength(3)
  })
  it('sends are also limited per address across people', async () => {
    const s = getStore()
    for (let i = 0; i < 3; i++) await s.insertOtp({ id: 'o' + i, purpose: 'verify_email', subject: 'someone-' + i, team: 't', email: 'maya@example.test', code_hash: 'x', attempts: 0, expires_at: new Date(Date.now() + 1000).toISOString(), consumed_at: null, created_at: new Date().toISOString(), meta: null })
    const m = (await act('create', { project: 'Acme', name: 'Maya', email: 'maya@example.test', pin: 'maya-pin-1' })).json
    expect(m.verify.sent).toBe(false) // the address already had 3 codes this hour: no mail, but the account exists
    expect(outbox).toHaveLength(0)
  })
  it('with no email provider the account still works, and anything needing email says so plainly', async () => {
    setMailTransportForTests(null)
    const m = await mk()
    expect(m.verify).toEqual({ sent: false, configured: false })
    const r = await act('email-send', {}, m.token)
    expect(r.status).toBe(503); expect(r.json.code).toBe('email_not_configured')
    expect((await act('pin-forgot', { project: 'Acme', email: 'maya@example.test' })).json.code).toBe('email_not_configured')
  })
  it('changing the address resets verification and the new address must be unused', async () => {
    const m = await verified(); outbox = []
    const ben = (await invitePerson(act, m.token, 'Ben', 'ben-pin-123')).json
    expect((await act('email-send', { email: 'maya@example.test' }, ben.token)).json.code).toBe('email_taken')
    expect((await act('email-send', { email: 'new@example.test' }, m.token)).status).toBe(200)
    expect(outbox[outbox.length - 1].to).toBe('new@example.test')
    expect((await get('me', m.token)).json.emailVerified).toBe(false)
  })
})

describe('forgotten PIN', () => {
  it('a verified address can choose a new PIN with a code; the old PIN stops working; the lock is cleared', async () => {
    const m = await verified(); outbox = []
    const r = await act('pin-forgot', { project: 'acme', email: 'MAYA@example.test' })
    expect(r.status).toBe(200); expect(outbox).toHaveLength(1)
    expect((await act('pin-reset', { challengeId: r.json.challengeId, code: lastCode(), pin: 'short' })).json.code).toBe('bad_pin') // a bad PIN does not burn the code
    expect((await act('pin-reset', { challengeId: r.json.challengeId, code: lastCode(), pin: 'brand-new-pin' })).json.reset).toBe(true)
    expect((await act('signin', { project: 'Acme', name: 'Maya', pin: 'maya-pin-1' })).status).toBe(401)
    expect((await act('signin', { project: 'Acme', name: 'Maya', pin: 'brand-new-pin' })).status).toBe(200)
    expect((await act('pin-reset', { challengeId: r.json.challengeId, code: lastCode(), pin: 'another-pin-1' })).json.code).toBe('bad_code') // single use
    void m
  })
  it('the answer is the same for an unknown team, an unknown address and an unverified one, and no mail goes out', async () => {
    await mk() // address not verified
    const a = await act('pin-forgot', { project: 'Nope', email: 'x@example.test' }), b = await act('pin-forgot', { project: 'Acme', email: 'nobody@example.test' }), c = await act('pin-forgot', { project: 'Acme', email: 'maya@example.test' })
    for (const r of [a, b, c]) { expect(r.status).toBe(200); expect(Object.keys(r.json).sort()).toEqual(['challengeId', 'ok']) }
    expect(outbox).toHaveLength(1) // only the creation code
  })
})

describe('invites and joining', () => {
  const invite = async (m: any, body: object = {}) => act('invite-create', { name: 'Ben', email: 'ben@example.test', role: 'member', agentTool: 'own', ...body }, m.token)
  it('the admin invites by email: the link is mailed, bound to that address, and not shown in the reply', async () => {
    const m = await verified(); outbox = []
    const r = await invite(m)
    expect(r.status).toBe(201); expect(r.json.emailed).toBe(true); expect(r.json.link).toBeUndefined()
    expect(outbox[0].to).toBe('ben@example.test'); const link = /(http\S+#\/join\/\S+)/.exec(outbox[0].text)![1]
    const token = link.split('/join/')[1]
    const info = await get('join-info', undefined, { token })
    expect(info.json).toMatchObject({ team: 'Acme', role: 'member', name: 'Ben', email: 'ben@example.test', agentTool: 'own', repo: null })
    const j = await act('join', { token, name: 'Ben', pin: 'ben-pin-123', agentTool: 'hardy' })
    expect(j.status).toBe(201); expect(j.json.me.role).toBe('member')
    expect((await get('me', j.json.token)).json).toMatchObject({ email: 'ben@example.test', emailVerified: true, agentTool: 'hardy' }) // the mailed link proved the address
    expect((await act('signin', { project: 'Acme', name: 'Ben', pin: 'ben-pin-123' })).status).toBe(200)
  })
  it('the join page shows the team repo when one is linked', async () => {
    const m = await verified()
    await act('repo', { url: 'acme/app' }, m.token)
    const r = await invite(m); const token = outbox[outbox.length - 1].text.split('/join/')[1].split(/\s/)[0]
    expect((await get('join-info', undefined, { token })).json.repo).toBe('acme/app'); void r
  })
  it('with no email provider the admin gets a link to copy, and the person is not marked verified', async () => {
    setMailTransportForTests(null)
    const m = await mk(); const r = await invite(m)
    expect(r.json.emailed).toBe(false); expect(r.json.link).toMatch(/#\/join\/[\w-]{40,}$/)
    const j = await act('join', { token: r.json.link.split('/join/')[1], name: 'Ben', pin: 'ben-pin-123' })
    expect(j.status).toBe(201)
    expect((await get('me', j.json.token)).json.emailVerified).toBe(false)
  })
  it('a link works once, only until it expires, and not after it was cancelled', async () => {
    const m = await verified()
    let r = await invite(m), token = outbox[outbox.length - 1].text.split('/join/')[1].split(/\s/)[0]
    expect((await act('join', { token, name: 'Ben', pin: 'ben-pin-123' })).status).toBe(201)
    expect((await act('join', { token, name: 'Ben2', pin: 'ben-pin-123' })).json.code).toBe('invalid_invite')
    expect((await get('join-info', undefined, { token })).status).toBe(404)
    r = await invite(m, { name: 'Cy', email: 'cy@example.test' }); token = outbox[outbox.length - 1].text.split('/join/')[1].split(/\s/)[0]
    expect((await act('invite-revoke', { id: r.json.invite.id }, m.token)).json.revoked).toBe(true)
    expect((await act('join', { token, name: 'Cy', pin: 'cy-pin-12345' })).json.code).toBe('invalid_invite')
    r = await invite(m, { name: 'Di', email: 'di@example.test' }); token = outbox[outbox.length - 1].text.split('/join/')[1].split(/\s/)[0]
    vi.useFakeTimers(); vi.setSystemTime(Date.now() + 7 * 24 * 3_600_000 + 1000)
    expect((await act('join', { token, name: 'Di', pin: 'di-pin-12345' })).json.code).toBe('invalid_invite')
  })
  it('a made-up or altered token is refused with the same words', async () => {
    const m = await verified(); await invite(m); const token = outbox[outbox.length - 1].text.split('/join/')[1].split(/\s/)[0]
    for (const bad of ['', 'x'.repeat(43), token.slice(0, -2) + 'AA', token + 'x']) {
      expect((await get('join-info', undefined, { token: bad })).json.code, bad).toBe('invalid_invite')
      expect((await act('join', { token: bad, name: 'Ben', pin: 'ben-pin-123' })).json.code, bad).toBe('invalid_invite')
    }
  })
  it('a taken name does not use up the link', async () => {
    const m = await verified(); await invite(m); const token = outbox[outbox.length - 1].text.split('/join/')[1].split(/\s/)[0]
    expect((await act('join', { token, name: 'Maya', pin: 'ben-pin-123' })).json.code).toBe('name_taken')
    expect((await act('join', { token, name: 'Ben', pin: 'ben-pin-123' })).status).toBe(201)
  })
  it('a new invite for the same address replaces the old one; the list shows only open invites', async () => {
    const m = await verified()
    await invite(m); const t1 = outbox[outbox.length - 1].text.split('/join/')[1].split(/\s/)[0]
    await invite(m); const t2 = outbox[outbox.length - 1].text.split('/join/')[1].split(/\s/)[0]
    expect((await act('join', { token: t1, name: 'Ben', pin: 'ben-pin-123' })).json.code).toBe('invalid_invite')
    expect((await get('invites', m.token)).json.invites).toHaveLength(1)
    expect((await act('join', { token: t2, name: 'Ben', pin: 'ben-pin-123' })).status).toBe(201)
    expect((await get('invites', m.token)).json.invites).toHaveLength(0)
  })
  it('only an admin sees or makes invites; a stored invite holds a hash, not the link secret', async () => {
    const m = await verified(); const ben = (await invitePerson(act, m.token, 'Ben', 'ben-pin-123')).json
    expect((await get('invites', ben.token)).status).toBe(403)
    expect((await act('invite-create', { name: 'Cy', email: 'cy@example.test' }, ben.token)).status).toBe(403)
    const r = await invite(m, { name: 'Cy', email: 'cy@example.test' }); const token = outbox[outbox.length - 1].text.split('/join/')[1].split(/\s/)[0]
    expect(JSON.stringify((getStore() as any).iv)).not.toContain(token); void r
  })
  it('an invite for an address that already has an account is refused', async () => {
    const m = await verified()
    expect((await invite(m, { name: 'Zed', email: 'MAYA@example.test' })).json.code).toBe('email_taken')
  })
})

describe('admin controls', () => {
  it('removing someone stops their session at once, and their agent token; the ledger records it', async () => {
    const m = await verified(); const ben = (await invitePerson(act, m.token, 'Ben', 'ben-pin-123')).json
    const agent = await import('../api/_lib/agent/token'); const at = (await call(agent.default, 'POST', {}, bearer(ben.token))).json.token
    expect((await get('me', ben.token)).status).toBe(200)
    const id = (await get('x', m.token)).json.members.find((x: any) => x.name === 'Ben').id
    expect((await act('member-remove', { memberId: id }, m.token)).json.removed).toBe(true)
    expect((await get('me', ben.token)).status).toBe(401)
    const next = await import('../api/_lib/agent/next'); expect((await call(next.default, 'GET', undefined, bearer(at))).status).toBe(401)
    expect((await act('signin', { project: 'Acme', name: 'Ben', pin: 'ben-pin-123' })).status).toBe(401)
    expect(JSON.stringify((await call(ledger, 'GET', undefined, bearer(m.token))).json)).toContain('Removed Ben')
  })
  it('you cannot remove yourself, and a member cannot remove anyone', async () => {
    const m = await verified(); const ben = (await invitePerson(act, m.token, 'Ben', 'ben-pin-123')).json
    const list = (await get('x', m.token)).json.members, mayaId = list.find((x: any) => x.name === 'Maya').id, benId = list.find((x: any) => x.name === 'Ben').id
    expect((await act('member-remove', { memberId: mayaId }, m.token)).json.code).toBe('remove_self')
    expect((await act('member-remove', { memberId: mayaId }, ben.token)).status).toBe(403)
    expect((await act('member-remove', { memberId: benId }, ben.token)).status).toBe(403)
  })
  it('admin or the person themselves can change the agent tool; nobody else', async () => {
    const m = await verified(); const ben = (await invitePerson(act, m.token, 'Ben', 'ben-pin-123', 'member', 'hardy')).json, cy = (await invitePerson(act, m.token, 'Cy', 'cy-pin-12345')).json
    const benId = (await get('x', m.token)).json.members.find((x: any) => x.name === 'Ben').id
    expect((await act('member-tool', { memberId: benId, agentTool: 'own' }, m.token)).json.agentTool).toBe('own')
    expect((await act('member-tool', { agentTool: 'hardy' }, ben.token)).json.agentTool).toBe('hardy')
    expect((await act('member-tool', { memberId: benId, agentTool: 'own' }, cy.token)).status).toBe(403)
    expect((await act('member-tool', { agentTool: 'bogus' }, ben.token)).status).toBe(400)
  })
  it('roles come from the database, not the token: a demoted admin is refused with their old token', async () => {
    const m = await verified(); const ben = (await invitePerson(act, m.token, 'Ben', 'ben-pin-123')).json
    const benId = (await get('x', m.token)).json.members.find((x: any) => x.name === 'Ben').id
    // promote Ben with a code
    const s = await act('role-start', { memberId: benId, role: 'admin' }, m.token); outbox = outbox.slice(-1)
    expect((await act('role-confirm', { challengeId: s.json.challengeId, code: lastCode() }, m.token)).json.role).toBe('admin')
    expect((await get('invites', ben.token)).status).toBe(200) // Ben's token still says "member", the database says admin
    // demote Ben again
    const s2 = await act('role-start', { memberId: benId, role: 'member' }, m.token)
    await act('role-confirm', { challengeId: s2.json.challengeId, code: lastCode() }, m.token)
    expect((await get('invites', ben.token)).status).toBe(403)
  })
  it('a role change needs the admin\'s own verified address and a correct code, and a team never loses its last admin', async () => {
    const m = await mk(); const ben = (await invitePerson(act, m.token, 'Ben', 'ben-pin-123')).json
    const benId = (await get('x', m.token)).json.members.find((x: any) => x.name === 'Ben').id
    expect((await act('role-start', { memberId: benId, role: 'admin' }, m.token)).json.code).toBe('email_not_verified')
    await act('email-verify', { challengeId: m.verify.challengeId, code: codeOf(outbox[0]) }, m.token)
    const s = await act('role-start', { memberId: benId, role: 'admin' }, m.token)
    expect((await act('role-confirm', { challengeId: s.json.challengeId, code: '123456' }, m.token)).json.code).toBe('bad_code')
    expect((await act('role-confirm', { challengeId: s.json.challengeId, code: lastCode() }, ben.token)).status).toBe(403)
    expect((await act('role-start', { memberId: (await get('x', m.token)).json.members[0].id, role: 'member' }, m.token)).json.code).toBe('last_admin')
  })
})

describe('handing the admin role to someone else', () => {
  /** Maya (admin, verified) and Ben (member, verified by the mailed link). */
  const pair = async () => {
    const m = await verified(); outbox = []
    await act('invite-create', { name: 'Ben', email: 'ben@example.test' }, m.token)
    const j = await act('join', { token: outbox[0].text.split('/join/')[1].split(/\s/)[0], name: 'Ben', pin: 'ben-pin-123' })
    outbox = []
    const benId = (await get('x', m.token)).json.members.find((x: any) => x.name === 'Ben').id
    return { m, ben: j.json, benId }
  }
  it('code and PIN from the admin, then the member accepts: roles swap and every step is in the ledger', async () => {
    const { m, ben, benId } = await pair()
    const s = await act('transfer-start', { to: benId }, m.token)
    expect(s.status).toBe(200); expect(outbox[0].to).toBe('maya@example.test'); expect(s.json.to).toBe('Ben')
    expect((await act('transfer-confirm', { challengeId: s.json.challengeId, code: lastCode(), pin: 'wrong-pin-xx' }, m.token)).json.code).toBe('bad_pin_confirm')
    expect((await act('transfer-confirm', { challengeId: s.json.challengeId, code: '000000', pin: 'maya-pin-1' }, m.token)).json.code).toBe('bad_code')
    const c = await act('transfer-confirm', { challengeId: s.json.challengeId, code: lastCode(), pin: 'maya-pin-1' }, m.token)
    expect(c.status).toBe(201)
    expect(outbox.some(x => x.to === 'ben@example.test' && x.subject.includes('wants to make you admin'))).toBe(true)
    // nothing changed yet
    expect((await get('x', m.token)).json.me.role).toBe('admin')
    const t = await get('transfer', ben.token); expect(t.json.incoming).toHaveLength(1); expect(t.json.incoming[0].from).toBe('Maya')
    expect((await get('transfer', m.token)).json.outgoing).toHaveLength(1)
    // only Ben can answer
    expect((await act('transfer-respond', { id: t.json.incoming[0].id, accept: true }, m.token)).status).toBe(404)
    expect((await act('transfer-respond', { id: t.json.incoming[0].id, accept: true }, ben.token)).json.status).toBe('accepted')
    expect((await get('x', ben.token)).json.me.role).toBe('admin'); expect((await get('x', m.token)).json.me.role).toBe('member')
    expect((await get('invites', m.token)).status).toBe(403) // the old admin's old token no longer opens admin pages
    expect((await get('invites', ben.token)).status).toBe(200)
    const rows = (await call(ledger, 'GET', undefined, bearer(ben.token))).json.rows.map((r: any) => r.what).join('\n')
    expect(rows).toContain('Offered the admin role to Ben'); expect(rows).toContain('Accepted the admin role')
    expect(verifyChain(await getStore().allLedger()).ok).toBe(true)
    expect((await act('transfer-respond', { id: t.json.incoming[0].id, accept: true }, ben.token)).status).toBe(404) // answered once
  })
  it('the member can decline, and nothing changes', async () => {
    const { m, ben, benId } = await pair()
    const s = await act('transfer-start', { to: benId }, m.token); await act('transfer-confirm', { challengeId: s.json.challengeId, code: lastCode(), pin: 'maya-pin-1' }, m.token)
    const id = (await get('transfer', ben.token)).json.incoming[0].id
    expect((await act('transfer-respond', { id, accept: false }, ben.token)).json.status).toBe('declined')
    expect((await get('x', m.token)).json.me.role).toBe('admin'); expect((await get('x', ben.token)).json.me.role).toBe('member')
    expect((await get('transfer', ben.token)).json.incoming).toHaveLength(0)
  })
  it('a request ends after 48 hours', async () => {
    const { m, ben, benId } = await pair()
    const s = await act('transfer-start', { to: benId }, m.token); await act('transfer-confirm', { challengeId: s.json.challengeId, code: lastCode(), pin: 'maya-pin-1' }, m.token)
    const id = (await get('transfer', ben.token)).json.incoming[0].id
    vi.useFakeTimers(); vi.setSystemTime(Date.now() + 48 * 3_600_000 + 1000)
    const again = (await act('signin', { project: 'Acme', name: 'Ben', pin: 'ben-pin-123' })).json.token // sessions last 8 hours
    expect((await act('transfer-respond', { id, accept: true }, again)).json.code).toBe('expired')
    expect((await get('transfer', again)).json.incoming).toHaveLength(0)
  })
  it('the admin can cancel an open offer; only one offer at a time', async () => {
    const { m, ben, benId } = await pair()
    const s = await act('transfer-start', { to: benId }, m.token); await act('transfer-confirm', { challengeId: s.json.challengeId, code: lastCode(), pin: 'maya-pin-1' }, m.token)
    expect((await act('transfer-start', { to: benId }, m.token)).json.code).toBe('transfer_pending')
    const id = (await get('transfer', m.token)).json.outgoing[0].id
    expect((await act('transfer-cancel', { id }, ben.token)).status).toBe(403)
    expect((await act('transfer-cancel', { id }, m.token)).json.cancelled).toBe(true)
    expect((await act('transfer-respond', { id, accept: true }, ben.token)).status).toBe(404)
  })
  it('a person with an unverified address cannot be offered the role; the admin must be verified too', async () => {
    const m = await verified(); setMailTransportForTests(null)
    const r = await act('invite-create', { name: 'Ben', email: 'ben@example.test' }, m.token) // no mail: link to copy, address not proven
    const j = await act('join', { token: r.json.link.split('/join/')[1], name: 'Ben', pin: 'ben-pin-123' }); setMailTransportForTests(async x => { outbox.push(x) })
    const benId = (await get('x', m.token)).json.members.find((x: any) => x.name === 'Ben').id
    expect((await act('transfer-start', { to: benId }, m.token)).json.code).toBe('target_email_unverified')
    expect((await act('transfer-start', { to: benId }, j.json.token)).status).toBe(403)
    expect((await act('transfer-start', { to: (await get('x', m.token)).json.members[0].id }, m.token)).status).toBe(400) // not yourself
  })
  it('a PIN guessed wrong here counts toward the sign-in lock', async () => {
    const { m, benId } = await pair()
    const s = await act('transfer-start', { to: benId }, m.token)
    for (let i = 0; i < 5; i++) await act('transfer-confirm', { challengeId: s.json.challengeId, code: lastCode(), pin: 'nope-nope-' + i }, m.token)
    expect((await act('signin', { project: 'Acme', name: 'Maya', pin: 'maya-pin-1' })).json.code).toBe('locked')
  })
  it('if the offering admin was demoted meanwhile, accepting is refused', async () => {
    const { m, ben, benId } = await pair()
    const s = await act('transfer-start', { to: benId }, m.token); await act('transfer-confirm', { challengeId: s.json.challengeId, code: lastCode(), pin: 'maya-pin-1' }, m.token)
    await getStore().patchMember((await get('x', m.token)).json.members[0].id, { role: 'member' }, {})
    const id = (await get('transfer', ben.token)).json.incoming[0].id
    expect((await act('transfer-respond', { id, accept: true }, ben.token)).json.code).toBe('transfer_void')
    expect((await get('x', ben.token)).json.me.role).toBe('member')
  })
})
