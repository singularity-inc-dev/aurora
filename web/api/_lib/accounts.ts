import { createHmac } from 'node:crypto'
import { HttpError, q1, type Req } from './http.js'
import { LOCK_AFTER, LOCK_MS, checkPin, deriveKey, hashPin, issueToken, pinValid, principalOf, stampOf, type Principal } from './auth.js'
import { noteSignIn } from './admin.js'
import { appendLedger } from './ledger.js'
import { MailFailure, NOT_CONFIGURED, REASON_TEXT, mailReady, mailState, sendMail } from './mailer.js'
import { consumeOtp, createOtp } from './otp.js'
import { getStore, type Store } from './store.js'
import { repoSlug } from './github.js'
import type { InviteRow, Member, TransferRow } from './types.js'

/**
 * Accounts beyond sign-in: email addresses and their one-time-code check, invites and joining, forgotten PINs, member controls,
 * and handing the admin role to someone else. Everything runs inside the existing /api/team function (action=...).
 * Roles are always read from the database (requireMember); the token never decides who is an admin.
 */
export const PROJECT = /^[A-Za-z0-9][A-Za-z0-9 _-]{1,39}$/
/** A person's name as they write it: one or more words, in any alphabet, 2 to 24 characters. */
export const NAME = /^(?=.{2,24}$)\p{L}[\p{L}\p{M}\p{N}_-]*(?:[ '’.]{1,2}[\p{L}\p{M}\p{N}_-]+)*\.?$/u
export const NAME_HELP = 'A name is 2 to 24 letters. Spaces, numbers, - and _ are fine, and it starts with a letter.'
export const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/
export const INVITE_TTL_MS = 7 * 24 * 3_600_000, TRANSFER_TTL_MS = 48 * 3_600_000
export const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
export const emailOf = (v: unknown) => text(v, 254).toLowerCase()
/** "mary ann" becomes "Mary Ann". */
export const cap1 = (s: string) => s.replace(/(^|[ '’.])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
export const maskEmail = (e: string) => { const [u, d] = e.split('@'); return `${u.slice(0, 1)}${'*'.repeat(Math.max(1, Math.min(6, u.length - 1)))}@${d}` }
const nowIso = () => new Date().toISOString()
const ledger = (store: Store, projectId: string, who: string, what: string) => appendLedger(store, { who: cap1(who), what, allowed_by: cap1(who), model: 'none', kind: 'manual', project_id: projectId })

export const sessionFor = (m: Pick<Member, 'id' | 'project_id' | 'name' | 'role'> & { pin_salt?: string }, projectName: string, stay = false) => {
  const p = { ...principalOf(m), stamp: stampOf(m) }
  return { token: issueToken(p, Date.now(), stay), me: { name: m.name, role: m.role, owner: p.owner, projectId: p.projectId, project: projectName } }
}
/** Where links in emails point: APP_URL if set, else the site the request came from. */
export function appBase(req: Req) {
  const env = process.env.APP_URL?.trim().replace(/\/+$/, '')
  if (env) return env
  const h = (k: string) => { const v = req.headers[k]; return Array.isArray(v) ? v[0] : v }
  const host = h('x-forwarded-host') || h('host') || 'localhost'
  return `${h('x-forwarded-proto') || (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https')}://${host}`
}

// ---- PIN checks that count wrong tries (shared with sign-in) ----
export async function recordWrongPin(store: Store, projectId: string, m: Member) {
  for (let i = 0; i < 6; i++) {
    const cur = await store.memberById(m.id); if (!cur) return
    const n = cur.failed_attempts + 1, lock = n >= LOCK_AFTER
    const done = await store.patchMember(cur.id, lock ? { failed_attempts: 0, locked_until: new Date(Date.now() + LOCK_MS).toISOString() } : { failed_attempts: n }, { failed_attempts: cur.failed_attempts })
    if (done) { if (lock) await appendLedger(store, { who: 'Hardy', what: `Locked ${m.name}'s sign-in for 10 minutes after ${LOCK_AFTER} wrong PINs`, allowed_by: 'Team rule', model: 'none', kind: 'blocked', project_id: projectId }); return }
  }
}
async function confirmPin(store: Store, m: Member, pin: unknown) {
  if (m.locked_until && Date.parse(m.locked_until) > Date.now()) throw new HttpError(429, 'locked', `Too many wrong passwords. ${m.name} is locked until ${new Date(m.locked_until).toISOString().slice(11, 16)} UTC.`)
  if (typeof pin === 'string' && pin.length <= 200 && (await checkPin(pin, m))) { if (m.failed_attempts) await store.patchMember(m.id, { failed_attempts: 0 }, {}); return }
  await recordWrongPin(store, m.project_id, m)
  throw new HttpError(400, 'bad_pin_confirm', 'That PIN is not right.')
}

// ---- Mail ----
const codeMail = (code: string, what: string) => `Your Aurora code is ${code}\n\nIt is for: ${what}.\nIt works once and expires in 10 minutes.\n\nIf you did not ask for this, ignore this email. Nobody can use the code without your PIN or your open session.`
/** Makes a code and emails it. Returns the id the browser keeps. Throws email_not_configured when nothing can be sent. */
async function emailCode(store: Store, m: Member, purpose: 'verify_email' | 'reset_pin' | 'role_change' | 'admin_transfer', what: string, subject: string, meta?: Record<string, unknown>) {
  if (!m.email) throw new HttpError(409, 'no_email', 'Add your email address first.')
  if (!mailReady()) throw NOT_CONFIGURED
  const { id, code } = await createOtp(store, { purpose, subject: m.id, team: m.project_id, email: m.email, meta })
  await sendMail({ to: m.email, subject, text: codeMail(code, what) })
  return id
}
/** Used right after a team is created: tries to send the first code and says plainly if it could not. */
export async function startVerify(store: Store, m: Member): Promise<{ sent: boolean; configured: boolean; challengeId?: string }> {
  if (!mailReady()) return { sent: false, configured: false }
  try { return { sent: true, configured: true, challengeId: await emailCode(store, m, 'verify_email', 'confirming your email address', 'Your Aurora code') } }
  catch { return { sent: false, configured: true } }
}

const needVerified = (m: Member) => { if (!m.email || !m.email_verified_at) throw new HttpError(409, 'email_not_verified', 'Verify your email address first. Codes for sensitive changes go to it.') }
const teamAdmins = async (store: Store, team: string) => (await store.members(team)).filter(x => x.role === 'admin')
const hashToken = (t: string) => createHmac('sha256', deriveKey('aurora-invite-v1')).update(t).digest('hex')
/** The link's secret is derived from the invite id with a server key, so an admin can be shown the link again later without the secret being stored. */
const tokenFor = (id: string) => createHmac('sha256', deriveKey('aurora-invite-link-v1')).update(id).digest('base64url')
const linkFor = (req: Req, token: string) => `${appBase(req)}/#/join/${token}`
/** The link is shown only when the stored hash matches the derived secret (invites made before this change cannot be shown again). */
const inviteView = (i: InviteRow, req?: Req) => ({ id: i.id, name: i.name, email: i.email, role: i.role, emailed: i.emailed, expiresAt: i.expires_at, link: req && i.token_hash === hashToken(tokenFor(i.id)) ? linkFor(req, tokenFor(i.id)) : null })
const usable = (i: InviteRow | null, now = Date.now()) => !!i && !i.used_at && !i.revoked_at && Date.parse(i.expires_at) > now
const BAD_INVITE = new HttpError(404, 'invalid_invite', 'This invite link is not valid or has expired. Ask your team admin for a new one.')

/** Actions that need a signed-in member (the public ones are pin-forgot, pin-reset and join). */
export const ACCOUNT_ACTIONS = new Set(['email-send', 'email-verify', 'mail-test', 'transfer-respond', 'invite-create', 'invite-revoke', 'member-remove', 'role-start', 'role-confirm', 'transfer-start', 'transfer-confirm', 'transfer-cancel', 'account-delete', 'team-make', 'team-new', 'switch', 'join-more'])

type Result = { status?: number; body: Record<string, unknown> }

/** GET actions. `me` is null for the public ones. */
export async function accountsGet(action: string | undefined, req: Req, me: Principal | null): Promise<Result | null> {
  const store = getStore()
  if (action === 'join-info') {
    const token = q1(req.query.token) ?? ''
    const inv = token.length >= 20 && token.length <= 100 ? await store.inviteByHash(hashToken(token)) : null
    if (!inv || !usable(inv)) throw BAD_INVITE
    const [proj, mem] = await Promise.all([store.project(inv.team), store.members(inv.team)])
    if (!proj) throw BAD_INVITE
    return { body: { team: proj.name, role: inv.role, name: inv.name, email: inv.email, repo: repoSlug(proj.repo_url) ?? null, people: mem.length } }
  }
  if (!me) return null
  if (action === 'me') {
    const m = await store.memberById(me.memberId); if (!m) throw new HttpError(401, 'sign_in', 'Sign in first.')
    return { body: { name: m.name, role: m.role, email: m.email ?? null, emailVerified: !!m.email_verified_at, mailOn: mailReady() } }
  }
  if (action === 'invites') {
    if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only an admin can see invites.')
    return { body: { invites: await invitesFor(store, me.projectId, req), mailOn: mailReady() } }
  }
  if (action === 'mail-status') {
    if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only an admin can see the email status.')
    return { body: { ...(await mailState()) } }
  }
  if (action === 'transfer') return { body: { ...(await transfersFor(store, me)) } }
  return null
}
export const invitesFor = async (store: Store, team: string, req: Req) => (await store.invites(team)).filter(i => usable(i)).map(i => inviteView(i, req))
export async function transfersFor(store: Store, me: Principal) {
    const all = await store.transfers(me.projectId), mem = await store.members(me.projectId), nameOf = (id: string) => mem.find(x => x.id === id)?.name ?? 'Someone'
    const live: TransferRow[] = []
    for (const t of all) {
      if (t.status !== 'pending') continue
      if (Date.parse(t.expires_at) <= Date.now()) { await store.patchTransfer(t.id, { status: 'expired', decided_at: nowIso() }, { status: 'pending' }); continue }
      live.push(t)
    }
    const v = (t: TransferRow) => ({ id: t.id, from: nameOf(t.from_member), to: nameOf(t.to_member), expiresAt: t.expires_at })
    return { incoming: live.filter(t => t.to_member === me.memberId).map(v), outgoing: live.filter(t => t.from_member === me.memberId).map(v) }
}

/** POST actions. Returns null for an action it does not know. */
export async function accountsPost(action: string | undefined, req: Req, b: Record<string, unknown>, me: Principal | null): Promise<Result | null> {
  const store = getStore()

  // ---------- public ----------
  if (action === 'pin-forgot') {
    const project = text(b.project, 40), email = emailOf(b.email)
    if (!mailReady()) throw NOT_CONFIGURED
    // The same answer whether or not anyone matches, so this cannot be used to find out who has an account.
    const answer: { challengeId: string } = { challengeId: crypto.randomUUID() }
    if (!EMAIL.test(email)) return { body: answer }
    // By email alone: the new PIN then works in every space where this person has checked the same address.
    const proj = project ? await store.projectByName(project) : null, m = proj ? await store.memberByEmail(proj.id, email) : project ? null : (await store.membersByEmail(email)).find(x => x.email_verified_at) ?? null
    if (m && m.email_verified_at) {
      try { answer.challengeId = await emailCode(store, m, 'reset_pin', 'choosing a new password', 'Reset your Aurora password', project ? undefined : { everywhere: true }) } catch { /* rate limit or mail trouble: same answer */ }
    }
    return { body: answer }
  }
  if (action === 'pin-reset') {
    if (!pinValid(b.pin)) throw new HttpError(400, 'bad_pin', 'The password must be at least 6 characters.')
    const row = await consumeOtp(store, b.challengeId, b.code, { purpose: 'reset_pin' })
    const m = await store.memberById(row.subject)
    if (!m || m.email?.toLowerCase() !== row.email) throw new HttpError(400, 'bad_code', 'That code is not right or has expired.')
    const all = row.meta?.everywhere === true ? (await store.membersByEmail(row.email)).filter(x => x.email_verified_at) : [m], pin = await hashPin(b.pin)
    for (const x of all) { await store.patchMember(x.id, { ...pin, failed_attempts: 0, locked_until: null }, {}); await ledger(store, x.project_id, x.name, 'Chose a new PIN with an emailed code') }
    return { body: { reset: true } }
  }
  if (action === 'join') {
    const token = text(b.token, 100), name = text(b.name, 24)
    const inv = token.length >= 20 ? await store.inviteByHash(hashToken(token)) : null
    if (!inv || !usable(inv)) throw BAD_INVITE
    if (!NAME.test(name)) throw new HttpError(400, 'bad_name', NAME_HELP)
    if (!pinValid(b.pin)) throw new HttpError(400, 'bad_pin', 'The password must be at least 6 characters.')
    const proj = await store.project(inv.team); if (!proj) throw BAD_INVITE
    if (await store.member(inv.team, name)) throw new HttpError(409, 'name_taken', 'That name is already used in this team. Pick another.')
    if (await store.memberByEmail(inv.team, inv.email)) throw new HttpError(409, 'email_taken', 'This address already has an account in this team. Sign in instead.')
    // Single use: claim the invite first (compare-and-set), then create the person; give the invite back if that fails.
    const usedAt = nowIso()
    if (!(await store.patchInvite(inv.id, { used_at: usedAt }, { used_at: null, revoked_at: null }))) throw BAD_INVITE
    const m: Member = { id: crypto.randomUUID(), project_id: inv.team, name, role: inv.role, email: inv.email, email_verified_at: inv.emailed ? usedAt : null, ...(await hashPin(b.pin)), failed_attempts: 0, locked_until: null, created_at: usedAt }
    let ok = false
    try { ok = await store.insertMember(m) } catch (e) { await store.patchInvite(inv.id, { used_at: null }, { used_at: usedAt }); throw e }
    if (!ok) { await store.patchInvite(inv.id, { used_at: null }, { used_at: usedAt }); throw new HttpError(409, 'name_taken', 'That name is already used in this team. Pick another.') }
    await store.insertCap({ project_id: inv.team, owner: name.toLowerCase(), cap_cents: parseInt(process.env.DEFAULT_CAP_CENTS ?? '1000', 10) || 1000, spent_cents: 0 })
    await ledger(store, inv.team, name, `Joined the team as ${inv.role} with an invite`); await noteSignIn(req, m, true, 'invite')
    return { status: 201, body: { ...sessionFor(m, proj.name, b.stay === true), team: proj.name } }
  }

  if (!me) return null

  // ---------- any signed-in member ----------
  if (action === 'team-make') {
    // Teams are made inside Aurora. The space a person has worked in alone gets a name and can invite people.
    const p = await store.project(me.projectId), name = text(b.name, 40)
    if (!p?.solo) throw new HttpError(409, 'already_team', 'This space is already a team.')
    if (!PROJECT.test(name)) throw new HttpError(400, 'bad_project', 'A team name is 2 to 40 letters, numbers, spaces, - or _.')
    if (!(await store.patchProject(p.id, { name, solo: false }))) throw new HttpError(409, 'team_taken', 'That team name is taken.')
    await ledger(store, p.id, me.name, `Created the team "${name}"`)
    return { status: 201, body: { ...sessionFor((await store.memberById(me.memberId))!, name, b.stay === true) } }
  }
  if (action === 'account-delete') {
    // Everything at once: this person in every space where the same address was checked. Asked twice on screen and confirmed with the PIN.
    const m = (await store.memberById(me.memberId))!; await confirmPin(store, m, b.pin)
    const all = m.email && m.email_verified_at ? (await store.membersByEmail(m.email)).filter(x => x.email_verified_at) : [m], teams: Array<{ x: Member; alone: boolean }> = []
    for (const x of all) { const people = await store.members(x.project_id), alone = people.length === 1; if (!alone && x.role === 'admin' && people.filter(y => y.role === 'admin').length === 1) throw new HttpError(409, 'last_admin', `You are the only admin of "${(await store.project(x.project_id))?.name}". Hand the admin role to someone else there first, on the Team page.`); teams.push({ x, alone }) }
    for (const { x, alone } of teams) {
      // The ledger keeps its lines (a chain cannot lose one), so the space itself stays as an empty shell without a name.
      if (alone) { await store.wipeSpace(x.project_id); await store.patchProject(x.project_id, { name: `deleted ${crypto.randomUUID()}`, settings: {} }) }
      await store.deleteMember(x.id)
      await appendLedger(store, { who: 'Someone', what: 'Deleted their account', allowed_by: 'The person', model: 'none', kind: 'manual', project_id: x.project_id })
    }
    return { body: { deleted: true } }
  }
  if (action === 'team-new') {
    // One more team for the same person: same name, same PIN. Only with a checked address, because switching between spaces goes by it.
    const m = (await store.memberById(me.memberId))!, name = text(b.name, 40)
    if (!PROJECT.test(name)) throw new HttpError(400, 'bad_project', 'A team name is 2 to 40 letters, numbers, spaces, - or _.')
    if (!m.email || !m.email_verified_at) throw new HttpError(409, 'email_not_verified', 'Check your email address first (Preferences, Account). You switch between teams with it.')
    if ((await store.membersByEmail(m.email)).length >= 10) throw new HttpError(409, 'too_many', 'You are already in 10 spaces.')
    const p = await store.createProject(name); if (!p) throw new HttpError(409, 'team_taken', 'That team name is taken.')
    const more: Member = { id: crypto.randomUUID(), project_id: p.id, name: m.name, role: 'admin', email: m.email, email_verified_at: m.email_verified_at, pin_hash: m.pin_hash, pin_salt: m.pin_salt, failed_attempts: 0, locked_until: null, created_at: nowIso() }
    await store.insertMember(more); await store.insertCap({ project_id: p.id, owner: m.name.toLowerCase(), cap_cents: parseInt(process.env.DEFAULT_CAP_CENTS ?? '1000', 10) || 1000, spent_cents: 0 })
    await store.openCredits(p.id, 50) // enough to try it; the full pilot credits come once per person, not once per team
    await ledger(store, p.id, m.name, `Created the team "${name}"`)
    return { status: 201, body: { ...sessionFor(more, name, b.stay === true) } }
  }
  if (action === 'switch') {
    // Only between spaces where the same address was checked, so nobody can walk into a space by typing someone's email.
    const m = (await store.memberById(me.memberId))!, to = m.email && m.email_verified_at ? (await store.membersByEmail(m.email)).find(x => x.project_id === b.space && x.email_verified_at) : null, p = to && (await store.project(to.project_id))
    if (!to || !p) throw new HttpError(404, 'not_found', 'That is not one of your spaces.')
    return { body: { ...sessionFor(to, p.solo ? 'Just you' : p.name, b.stay === true) } }
  }
  if (action === 'join-more') {
    // An invited person who already has an account: same name, same PIN, one more space.
    const token = text(b.token, 100), inv = token.length >= 20 ? await store.inviteByHash(hashToken(token)) : null, m = (await store.memberById(me.memberId))!
    if (!inv || !usable(inv)) throw BAD_INVITE
    if (m.email?.toLowerCase() !== inv.email || !m.email_verified_at) throw new HttpError(403, 'other_email', `This invite is for ${maskEmail(inv.email)}. Sign in with that address, or ask for a new invite.`)
    const p = await store.project(inv.team); if (!p) throw BAD_INVITE
    if (await store.memberByEmail(inv.team, inv.email)) throw new HttpError(409, 'email_taken', 'You are already in this team.')
    const usedAt = nowIso(); if (!(await store.patchInvite(inv.id, { used_at: usedAt }, { used_at: null, revoked_at: null }))) throw BAD_INVITE
    let name = m.name; for (let i = 2; await store.member(inv.team, name); i++) name = `${m.name.slice(0, 21)}${i}`
    const more: Member = { id: crypto.randomUUID(), project_id: inv.team, name, role: inv.role, email: inv.email, email_verified_at: usedAt, pin_hash: m.pin_hash, pin_salt: m.pin_salt, failed_attempts: 0, locked_until: null, created_at: usedAt }
    if (!(await store.insertMember(more))) { await store.patchInvite(inv.id, { used_at: null }, { used_at: usedAt }); throw new HttpError(409, 'name_taken', 'That name was just taken in this team. Try again.') }
    await store.insertCap({ project_id: inv.team, owner: name.toLowerCase(), cap_cents: parseInt(process.env.DEFAULT_CAP_CENTS ?? '1000', 10) || 1000, spent_cents: 0 })
    await ledger(store, inv.team, name, `Joined the team as ${inv.role} with an invite`)
    return { status: 201, body: { ...sessionFor(more, p.name, b.stay === true) } }
  }
  if (action === 'email-send') {
    const m = (await store.memberById(me.memberId))!, want = b.email === undefined ? (m.email ?? '') : emailOf(b.email)
    if (!EMAIL.test(want)) throw new HttpError(400, 'bad_email', 'Enter a valid email address.')
    if (m.email_verified_at && want === m.email) return { body: { alreadyVerified: true } }
    const other = await store.memberByEmail(m.project_id, want)
    if (other && other.id !== m.id) throw new HttpError(409, 'email_taken', 'That address is already used by someone in this team.')
    if (!mailReady()) throw NOT_CONFIGURED
    let cur = m
    if (want !== m.email) { cur = (await store.patchMember(m.id, { email: want, email_verified_at: null }, {})) ?? m }
    const id = await emailCode(store, cur, 'verify_email', 'confirming your email address', 'Your Aurora code')
    return { body: { challengeId: id, sentTo: maskEmail(want) } }
  }
  if (action === 'email-verify') {
    const m = (await store.memberById(me.memberId))!
    const row = await consumeOtp(store, b.challengeId, b.code, { purpose: 'verify_email', subject: m.id, team: m.project_id })
    if (!m.email || m.email.toLowerCase() !== row.email) throw new HttpError(400, 'bad_code', 'That code is not right or has expired.')
    await store.patchMember(m.id, { email_verified_at: nowIso() }, {})
    await ledger(store, m.project_id, m.name, 'Verified their email address')
    return { body: { verified: true } }
  }
  if (action === 'transfer-respond') {
    const t = (await store.transfers(me.projectId)).find(x => x.id === b.id && x.to_member === me.memberId)
    if (!t || t.status !== 'pending') throw new HttpError(404, 'not_found', 'There is no open request like that for you.')
    if (Date.parse(t.expires_at) <= Date.now()) { await store.patchTransfer(t.id, { status: 'expired', decided_at: nowIso() }, { status: 'pending' }); throw new HttpError(410, 'expired', 'This request expired. Ask for a new one.') }
    const from = await store.memberById(t.from_member)
    if (b.accept !== true) {
      await store.patchTransfer(t.id, { status: 'declined', decided_at: nowIso() }, { status: 'pending' })
      await ledger(store, me.projectId, me.name, `Declined the admin role offered by ${from?.name ?? 'the admin'}`)
      return { body: { status: 'declined' } }
    }
    if (!from || from.role !== 'admin') { await store.patchTransfer(t.id, { status: 'cancelled', decided_at: nowIso() }, { status: 'pending' }); throw new HttpError(409, 'transfer_void', 'The person who offered this is no longer an admin, so the request was cancelled.') }
    if (!(await store.patchTransfer(t.id, { status: 'accepted', decided_at: nowIso() }, { status: 'pending' }))) throw new HttpError(409, 'transfer_void', 'This request was already answered.')
    await store.patchMember(me.memberId, { role: 'admin' }, {})        // promote first: the team is never without an admin
    await store.patchMember(from.id, { role: 'member' }, { role: 'admin' })
    await ledger(store, me.projectId, me.name, `Accepted the admin role. ${from.name} is now a member`)
    return { body: { status: 'accepted', role: 'admin' } }
  }

  // ---------- admin only ----------
  if (me.role !== 'admin') {
    if (['invite-create', 'invite-revoke', 'mail-test', 'member-remove', 'role-start', 'role-confirm', 'transfer-start', 'transfer-confirm', 'transfer-cancel'].includes(action ?? '')) throw new HttpError(403, 'not_admin', 'Only an admin can do this.')
    return null
  }
  const adminM = (await store.memberById(me.memberId))!

  if (action === 'invite-create') {
    const name = text(b.name, 24), email = emailOf(b.email), role = b.role === 'admin' ? 'admin' : 'member'
    if (!NAME.test(name)) throw new HttpError(400, 'bad_name', NAME_HELP)
    if (!EMAIL.test(email)) throw new HttpError(400, 'bad_email', 'Enter a valid email address.')
    if (await store.member(me.projectId, name)) throw new HttpError(409, 'name_taken', 'That name is already used in this team.')
    if (await store.memberByEmail(me.projectId, email)) throw new HttpError(409, 'email_taken', 'That address already has an account in this team.')
    const live = (await store.invites(me.projectId)).filter(i => usable(i))
    if (live.length >= 50) throw new HttpError(429, 'too_many_invites', 'There are 50 open invites. Revoke some first.')
    for (const o of live.filter(i => i.email === email)) await store.patchInvite(o.id, { revoked_at: nowIso() }, { used_at: null, revoked_at: null })
    const id = crypto.randomUUID(), token = tokenFor(id), proj = await store.project(me.projectId)
    const inv: InviteRow = { id, token_hash: hashToken(token), team: me.projectId, name, email, role, agent_tool: null, emailed: false, expires_at: new Date(Date.now() + INVITE_TTL_MS).toISOString(), used_at: null, revoked_at: null, created_by: me.memberId, created_at: nowIso() }
    const link = linkFor(req, token)
    let emailed = false, failure: string | null = null
    if (!mailReady()) failure = 'Email is not switched on for this Aurora server yet.'
    else {
      try { await sendMail({ to: email, subject: `${me.name} invited you to ${proj?.name ?? 'a team'} on Aurora`, text: `${me.name} invited you to join "${proj?.name}" on Aurora as ${role}.\n\nOpen this link to set your name and password (it works once, for this address only, for 7 days):\n${link}\n\nIf you did not expect this, ignore this email.` }); emailed = true }
      catch (e) { failure = e instanceof MailFailure ? REASON_TEXT[e.reason] : 'the email could not be sent' }
    }
    inv.emailed = emailed
    await store.insertInvite(inv)   // kept even when the email failed: the admin can copy the link
    await ledger(store, me.projectId, me.name, `Invited ${name} to the team as ${role}${emailed ? '' : ' (the email was not sent; the link was copied by hand)'}`)
    return { status: 201, body: { invite: inviteView(inv), emailed, link, ...(emailed ? {} : { reason: mailReady() ? 'send_failed' : 'email_off', reasonText: failure }) } }
  }
  if (action === 'mail-test') {
    if (!mailReady()) throw NOT_CONFIGURED
    if (!adminM.email) throw new HttpError(409, 'no_email', 'Add your email address first, so the test has somewhere to go.')
    const since = new Date(Date.now() - 3_600_000).toISOString()
    if ((await store.mailTestCount(me.memberId, since)) >= 3) throw new HttpError(429, 'slow_down', 'You already sent 3 test emails in the last hour. Try again later.')
    await store.insertMailTest(me.projectId, me.memberId)   // counted before sending, so a failing provider cannot be hammered either
    await sendMail({ to: adminM.email, subject: 'Aurora test email', text: 'This is a test message from your Aurora server. If you can read it, email works.' })
    return { body: { sentTo: maskEmail(adminM.email) } }
  }
  if (action === 'invite-revoke') {
    const inv = (await store.invites(me.projectId)).find(i => i.id === b.id)
    if (!inv || !(await store.patchInvite(inv.id, { revoked_at: nowIso() }, { used_at: null, revoked_at: null }))) throw new HttpError(404, 'not_found', 'There is no open invite like that.')
    await ledger(store, me.projectId, me.name, `Cancelled the invite for ${inv.name}`)
    return { body: { revoked: true } }
  }
  if (action === 'member-remove') {
    const t = await store.memberById(text(b.memberId, 80))
    if (!t || t.project_id !== me.projectId) throw new HttpError(404, 'not_found', 'That person is not in this team.')
    if (t.id === me.memberId) throw new HttpError(409, 'remove_self', 'You cannot remove yourself. Hand the admin role to someone else first.')
    if (t.role === 'admin' && (await teamAdmins(store, me.projectId)).length <= 1) throw new HttpError(409, 'last_admin', 'A team always needs an admin.')
    for (const tr of await store.transfers(me.projectId)) if (tr.status === 'pending' && (tr.to_member === t.id || tr.from_member === t.id)) await store.patchTransfer(tr.id, { status: 'cancelled', decided_at: nowIso() }, { status: 'pending' })
    await store.deleteMember(t.id)  // their session and agent tokens fail the database check on the very next request
    await ledger(store, me.projectId, me.name, `Removed ${t.name} from the team`)
    return { body: { removed: true } }
  }

  if (action === 'role-start') {
    needVerified(adminM)
    const t = await store.memberById(text(b.memberId, 80)), role = b.role === 'admin' ? 'admin' : b.role === 'member' ? 'member' : null
    if (!t || t.project_id !== me.projectId || !role) throw new HttpError(400, 'bad_request', 'Pick a person and a role.')
    if (t.role === role) throw new HttpError(409, 'no_change', `${t.name} is already ${role === 'admin' ? 'an admin' : 'a member'}.`)
    if (role === 'member' && (await teamAdmins(store, me.projectId)).length <= 1) throw new HttpError(409, 'last_admin', 'A team always needs an admin.')
    const id = await emailCode(store, adminM, 'role_change', `making ${t.name} ${role === 'admin' ? 'an admin' : 'a member'} of ${(await store.project(me.projectId))?.name}`, 'Confirm a role change on Aurora', { target: t.id, role })
    return { body: { challengeId: id, sentTo: maskEmail(adminM.email!) } }
  }
  if (action === 'role-confirm') {
    needVerified(adminM)
    const row = await consumeOtp(store, b.challengeId, b.code, { purpose: 'role_change', subject: me.memberId, team: me.projectId })
    const t = await store.memberById(String(row.meta?.target ?? '')), role = row.meta?.role === 'admin' ? 'admin' : 'member'
    if (!t || t.project_id !== me.projectId) throw new HttpError(404, 'not_found', 'That person is not in this team.')
    if (role === 'member' && t.role === 'admin' && (await teamAdmins(store, me.projectId)).length <= 1) throw new HttpError(409, 'last_admin', 'A team always needs an admin.')
    await store.patchMember(t.id, { role }, {})
    await ledger(store, me.projectId, me.name, `Made ${t.name} ${role === 'admin' ? 'an admin' : 'a member'} (confirmed with an emailed code)`)
    return { body: { role, memberId: t.id } }
  }

  if (action === 'transfer-start') {
    needVerified(adminM)
    const t = await store.memberById(text(b.to, 80))
    if (!t || t.project_id !== me.projectId || t.id === me.memberId) throw new HttpError(400, 'bad_request', 'Pick another person in your team.')
    if (!t.email || !t.email_verified_at) throw new HttpError(409, 'target_email_unverified', `${t.name} has not verified their email yet. Ask them to, then try again.`)
    if ((await store.transfers(me.projectId)).some(x => x.status === 'pending' && x.from_member === me.memberId && Date.parse(x.expires_at) > Date.now())) throw new HttpError(409, 'transfer_pending', 'You already have an open request. Cancel it first.')
    const id = await emailCode(store, adminM, 'admin_transfer', `handing the admin role to ${t.name}`, 'Confirm handing over the admin role on Aurora', { to: t.id })
    return { body: { challengeId: id, sentTo: maskEmail(adminM.email!), to: t.name } }
  }
  if (action === 'transfer-confirm') {
    needVerified(adminM)
    await confirmPin(store, adminM, b.pin)
    const row = await consumeOtp(store, b.challengeId, b.code, { purpose: 'admin_transfer', subject: me.memberId, team: me.projectId })
    const t = await store.memberById(String(row.meta?.to ?? ''))
    if (!t || t.project_id !== me.projectId || !t.email_verified_at) throw new HttpError(409, 'target_email_unverified', 'That person is no longer available. Start again.')
    const tr: TransferRow = { id: crypto.randomUUID(), team: me.projectId, from_member: me.memberId, to_member: t.id, status: 'pending', expires_at: new Date(Date.now() + TRANSFER_TTL_MS).toISOString(), created_at: nowIso(), decided_at: null }
    await store.insertTransfer(tr)
    await ledger(store, me.projectId, me.name, `Offered the admin role to ${t.name} (code and PIN confirmed). It waits for ${t.name} to accept for 48 hours`)
    const team = (await store.project(me.projectId))?.name ?? 'your team'
    if (mailReady()) { try { await sendMail({ to: t.email!, subject: `${me.name} wants to make you admin of ${team}`, text: `${me.name} wants to hand you the admin role of "${team}" on Aurora.\n\nSign in and open the banner at the top to accept or decline. The request ends in 48 hours.` }) } catch { /* the banner in the app still shows it */ } }
    return { status: 201, body: { transfer: { id: tr.id, to: t.name, expiresAt: tr.expires_at } } }
  }
  if (action === 'transfer-cancel') {
    const tr = (await store.transfers(me.projectId)).find(x => x.id === b.id && x.from_member === me.memberId)
    if (!tr || !(await store.patchTransfer(tr.id, { status: 'cancelled', decided_at: nowIso() }, { status: 'pending' }))) throw new HttpError(404, 'not_found', 'There is no open request like that.')
    await ledger(store, me.projectId, me.name, 'Cancelled the offer of the admin role')
    return { body: { cancelled: true } }
  }
  return null
}
