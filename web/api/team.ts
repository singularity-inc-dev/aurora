import { HttpError, bodyOf, q1, route } from './_lib/http.js'
import { LOCK_AFTER, LOCK_MS, PIN_MIN, checkPin, fakeCheck, hashPin, issueToken, pinValid, principalOf, requireOwner } from './_lib/auth.js'
import { appendLedger } from './_lib/ledger.js'
import { getStore } from './_lib/store.js'
import type { AgentTool, Member, OnboardingState } from './_lib/types.js'
import { parseRepoInput } from './_lib/repo.js'
import { repoSlug } from './_lib/github.js'
import { appConfigured, appSlug, installationCoversRepo, newNonce, readState, signState } from './_lib/githubapp.js'
import { onboardingSteps } from './_lib/onboarding.js'
import { limit } from './_lib/ratelimit.js'

/** Calls per minute per caller address. Sign-in is the tightest: it is where PIN guessing happens. */
const LIMITS: Record<string, number> = { signin: 10, create: 5, member: 20, repo: 20, 'github-connect': 10, 'github-return': 10, onboarding: 30, waitlist: 5 }

/**
 * One function for accounts (Vercel's free plan allows 12 functions). vercel.json rewrites
 *   /api/team/create  /api/team/member  /api/team/repo  /api/auth/signin  /api/team/onboarding  /api/team/github-connect  /api/team/github-return  /api/waitlist   to this file with ?action=...
 * GET /api/team: names and roles only. Nothing here ever returns a PIN, a hash or a salt.
 */
const NAME = /^[A-Za-z][A-Za-z0-9_-]{1,23}$/
const PROJECT = /^[A-Za-z0-9][A-Za-z0-9 _-]{1,39}$/
const DEFAULT_CAP = () => { const n = parseInt(process.env.DEFAULT_CAP_CENTS ?? '1000', 10); return Number.isFinite(n) && n >= 0 ? n : 1000 }
const cap1 = (s: string) => s[0].toUpperCase() + s.slice(1)
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const view = (m: Pick<Member, 'name' | 'role' | 'agent_tool'>) => ({ name: m.name, role: m.role, agentTool: m.agent_tool ?? null }) // the only shape members leave in
const BAD_SIGNIN = new HttpError(401, 'bad_signin', 'The team, name or PIN is not right.')

const session = (m: { id: string; project_id: string; name: string; role: 'admin' | 'member' }, projectName: string) => {
  const p = principalOf(m)
  return { token: issueToken(p), me: { name: m.name, role: m.role, owner: p.owner, projectId: p.projectId, project: projectName } }
}

const TOOLS: AgentTool[] = ['hardy', 'own']
async function addMember(projectId: string, name: string, pin: string, role: 'admin' | 'member', agentTool: AgentTool | null = null): Promise<Member> {
  if (!NAME.test(name)) throw new HttpError(400, 'bad_name', 'A name is 2 to 24 letters, numbers, - or _, with no spaces, starting with a letter.')
  if (!pinValid(pin)) throw new HttpError(400, 'bad_pin', `The PIN must be at least ${PIN_MIN} characters.`)
  const store = getStore()
  const m: Member = { id: crypto.randomUUID(), project_id: projectId, name, role, ...(agentTool ? { agent_tool: agentTool } : {}), ...(await hashPin(pin)), failed_attempts: 0, locked_until: null, created_at: new Date().toISOString() }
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
    const me = requireOwner(req)
    const proj = await store.project(me.projectId)
    const members = await store.members(me.projectId)
    if (action === 'onboarding') return { body: await onboardingState(me.projectId, proj, members.length) }
    return { body: { project: proj?.name ?? null, members: members.map(view), me: { name: me.name, role: me.role }, repoUrl: proj?.repo_url ?? null, github: { appOn: appConfigured(), connected: !!proj?.github_installation_id } } }
  }
  if (action && LIMITS[action]) limit(req, 'auth:' + action, LIMITS[action])
  const b = bodyOf(req)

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
    const project = text(b.project, 40), name = text(b.name, 24)
    if (!PROJECT.test(project)) throw new HttpError(400, 'bad_project', 'A team name is 2 to 40 letters, numbers, spaces, - or _.')
    if (!NAME.test(name)) throw new HttpError(400, 'bad_name', 'A name is 2 to 24 letters, numbers, - or _, with no spaces, starting with a letter.')
    if (!pinValid(b.pin)) throw new HttpError(400, 'bad_pin', `The PIN must be at least ${PIN_MIN} characters.`)
    const proj = await store.createProject(project)
    if (!proj) throw new HttpError(409, 'team_taken', 'That team name is taken.')
    const m = await addMember(proj.id, name, b.pin, 'admin')
    await appendLedger(store, { who: cap1(name), what: `Created the team "${proj.name}"`, allowed_by: cap1(name), model: 'none', kind: 'manual', project_id: proj.id })
    return { status: 201, body: session(m, proj.name) }
  }

  if (action === 'member') {
    const me = requireOwner(req)
    if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only an admin can add people.')
    const role = b.role === 'admin' ? 'admin' : 'member'
    const tool = TOOLS.find(t => t === b.agentTool) ?? null
    const m = await addMember(me.projectId, text(b.name, 24), b.pin as string, role, tool)
    await appendLedger(store, { who: me.name, what: `Added ${m.name} to the team as ${role}${tool ? ` (agent: ${tool === 'own' ? 'their own' : "Hardy's built-in"})` : ''}`, allowed_by: me.name, model: 'none', kind: 'manual', project_id: me.projectId })
    return { status: 201, body: { member: view(m) } }
  }

  if (action === 'repo') {
    const me = requireOwner(req)
    if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only an admin can link the project repo.')
    const r = parseRepoInput(b.url)
    if (!r.ok) throw new HttpError(400, 'bad_repo_url', r.message)
    const proj = await store.project(me.projectId)
    if (!proj) throw new HttpError(404, 'not_found', 'That team no longer exists.')
    // Linking is a label, free for any team and any repo. Saying the same repo again changes nothing and is not an error.
    if (proj.repo_url === r.url) return { body: { repoUrl: r.url, slug: r.slug, already: true, connected: !!proj.github_installation_id } }
    if (!(await store.setRepoUrl(me.projectId, r.url))) throw new HttpError(404, 'not_found', 'That team no longer exists.')
    // A GitHub connection was checked against the old repo only: a new repo needs its own check.
    if (proj.github_installation_id) await store.setGithubInstallation(me.projectId, null)
    await appendLedger(store, { who: me.name, what: `repo linked: ${r.url.slice('https://'.length)}`, allowed_by: me.name, model: 'none', kind: 'manual', project_id: me.projectId })
    return { body: { repoUrl: r.url, slug: r.slug, already: false, connected: false } }
  }

  if (action === 'github-connect') {
    const me = requireOwner(req)
    if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only an admin can connect GitHub.')
    if (!appConfigured()) throw new HttpError(503, 'github_app_off', 'Real merges are not switched on yet. Approvals are recorded in the ledger only.')
    const proj = await store.project(me.projectId)
    if (!repoSlug(proj?.repo_url)) throw new HttpError(409, 'no_repo', 'Link your GitHub repo first, then connect GitHub.')
    const nonce = newNonce()
    if (!(await store.beginGithubConnect(me.projectId, nonce))) throw new HttpError(404, 'not_found', 'That team no longer exists.')
    return { body: { url: `https://github.com/apps/${appSlug()}/installations/new?state=${encodeURIComponent(signState(me.projectId, nonce))}` } }
  }

  if (action === 'github-return') {
    // GitHub sent the browser back with ?installation_id=...&state=...; the page passes both here, signed in as the admin.
    const me = requireOwner(req)
    if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only an admin can connect GitHub.')
    if (!appConfigured()) throw new HttpError(503, 'github_app_off', 'Real merges are not switched on yet. Approvals are recorded in the ledger only.')
    const st = readState(b.state)
    const installationId = typeof b.installationId === 'string' || typeof b.installationId === 'number' ? String(b.installationId) : ''
    if (!st || st.team !== me.projectId) throw new HttpError(400, 'bad_state', 'This connect link is not valid or has expired. Start again with "Connect GitHub".')
    if (!/^\d{1,15}$/.test(installationId)) throw new HttpError(400, 'bad_installation', 'GitHub did not send a usable installation. Start again with "Connect GitHub".')
    if (!(await store.takeGithubNonce(me.projectId, st.nonce))) throw new HttpError(400, 'bad_state', 'This connect link was already used or replaced. Start again with "Connect GitHub".')
    const proj = await store.project(me.projectId)
    const slug = repoSlug(proj?.repo_url)
    if (!slug) throw new HttpError(409, 'no_repo', 'Link your GitHub repo first, then connect GitHub.')
    if (!(await installationCoversRepo(installationId, slug))) throw new HttpError(400, 'not_covered', `The Aurora GitHub App is not installed on ${slug}. Start again and choose that repo when GitHub asks.`)
    if (!(await store.setGithubInstallation(me.projectId, installationId))) throw new HttpError(404, 'not_found', 'That team no longer exists.')
    await appendLedger(store, { who: me.name, what: `GitHub connected for ${slug}`, allowed_by: me.name, model: 'none', kind: 'manual', project_id: me.projectId })
    return { body: { connected: true, slug } }
  }

  if (action === 'onboarding') {
    // Optional steps (repo link, teammates) can be skipped. Nothing else is recorded here: the other steps finish only when the real action happened.
    const me = requireOwner(req)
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
    const project = text(b.project, 40), name = text(b.name, 24), pin = typeof b.pin === 'string' ? b.pin.slice(0, 200) : ''
    const proj = project && name ? await store.projectByName(project) : null
    const m = proj ? await store.member(proj.id, name) : null
    if (!proj || !m) { await fakeCheck(pin); throw BAD_SIGNIN } // same answer and same time for an unknown team or name
    if (m.locked_until && Date.parse(m.locked_until) > Date.now()) throw new HttpError(429, 'locked', `Too many wrong PINs. ${m.name} is locked until ${new Date(m.locked_until).toISOString().slice(11, 16)} UTC.`)
    if (!(await checkPin(pin, m))) {
      // Compare-and-swap on the counter, so parallel guesses cannot sneak past five.
      for (let i = 0; i < 6; i++) {
        const cur = (await store.member(proj.id, name))!
        const n = cur.failed_attempts + 1, lock = n >= LOCK_AFTER
        const done = await store.patchMember(cur.id, lock ? { failed_attempts: 0, locked_until: new Date(Date.now() + LOCK_MS).toISOString() } : { failed_attempts: n }, { failed_attempts: cur.failed_attempts })
        if (done) { if (lock) await appendLedger(store, { who: 'Hardy', what: `Locked ${m.name}'s sign-in for 10 minutes after ${LOCK_AFTER} wrong PINs`, allowed_by: 'Team rule', model: 'none', kind: 'blocked', project_id: proj.id }); break }
      }
      throw BAD_SIGNIN
    }
    if (m.failed_attempts || m.locked_until) await store.patchMember(m.id, { failed_attempts: 0, locked_until: null }, {})
    return { body: session(m, proj.name) }
  }
  throw new HttpError(404, 'not_found', 'Unknown team route.')
})
