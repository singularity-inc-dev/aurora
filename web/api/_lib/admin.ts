import { HttpError, type Req } from './http.js'
import { LOCK_AFTER, checkPin, requireMember, type Principal } from './auth.js'
import { recordWrongPin } from './accounts.js'
import { loadApp, type App } from './app.js'
import { openCredits, pilotCredits } from './billing/credits.js'
import { firstModel, generate, trySarvam } from './gemini.js'
import { appStatus } from './githubapp.js'
import { appendLedger } from './ledger.js'
import { emailStatus, sendMail } from './mailer.js'
import { STATES, type RefundState } from './refund.js'
import { seal } from './seal.js'
import { KEEP_UPDATES, updateIn, welcomeIn } from './tour.js'
import { getStore, LIST, type Store } from './store.js'
import type { Member, SignIn } from './types.js'

/**
 * Aurora's own admin page: for the people who run Aurora, not for a team's admin. Who that is stands in ADMIN_EMAILS on the server
 * (addresses with a comma between them) and nowhere else, so nobody can make themselves one from inside the app.
 * The address has to be checked with an emailed code first: typing someone's address when signing up gives nothing.
 * Nothing here returns a password, a key or the text of anybody's job.
 */
export const staffEmails = () => (process.env.ADMIN_EMAILS ?? '').split(',').map(x => x.trim().toLowerCase()).filter(x => x.includes('@'))
export const isStaff = (m: Pick<Member, 'email' | 'email_verified_at' | 'blocked_at'> | null | undefined) => !!m?.email && !!m.email_verified_at && !m.blocked_at && staffEmails().includes(m.email.toLowerCase())

/** Everyone else is told the page does not exist. */
async function requireStaff(req: Req): Promise<{ me: Principal; m: Member; store: Store; who: string }> {
  const me = await requireMember(req), store = getStore(), m = await store.memberById(me.memberId)
  if (!m || me.agent || !isStaff(m)) throw new HttpError(404, 'not_found', 'This page does not exist.')
  return { me, m, store, who: m.email! }
}

// ---- Who signed in ----
/** "Chrome on Windows". Only what the browser says about itself, cut down to two words. */
export function deviceOf(req: Req): string | null {
  const h = req.headers['user-agent'], u = (Array.isArray(h) ? h[0] : h) ?? ''; if (!u) return null
  const browser = /Edg\//.test(u) ? 'Edge' : /OPR\/|Opera/.test(u) ? 'Opera' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\/|CriOS\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'Another browser'
  const on = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac OS X|Macintosh/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : 'an unknown device'
  return `${browser} on ${on}`
}
/** Signing in never fails because of this line. */
export async function noteSignIn(req: Req, m: Pick<Member, 'id' | 'project_id' | 'name'> & { email?: string | null }, ok: boolean, how: SignIn['how']) {
  try { await getStore().noteSignIn({ member_id: m.id, project_id: m.project_id, name: m.name, email: m.email ?? null, ok, how, device: deviceOf(req) }) } catch { /* before migration 018 there is no list */ }
}

// ---- The page ----
const DAY = 86_400_000
const keyView = (k: App['sarvam']) => (k ? { last4: k.last4, model: k.model, by: k.by, at: k.at } : null)
async function view(store: Store, me: string) {
  const [all, app] = await Promise.all([store.everything(), loadApp(store, true)]), now = Date.now(), ago = (iso: string | null | undefined, ms: number) => !!iso && now - Date.parse(iso) < ms
  const teams = new Map(all.projects.map(p => [p.id, p.solo ? 'On their own' : p.name])), good = all.signIns.filter(s => s.ok)
  // One person can be in several teams: the same checked address is one person.
  const people = new Map<string, typeof all.members>(); for (const m of all.members) { const k = m.email && m.email_verified_at ? m.email : m.id; people.set(k, [...(people.get(k) ?? []), m]) }
  const list = [...people].map(([id, ms]) => {
    const ids = new Set(ms.map(m => m.id)), last = good.find(s => ids.has(s.member_id)), m = ms[0]
    return { id, name: m.name, email: m.email ?? null, checked: ms.some(x => !!x.email_verified_at), joined: ms.map(x => x.created_at).sort()[0], paused: ms.some(x => !!x.blocked_at), locked: ms.some(x => !!x.locked_until && Date.parse(x.locked_until) > now), staff: ms.some(isStaff), you: m.email === me,
      teams: ms.map(x => ({ name: teams.get(x.project_id) ?? 'A team', role: x.role })), agents: all.agents.filter(a => ids.has(a.member_id)).length, last: last ? { at: last.at, device: last.device } : null }
  })
  const jobsOf = (p: string) => all.jobs.filter(j => j.project_id === p)
  return {
    now: new Date(now).toISOString(), full: LIST,
    numbers: {
      people: list.length, newPeople: list.filter(p => ago(p.joined, 7 * DAY)).length, teams: all.projects.filter(p => !p.solo).length, signedInToday: new Set(good.filter(s => ago(s.at, DAY)).map(s => s.email ?? s.member_id)).size, signedInWeek: new Set(good.filter(s => ago(s.at, 7 * DAY)).map(s => s.email ?? s.member_id)).size,
      working: all.jobs.filter(j => j.status === 'handed_over').length, finishedWeek: all.jobs.filter(j => ago(j.finished_at, 7 * DAY) && j.ready_state === 'ready').length, stuck: all.jobs.filter(j => j.status === 'handed_back' && !j.outcome && j.ready_state !== 'ready').length, agentsNow: all.agents.filter(a => ago(a.last_seen_at, 5 * 60_000)).length,
      failedToday: all.signIns.filter(s => !s.ok && ago(s.at, DAY)).length, refundsOpen: all.refunds.filter(r => r.state === 'sent' || r.state === 'looking').length,
    },
    people: list, signIns: all.signIns.slice(0, 300).map(s => ({ id: s.id, name: s.name, email: s.email, team: teams.get(s.project_id) ?? 'A team', ok: s.ok, how: s.how, device: s.device, at: s.at })),
    teams: all.projects.map(p => { const js = jobsOf(p.id); return { id: p.id, name: p.solo ? null : p.name, owner: all.members.find(m => m.project_id === p.id && m.role === 'admin')?.name ?? null, people: all.members.filter(m => m.project_id === p.id).length, jobs: js.length, done: js.filter(j => j.ready_state === 'ready' || j.outcome === 'accepted').length, credits: all.credits.find(c => c.team_id === p.id)?.credits ?? pilotCredits(), repo: !!p.repo_url, made: p.created_at } }).filter(t => t.people > 0),
    refunds: all.refunds.map(r => ({ id: r.id, name: r.name, email: r.email, rule: r.rule, state: r.state, answer: r.answer, lines: r.answers.lines ?? [], at: r.created_at })),
    waitlist: all.waitlist.map(w => ({ email: w.email, size: w.team_size, answer: w.answer, at: w.created_at })), log: all.log,
    welcome: app.welcome, welcomed: new Set(all.members.filter(m => m.seen?.welcome).map(m => m.email ?? m.id)).size, updates: [...app.updates].reverse().map(u => ({ ...u, seen: new Set(all.members.filter(m => m.seen?.updates?.includes(u.id)).map(m => m.email ?? m.id)).size, of: new Set(all.members.filter(m => Date.parse(m.created_at) < Date.parse(u.at)).map(m => m.email ?? m.id)).size })),
    door: app.door, notice: app.notice, keys: { sarvam: keyView(app.sarvam), gemini: keyView(app.gemini), fromServer: { sarvam: !!process.env.SARVAM_API_KEY?.trim(), gemini: [1, 2, 3, 4].filter(i => process.env[`GEMINI_KEY_${i}`]?.trim()).length }, first: firstModel() },
    parts: { email: emailStatus().configured, github: appStatus().configured, stripe: !!process.env.STRIPE_SECRET_KEY?.trim(), model: !!firstModel() },
  }
}
export type AdminView = Awaited<ReturnType<typeof view>>

/** A key is only changed by someone who types their password again, so an open laptop is not enough. */
async function samePerson(store: Store, m: Member, pin: unknown) {
  if (m.locked_until && Date.parse(m.locked_until) > Date.now()) throw new HttpError(429, 'locked', 'Too many wrong passwords. Wait 10 minutes and try again.')
  if (typeof pin === 'string' && pin.length <= 200 && await checkPin(pin, m)) { if (m.failed_attempts) await store.patchMember(m.id, { failed_attempts: 0 }, {}); return }
  await recordWrongPin(store, m.project_id, m); throw new HttpError(400, 'bad_pin_confirm', `That password is not right. After ${LOCK_AFTER} wrong tries your sign-in is locked for 10 minutes.`)
}
const MODEL = /^[a-z0-9][a-z0-9.\-]{1,60}$/, STEPS: RefundState[] = ['sent', 'looking', 'agreed', 'paid', 'declined']

export async function adminGet(req: Req) { const { store, who } = await requireStaff(req); return { body: { admin: await view(store, who) } } }
export async function adminPost(action: string, req: Req, b: Record<string, unknown>) {
  const { store, m, who } = await requireStaff(req), log = (what: string) => store.noteAdmin(who, what), done = async () => ({ body: { admin: await view(store, who) } })
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  if (action === 'admin-key') {
    const maker = b.maker === 'sarvam' || b.maker === 'gemini' ? b.maker : null; if (!maker) throw new HttpError(400, 'bad_maker', 'Pick whose key it is.')
    await samePerson(store, m, b.pin); const name = maker === 'sarvam' ? 'Sarvam' : 'Gemini'
    if (b.remove === true) { await store.dropAppSetting(maker); await log(`Removed the ${name} key`); return done() }
    const key = text(b.key, 300), model = maker === 'sarvam' ? text(b.model, 60) || 'sarvam-105b' : null
    if (key.length < 16 || /\s/.test(key)) throw new HttpError(400, 'bad_key', `That does not look like a ${name} key. Copy the whole key and try again.`)
    if (model && !MODEL.test(model)) throw new HttpError(400, 'bad_model', 'Write the model the way Sarvam does, for example sarvam-105b.')
    if (maker === 'sarvam') { const why = await trySarvam(key, model!); if (why) throw new HttpError(400, 'key_failed', `The key was not saved. Sarvam said: ${why}.`) }
    else try { await generate([{ role: 'user', text: 'Answer with the word ready.' }], { system: 'Answer with one word.', maxTokens: 20, own: { provider: 'gemini', key, model: null } }) } catch (e) { throw new HttpError(400, 'key_failed', `The key was not saved. ${e instanceof HttpError ? e.message : 'It did not work.'}`) }
    await store.putAppSetting({ name: maker, value: { secret: seal(key), last4: key.slice(-4), ...(model ? { model } : {}) }, updated_by: who }); await log(`Saved a new ${name} key`)
    return done()
  }
  if (action === 'admin-person') {
    const id = text(b.id, 254), all = id.includes('@') ? (await store.membersByEmail(id)).filter(x => x.email_verified_at) : [await store.memberById(id)].filter((x): x is Member => !!x); if (!all.length) throw new HttpError(404, 'not_found', 'That person is gone.')
    const pause = b.paused === true; if (pause && all.some(x => x.id === m.id || (x.email && staffEmails().includes(x.email.toLowerCase()) && x.email_verified_at))) throw new HttpError(409, 'staff', 'An Aurora admin cannot be paused here.')
    for (const x of all) await store.patchMember(x.id, { blocked_at: pause ? new Date().toISOString() : null }, {})
    await log(`${pause ? 'Paused' : 'Let in again'}: ${all[0].name}${all[0].email ? ` (${all[0].email})` : ''}`); return done()
  }
  if (action === 'admin-credits') {
    const team = text(b.team, 80), n = Number(b.add); if (!Number.isInteger(n) || n < 1 || n > 20_000) throw new HttpError(400, 'bad_credits', 'Give between 1 and 20,000 credits.')
    const p = await store.project(team); if (!p) throw new HttpError(404, 'not_found', 'That team is gone.')
    await openCredits(store, team); await store.releaseCredits(team, n)
    await appendLedger(store, { who: 'Aurora', what: `Added ${n} credits`, allowed_by: 'Aurora', model: 'none', kind: 'billing', project_id: team }); await log(`Gave ${n} credits to ${p.solo ? `the space of ${(await store.members(team))[0]?.name ?? 'somebody'}` : p.name}`); return done()
  }
  if (action === 'admin-refund') {
    // Aurora never pays money back by itself. This only tells the customer where their request stands.
    const state = STEPS.find(s => s === b.state), answer = text(b.answer, 600) || null; if (!state) throw new HttpError(400, 'bad_state', 'Pick where the request stands.')
    if (state === 'declined' && !answer) throw new HttpError(400, 'no_reason', 'Write why, so they know.')
    const r = await store.patchRefund(text(b.id, 40), { state, answer, updated_at: new Date().toISOString() }); if (!r) throw new HttpError(404, 'not_found', 'That request is gone.')
    await log(`Refund ${r.id}: ${STATES[state]}`)
    if (r.email) try { await sendMail({ to: r.email, subject: `Your refund request ${r.id}`, text: `Hi ${r.name},\n\n${STATES[state]}.${answer ? `\n\n${answer}` : ''}\n\nYou can see it any time in Aurora under Credits, Billing.\n\nAurora` }) } catch { /* they still see it in Aurora */ }
    return done()
  }
  if (action === 'admin-door') { const who2 = b.who === 'invited' ? 'invited' : 'open'; await store.putAppSetting({ name: 'door', value: { who: who2 }, updated_by: who }); await log(who2 === 'open' ? 'Opened sign-up to everyone' : 'Closed sign-up: only invited people can join'); return done() }
  if (action === 'admin-welcome') { const w = welcomeIn(b); await store.putAppSetting({ name: 'welcome', value: { ...w }, updated_by: who }); await log(w.on ? 'Changed the welcome for new people' : 'Switched the welcome off'); return done() }
  if (action === 'admin-update' || action === 'admin-update-drop') {
    const { updates } = await loadApp(store, true), keep = updates.filter(u => u.id !== b.id)
    if (action === 'admin-update-drop') { if (keep.length === updates.length) throw new HttpError(404, 'not_found', 'That update is gone.'); await store.putAppSetting({ name: 'updates', value: { items: keep }, updated_by: who }); await log(`Took back the update "${updates.find(u => u.id === b.id)!.title}"`); return done() }
    const u = updateIn(b); if (!u.title || !u.note) throw new HttpError(400, 'bad_update', 'Give the update a title and a line that says what is new.')
    if (Array.isArray(b.steps) && u.steps.length !== b.steps.length) throw new HttpError(400, 'bad_steps', 'Every step needs a page, a title and a line of text. Six steps at most.')
    await store.putAppSetting({ name: 'updates', value: { items: [...updates, { ...u, id: crypto.randomUUID().slice(0, 8), at: new Date().toISOString(), by: who }].slice(-KEEP_UPDATES) }, updated_by: who }); await log(`Sent the update "${u.title}" to everyone`); return done()
  }
  if (action === 'admin-notice') { const t = text(b.text, 200); if (t) await store.putAppSetting({ name: 'notice', value: { text: t }, updated_by: who }); else await store.dropAppSetting('notice'); await log(t ? `Showed everyone: "${t}"` : 'Took the message to everyone away'); return done() }
  throw new HttpError(404, 'not_found', 'This page does not exist.')
}
/** For the sign-up page, before anyone is signed in. */
export const doorOf = async () => { const a = await loadApp(getStore()); return { body: { door: a.door, notice: a.notice } } }
export const isAdminAction = (a: string | undefined): a is string => !!a && a.startsWith('admin-')
