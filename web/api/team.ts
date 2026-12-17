import { HttpError, bodyOf, q1, route } from './_lib/http.js'
import { LOCK_AFTER, LOCK_MS, PIN_MIN, checkPin, demoPrincipal, fakeCheck, hashPin, issueToken, pinValid, principalOf, requireOwner, viewer } from './_lib/auth.js'
import { appendLedger } from './_lib/ledger.js'
import { getStore } from './_lib/store.js'
import { DEMO, type Member } from './_lib/types.js'
import { DEMO_MEMBERS } from './_lib/seed.js'
import { DEMO_REPO, parseRepoUrl } from './_lib/repo.js'
import { limit } from './_lib/ratelimit.js'

/** Calls per minute per caller address. Sign-in is the tightest: it is where PIN guessing happens. */
const LIMITS: Record<string, number> = { signin: 10, create: 5, member: 20, repo: 20, demo: 40, waitlist: 5 }

/**
 * One function for accounts (Vercel's free plan allows 12 functions). vercel.json rewrites
 *   /api/team/create  /api/team/member  /api/team/repo  /api/auth/signin  /api/auth/demo  /api/waitlist   to this file with ?action=...
 * GET /api/team: names and roles only. Nothing here ever returns a PIN, a hash or a salt.
 */
const NAME = /^[A-Za-z][A-Za-z0-9_-]{1,23}$/
const PROJECT = /^[A-Za-z0-9][A-Za-z0-9 _-]{1,39}$/
const DEFAULT_CAP = () => { const n = parseInt(process.env.DEFAULT_CAP_CENTS ?? '1000', 10); return Number.isFinite(n) && n >= 0 ? n : 1000 }
const cap1 = (s: string) => s[0].toUpperCase() + s.slice(1)
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const view = (m: Pick<Member, 'name' | 'role'>) => ({ name: m.name, role: m.role }) // the only shape members leave in
const BAD_SIGNIN = new HttpError(401, 'bad_signin', 'The team, name or PIN is not right.')

const session = (m: { id: string; project_id: string; name: string; role: 'admin' | 'member' }, projectName: string) => {
  const p = principalOf(m)
  return { token: issueToken(p), me: { name: m.name, role: m.role, owner: p.owner, projectId: p.projectId, project: projectName, demo: p.demo } }
}

async function addMember(projectId: string, name: string, pin: string, role: 'admin' | 'member'): Promise<Member> {
  if (!NAME.test(name)) throw new HttpError(400, 'bad_name', 'A name is 2 to 24 letters, numbers, - or _, with no spaces, starting with a letter.')
  if (!pinValid(pin)) throw new HttpError(400, 'bad_pin', `The PIN must be at least ${PIN_MIN} characters.`)
  const store = getStore()
  const m: Member = { id: crypto.randomUUID(), project_id: projectId, name, role, ...(await hashPin(pin)), failed_attempts: 0, locked_until: null, created_at: new Date().toISOString() }
  if (!(await store.insertMember(m))) throw new HttpError(409, 'name_taken', 'That name is already used in this team.')
  await store.insertCap({ project_id: projectId, owner: name.toLowerCase(), cap_cents: DEFAULT_CAP(), spent_cents: 0 })
  return m
}

export default route(['GET', 'POST'], async req => {
  const action = q1(req.query.action)
  const store = getStore()
  if (req.method === 'GET') {
    const me = viewer(req)
    // repoUrl is display-only. The demo's is a fixed example (repoDemo: true), never stored and never settable.
    if (!me || me.demo) return { body: { project: 'Demo', demo: true, members: DEMO_MEMBERS.map(view), me: me && { name: me.name, role: me.role }, repoUrl: DEMO_REPO.url, repoDemo: true, repoProject: DEMO_REPO.project } }
    const proj = await store.project(me.projectId)
    return { body: { demo: false, members: (await store.members(me.projectId)).map(view), me: { name: me.name, role: me.role }, repoUrl: proj?.repo_url ?? null, repoDemo: false } }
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

  if (action === 'demo') {
    const name = text(b.name, 24).toLowerCase()
    if (!DEMO_MEMBERS.some(m => m.name === name)) throw new HttpError(400, 'bad_name', 'Pick Asha, Tom or Rui.')
    const p = demoPrincipal(name)
    return { body: { token: issueToken(p), me: { name: p.name, role: p.role, owner: p.owner, projectId: DEMO, project: 'Demo', demo: true } } }
  }

  if (action === 'create') {
    const project = text(b.project, 40), name = text(b.name, 24)
    if (!PROJECT.test(project) || project.toLowerCase() === DEMO) throw new HttpError(400, 'bad_project', 'A team name is 2 to 40 letters, numbers, spaces, - or _. "demo" is reserved.')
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
    if (me.demo) throw new HttpError(403, 'demo', 'The demo team is fixed. Create your own team to add people.')
    if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only an admin can add people.')
    const role = b.role === 'admin' ? 'admin' : 'member'
    const m = await addMember(me.projectId, text(b.name, 24), b.pin as string, role)
    await appendLedger(store, { who: me.name, what: `Added ${m.name} to the team as ${role}`, allowed_by: me.name, model: 'none', kind: 'manual', project_id: me.projectId })
    return { status: 201, body: { member: view(m) } }
  }

  if (action === 'repo') {
    const me = requireOwner(req)
    if (me.demo) throw new HttpError(403, 'demo', 'The demo team\'s example repo is fixed. Create your own team to link a repo.')
    if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only an admin can link the project repo.')
    const url = parseRepoUrl(b.url)
    if (!url) throw new HttpError(400, 'bad_repo_url', 'Use exactly https://github.com/<owner>/<repo> (letters, numbers, - _ .), with nothing before or after it.')
    if (!(await store.setRepoUrl(me.projectId, url))) throw new HttpError(404, 'not_found', 'That team no longer exists.')
    await appendLedger(store, { who: me.name, what: `repo linked: ${url.slice('https://'.length)}`, allowed_by: me.name, model: 'none', kind: 'manual', project_id: me.projectId })
    return { body: { repoUrl: url } }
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
