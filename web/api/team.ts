import { HttpError, bodyOf, q1, route } from './_lib/http.js'
import { PAUSED, PIN_MIN, checkPin, fakeCheck, hashPin, pinValid, requireMember } from './_lib/auth.js'
import { adminGet, adminPost, doorOf, isAdminAction, noteSignIn, staffEmails } from './_lib/admin.js'
import { loadApp } from './_lib/app.js'
import { ACCOUNT_ACTIONS, EMAIL, NAME, accountsGet, accountsPost, emailOf, recordWrongPin, sessionFor, startVerify, PROJECT, NAME_HELP, cap1 } from './_lib/accounts.js'
import { appendLedger } from './_lib/ledger.js'
import { getStore } from './_lib/store.js'
import type { Member, OnboardingState } from './_lib/types.js'
import { parseRepoInput } from './_lib/repo.js'
import { appConfigured, appSlug, installationCoversRepo, newNonce, readState, signState } from './_lib/githubapp.js'
import { onboardingSteps } from './_lib/onboarding.js'
import { limit } from './_lib/ratelimit.js'
import { linkRepo, projIn, setInstallation } from './_lib/space.js'

/** Calls per minute per caller address. Sign-in is the tightest: it is where PIN guessing happens. */
const LIMITS: Record<string, number> = { signin: 10, create: 5, signup: 5, repo: 20, 'github-connect': 10, 'github-return': 10, onboarding: 30, waitlist: 5 }

/**
 * One function for accounts (Vercel's free plan allows 12 functions). vercel.json rewrites
 *   /api/team/create  /api/team/member  /api/team/repo  /api/auth/signin  /api/team/onboarding  /api/team/github-connect  /api/team/github-return  /api/waitlist   to this file with ?action=...
 * GET /api/team: names and roles only. Nothing here ever returns a PIN, a hash or a salt.
 */
const DEFAULT_CAP = () => { const n = parseInt(process.env.DEFAULT_CAP_CENTS ?? '1000', 10); return Number.isFinite(n) && n >= 0 ? n : 1000 }
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
/** The only shape members leave in. Everyone sees name and role; an admin also sees id, address and whether it is verified. */
const view = (m: Member, admin: boolean) => ({ name: m.name, role: m.role, ...(admin ? { id: m.id, email: m.email ?? null, emailVerified: !!m.email_verified_at } : {}) })
const BAD_SIGNIN = new HttpError(401, 'bad_signin', 'The team, name or PIN is not right.')

const session = sessionFor

async function addMember(projectId: string, name: string, pin: string, role: 'admin' | 'member', email: string): Promise<Member> {
  if (!NAME.test(name)) throw new HttpError(400, 'bad_name', NAME_HELP)
  if (!pinValid(pin)) throw new HttpError(400, 'bad_pin', `The password must be at least ${PIN_MIN} characters.`)
  const store = getStore()
  const m: Member = { id: crypto.randomUUID(), project_id: projectId, name, role, email, email_verified_at: null, ...(await hashPin(pin)), failed_attempts: 0, locked_until: null, created_at: new Date().toISOString() }
  if (!(await store.insertMember(m))) throw new HttpError(409, 'name_taken', 'That name is already used in this team.')
  await store.insertCap({ project_id: projectId, owner: name.toLowerCase(), cap_cents: DEFAULT_CAP(), spent_cents: 0 })
  return m
}

/** Where the team is in setup, worked out from what really exists (members, repo link, tasks, runs, decisions) plus which optional steps were skipped. */
async function onboardingState(projectId: string, proj: Awaited<ReturnType<ReturnType<typeof getStore>['project']>>, memberCount: number) {
  const tasks = await getStore().tasks(projectId)
  return onboardingSteps({ repoLinked: !!proj?.repo_url, skipped: proj?.onboarding?.skipped ?? [], memberCount, tasks })
}

export default route(['GET', 'POST'], async req => {
  const action = q1(req.query.action)
  const store = getStore()
  if (req.method === 'GET') {
    if (action === 'door') { limit(req, 'auth:door', 60); return doorOf() }
    if (action === 'admin-all') { limit(req, 'auth:admin', 60); return adminGet(req) }
    if (action === 'join-info') { limit(req, 'auth:join-info', 20); return (await accountsGet(action, req, null))! }
    const me = await requireMember(req)
    const extra = await accountsGet(action, req, me)
    if (extra) return extra
    const proj = await store.project(me.projectId)
    const members = await store.members(me.projectId)
    if (action === 'onboarding') return { body: await onboardingState(me.projectId, proj, members.length) }
    return { body: { project: proj?.solo ? null : proj?.name ?? null, members: members.map(m => view(m, me.role === 'admin')), me: { name: me.name, role: me.role }, repoUrl: proj?.repo_url ?? null, github: { appOn: appConfigured(), connected: !!proj?.github_installation_id } } }
  }
  if (action) limit(req, 'auth:' + action, LIMITS[action] ?? 30)
  const b = bodyOf(req)
  if (isAdminAction(action)) return adminPost(action, req, b)

  if (action === 'waitlist') {
    // The landing page's "Join a pilot" form. Public by design (no account); it only ever adds one row and never returns anyone's data.
    const email = text(b.email, 254).toLowerCase(), teamSize = text(b.teamSize, 10), answer = text(b.answer, 301)
    const fields: Record<string, string> = {}
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fields.email = 'Enter a valid email address.'
    if (!['solo', '2-4', '5-10', '11+'].includes(teamSize)) fields.teamSize = 'Pick your team size.'
    if (answer.length > 300) fields.answer = 'Keep it to 300 characters.'
    if (Object.keys(fields).length) throw new HttpError(400, 'invalid', 'Please check the form and try again.', { fields })
    // Honeypot: a filled hidden field gets a normal-looking success and nothing is stored.
    if (text(b.website, 500)) return { body: { ok: true, status: 'created' } }
    return { body: { ok: true, status: await store.addWaitlist({ email, team_size: teamSize, answer: answer || null }) } }
  }

  if (action === 'create') {
    const project = text(b.project, 40), name = text(b.name, 24), email = emailOf(b.email)
    if (!PROJECT.test(project)) throw new HttpError(400, 'bad_project', 'A team name is 2 to 40 letters, numbers, spaces, - or _.')
    if (!NAME.test(name)) throw new HttpError(400, 'bad_name', NAME_HELP)
    if (!EMAIL.test(email)) throw new HttpError(400, 'bad_email', 'Enter a valid email address.')
    if (!pinValid(b.pin)) throw new HttpError(400, 'bad_pin', `The password must be at least ${PIN_MIN} characters.`)
    const proj = await store.createProject(project)
    if (!proj) throw new HttpError(409, 'team_taken', 'That team name is taken.')
    const m = await addMember(proj.id, name, b.pin, 'admin', email)
    await appendLedger(store, { who: cap1(name), what: `Created the team "${proj.name}"`, allowed_by: cap1(name), model: 'none', kind: 'manual', project_id: proj.id })
    const verify = await startVerify(store, m)
    return { status: 201, body: { ...session(m, proj.name), verify } }
  }

  if (action === 'signup') {
    // A person, not a team: they get a space of their own. It becomes a team when they create one inside Aurora.
    const name = text(b.name, 24), email = emailOf(b.email)
    if (!NAME.test(name)) throw new HttpError(400, 'bad_name', NAME_HELP)
    if (!EMAIL.test(email)) throw new HttpError(400, 'bad_email', 'Enter a valid email address.')
    if (!pinValid(b.pin)) throw new HttpError(400, 'bad_pin', `The password must be at least ${PIN_MIN} characters.`)
    if ((await loadApp(store)).door === 'invited' && !staffEmails().includes(email)) throw new HttpError(403, 'invited_only', 'Aurora is open to invited people only right now. Ask a team for an invite, or join the waiting list on the front page.')
    if ((await store.membersByEmail(email)).some(m => m.email_verified_at)) throw new HttpError(409, 'email_taken', 'This address already has an account. Sign in instead.')
    const proj = await store.createProject(`solo ${crypto.randomUUID()}`); if (!proj) throw new HttpError(500, 'server', 'Something went wrong on the server.')
    await store.patchProject(proj.id, { solo: true })
    const m = await addMember(proj.id, name, b.pin, 'admin', email)
    await appendLedger(store, { who: cap1(name), what: 'Created their account', allowed_by: cap1(name), model: 'none', kind: 'manual', project_id: proj.id })
    await noteSignIn(req, m, true, 'signup')
    return { status: 201, body: { ...session(m, 'Just you'), verify: await startVerify(store, m) } }
  }

  if (action === 'repo') {
    const me = await requireMember(req)
    if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only an admin can link the project repo.')
    const r = parseRepoInput(b.url)
    if (!r.ok) throw new HttpError(400, 'bad_repo_url', r.message)
    const proj = await projIn(store, me.projectId, b.project)
    // Linking is a label, free for any team and any repo. Saying the same repo again changes nothing and is not an error.
    if (proj.repo === r.slug) return { body: { repoUrl: r.url, slug: r.slug, already: true, connected: !!proj.installation } }
    // A GitHub connection was checked against the old repo only: a new repo needs its own check (linkRepo forgets the old one).
    await linkRepo(store, me, proj.id, r.url)
    await appendLedger(store, { who: me.name, what: `repo linked: ${r.url.slice('https://'.length)}`, allowed_by: me.name, model: 'none', kind: 'manual', project_id: me.projectId })
    return { body: { repoUrl: r.url, slug: r.slug, already: false, connected: false } }
  }

  if (action === 'github-connect') {
    const me = await requireMember(req)
    if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only an admin can connect GitHub.')
    if (!appConfigured()) throw new HttpError(503, 'github_app_off', 'Real merges are not switched on for this Aurora server yet. Approvals are recorded in the ledger only.')
    const proj = await projIn(store, me.projectId, b.project)
    if (!proj.repo) throw new HttpError(409, 'no_repo', 'Link your GitHub repo first, then connect GitHub.')
    const nonce = `${newNonce()}~${proj.id}` // the project travels inside the signed, single-use state
    if (!(await store.beginGithubConnect(me.projectId, nonce))) throw new HttpError(404, 'not_found', 'That team no longer exists.')
    return { body: { url: `https://github.com/apps/${appSlug()}/installations/new?state=${encodeURIComponent(signState(me.projectId, nonce))}` } }
  }

  if (action === 'github-return') {
    // GitHub sent the browser back with ?installation_id=...&state=...; the page passes both here, signed in as the admin.
    const me = await requireMember(req)
    if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only an admin can connect GitHub.')
    if (!appConfigured()) throw new HttpError(503, 'github_app_off', 'Real merges are not switched on for this Aurora server yet. Approvals are recorded in the ledger only.')
    const st = readState(b.state)
    const installationId = typeof b.installationId === 'string' || typeof b.installationId === 'number' ? String(b.installationId) : ''
    if (!st || st.team !== me.projectId) throw new HttpError(400, 'bad_state', 'This connect link is not valid or has expired. Start again with "Connect GitHub".')
    if (!/^\d{1,15}$/.test(installationId)) throw new HttpError(400, 'bad_installation', 'GitHub did not send a usable installation. Start again with "Connect GitHub".')
    if (!(await store.takeGithubNonce(me.projectId, st.nonce))) throw new HttpError(400, 'bad_state', 'This connect link was already used or replaced. Start again with "Connect GitHub".')
    const proj = await projIn(store, me.projectId, st.nonce.split('~')[1])
    const slug = proj.repo
    if (!slug) throw new HttpError(409, 'no_repo', 'Link your GitHub repo first, then connect GitHub.')
    if (!(await installationCoversRepo(installationId, slug))) throw new HttpError(400, 'not_covered', `The Aurora GitHub App is not installed on ${slug}. Start again and choose that repo when GitHub asks.`)
    await setInstallation(store, me.projectId, proj, installationId)
    await appendLedger(store, { who: me.name, what: `GitHub connected for ${slug}`, allowed_by: me.name, model: 'none', kind: 'manual', project_id: me.projectId })
    return { body: { connected: true, slug } }
  }

  if (action === 'onboarding') {
    // Optional steps (repo link, teammates) can be skipped. Nothing else is recorded here: the other steps finish only when the real action happened.
    const me = await requireMember(req)
    if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only an admin can change the setup.')
    const step = text(b.skip, 20)
    if (step !== 'repo' && step !== 'people') throw new HttpError(400, 'bad_step', 'Only the repo and teammates steps can be skipped.')
    const proj = await store.project(me.projectId)
    if (!proj) throw new HttpError(404, 'not_found', 'That team no longer exists.')
    const state: OnboardingState = { skipped: [...new Set([...(proj.onboarding?.skipped ?? []), step])] }
    if (!(await store.setOnboarding(me.projectId, state))) throw new HttpError(404, 'not_found', 'That team no longer exists.')
    return { body: await onboardingState(me.projectId, { ...proj, onboarding: state }, (await store.members(me.projectId)).length) }
  }

  if (action === 'signin') {
    if (b.email !== undefined && b.project === undefined) {
      // By email: every space with this address is tried, newest first. An unknown address takes as long as a known one and gets the same answer.
      const email = emailOf(b.email), pin = typeof b.pin === 'string' ? b.pin.slice(0, 200) : '', wrong = new HttpError(401, 'bad_signin', 'The email or PIN is not right.')
      const all = EMAIL.test(email) ? (await store.membersByEmail(email)).slice(0, 5) : [], open = all.filter(m => !(m.locked_until && Date.parse(m.locked_until) > Date.now()))
      if (!all.length) { await fakeCheck(pin); throw wrong }
      if (!open.length) throw new HttpError(429, 'locked', 'Too many wrong passwords. Wait 10 minutes and try again.')
      let hit: Member | null = null
      for (const m of open) if (await checkPin(pin, m)) { hit = m; break }
      if (!hit) { for (const m of open) await recordWrongPin(store, m.project_id, m); await noteSignIn(req, open[0], false, 'password'); throw wrong }
      if (hit.blocked_at) throw new HttpError(403, 'paused', PAUSED)
      if (hit.failed_attempts || hit.locked_until) await store.patchMember(hit.id, { failed_attempts: 0, locked_until: null }, {})
      const p = await store.project(hit.project_id); if (!p) throw wrong
      await noteSignIn(req, hit, true, 'password')
      return { body: { ...session(hit, p.solo ? 'Just you' : p.name, b.stay === true), emailVerified: !!hit.email_verified_at, hasEmail: true } }
    }
    const project = text(b.project, 40), name = text(b.name, 24), pin = typeof b.pin === 'string' ? b.pin.slice(0, 200) : ''
    const proj = project && name ? await store.projectByName(project) : null
    const m = proj ? await store.member(proj.id, name) : null
    if (!proj || !m) { await fakeCheck(pin); throw BAD_SIGNIN } // same answer and same time for an unknown team or name
    if (m.locked_until && Date.parse(m.locked_until) > Date.now()) throw new HttpError(429, 'locked', `Too many wrong passwords. ${m.name} is locked until ${new Date(m.locked_until).toISOString().slice(11, 16)} UTC.`)
    if (!(await checkPin(pin, m))) {
      await recordWrongPin(store, proj.id, m); await noteSignIn(req, m, false, 'password')
      throw BAD_SIGNIN
    }
    if (m.blocked_at) throw new HttpError(403, 'paused', PAUSED)
    await noteSignIn(req, m, true, 'password')
    if (m.failed_attempts || m.locked_until) await store.patchMember(m.id, { failed_attempts: 0, locked_until: null }, {})
    return { body: { ...session(m, proj.name), emailVerified: !!m.email_verified_at, hasEmail: !!m.email } }
  }
  const me = ACCOUNT_ACTIONS.has(action ?? '') ? await requireMember(req) : null
  const more = await accountsPost(action, req, b, me)
  if (more) return more
  throw new HttpError(404, 'not_found', 'Unknown team route.')
})
