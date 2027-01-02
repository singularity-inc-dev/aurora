import { fresh, mapFor, said, sample } from './sample'
import { partsOf } from '../api/_lib/parts'
import { planOf } from '../src/next/plan'
import type { Data, Job } from '../src/next/types'
import { choose } from '../api/_lib/models'
import { linesOf, missing, paymentsOf, ruleOf } from '../api/_lib/refund'
import type { RefundView } from '../api/_lib/billing/refunds'

/** A pretend server that lives in this page, so the real screens can be clicked through without one. Nothing leaves the browser. */
let d: Data = structuredClone(sample), signing: { name: string; email: string } | null = null
const no = (message: string) => ({ ok: false, code: 'preview', message }), job = (id: string) => d.jobs.find(j => j.id === id)!
const log = (who: string, what: string, kind: Data['ledger'][number]['kind'] = 'manual') => { d.ledger.unshift({ seq: (d.ledger[0]?.seq ?? 0) + 1, at: new Date().toISOString(), who, what, allowed: who, model: 'none', kind, proof: Math.random().toString(16).slice(2, 8) }) }
const me = () => d.people.find(p => p.id === d.me)!, signed = () => ({ ok: true, token: 'preview', me: { name: me().name, role: 'admin', owner: d.me, projectId: 'p' + d.me, project: d.team ?? 'Just you' } })
const uid = () => Math.random().toString(36).slice(2, 8)

/** Lines the pretend agents write, a few more every time the screen looks. */
const CODE: Record<string, { files: string[]; code: string }> = {
  limit: { files: ['src/auth/SignInForm.tsx', 'src/auth/session.ts'], code: `export function WaitNote({ until }: { until: number }) {\n  const left = useCountdown(until)\n  if (left <= 0) return null\n\n  return (\n    <p role="status" className="wait">\n      Too many tries. Try again in {left} seconds.\n    </p>\n  )\n}\n\nexport function SignInForm() {\n  const [state, submit] = useSignIn()\n  const locked = state.waitUntil > Date.now()\n\n  return (\n    <form onSubmit={submit}>\n      <Email disabled={locked} />\n      <Password disabled={locked} />\n      <WaitNote until={state.waitUntil} />\n      <Button disabled={locked}>Sign in</Button>\n    </form>\n  )\n}` },
  mail: { files: ['src/email/receipt.ts', 'src/email/welcome.ts', 'src/email/layout.ts'], code: `import { colours } from './theme'\nimport { layout, row, total } from './layout'\n\nexport function receipt(order: Order) {\n  const c = colours.both\n\n  return layout({\n    title: \`Your receipt \${order.number}\`,\n    background: c.page,\n    body: [\n      row('Date', format(order.paidAt), c.text),\n      ...order.lines.map(l =>\n        row(l.name, money(l.price), c.text),\n      ),\n      total(money(order.total), c.strong),\n    ],\n    footer: c.muted,\n  })\n}` },
  cart: { files: ['app/cart/join.ts'], code: `export async function joinCarts(guest: Cart, member: Cart) {\n  const lines = new Map(member.lines.map(l => [l.sku, l]))\n\n  for (const line of guest.lines) {\n    const old = lines.get(line.sku)\n    lines.set(line.sku, old\n      ? { ...old, count: Math.max(old.count, line.count) }\n      : line)\n  }\n\n  return save({ ...member, lines: [...lines.values()] })\n}` },
  icons: { files: ['src/ui/icons/sprite.ts', 'src/ui/icons/Icon.tsx'], code: '' },
}
const born = Date.now()
const liveNow = (): Data['live'] => d.jobs.filter(j => j.state === 'working').map(j => {
  const c = CODE[j.id] ?? { files: [(j.writes[0] ?? 'src') + '/index.ts'], code: CODE.mail.code }, s = j.steps.find(x => x.state === 'working') ?? j.steps[0], a = d.agents.find(x => x.id === s.agent), all = c.code.split('\n'), n = Math.floor((Date.now() - born) / 2500), round = Math.floor((n * 3) / (all.length + 9)), upto = Math.min(all.length, 4 + ((n * 3) % (all.length + 9)))
  const file = c.files[round % c.files.length]
  return { job: j.id, step: s.id, agent: s.agent ?? '', doing: upto === all.length && n % 3 === 0 ? 'testing' : 'building', files: c.files.map((p, i) => ({ path: p, added: 6 + i * 9 + (p === file ? upto : 4), removed: i * 3 })), code: a?.live && c.code ? { path: file, from: 1 + Math.max(0, upto - 14), lines: all.slice(Math.max(0, upto - 14), upto) } : null, at: new Date().toISOString() }
})
const others = (page: string): Data['here'] => (d.team ? ['abi', 'noor'].map((who, i) => { const t = Math.floor((Date.now() - born) / 5000) + i * 3; return { who, project: 'first', page, x: 0.12 + ((t * 37 + i * 41) % 70) / 100, y: 0.2 + ((t * 53 + i * 17) % 60) / 100 } }) : [])

/** Puts lines into a chat, or starts one with these words as its name. */
const speak = (id: string | undefined, project: string, name: string, lines: Array<{ who: 'me' | 'hardy'; text: string; job: string | null }>) => {
  const at = new Date().toISOString(), rows = lines.map(l => ({ id: uid(), at, ...l })); if (!id) { id = 'k' + uid(); d.talks.unshift({ id, project, title: name.slice(0, 60), pinned: false, jobs: [], at }) }
  said[id] = [...(said[id] ?? []), ...rows]; const t = d.talks.find(x => x.id === id)!; t.at = at; t.jobs = [...new Set([...t.jobs, ...lines.flatMap(l => (l.job ? [l.job] : []))])]; d.talks = [t, ...d.talks.filter(x => x !== t)]; return { talk: id, lines: rows }
}
/** The pretend job starts at once and its agent takes the first open step. */
const begin = (j: Job) => { const s = j.steps.find(x => x.state !== 'done'); if (s) { s.state = 'working'; s.tries++ } Object.assign(j, { state: 'working', stopped: false, why: null, claimedAt: Date.now(), startedAt: new Date().toISOString(), endsAt: new Date(Date.now() + j.hours * 36e5).toISOString() }) }
function jobs(action: string, b: any): object | null {
  if (action === 'seen') { if (b.welcome) d.tour.first = false; if (b.update) d.tour.updates = d.tour.updates.filter(u => u.id !== b.update); if (typeof b.suggest === 'boolean') { d.suggest = b.suggest; if (!b.suggest) d.jobs.forEach(j => { j.next = [] }) } return {} }
  if (action === 'next') { job(b.id).next = []; return {} }
  if (action === 'read') {
    const lines = String(b.ask).split(/(?<=[.!?])\s+|\n+/).filter((x: string) => x.length > 2), id = b.id ?? 'n' + uid(), tool = d.models.find(m => m.id === b.model)?.tool, mine = d.agents.find(a => a.owner === d.me && a.project === (b.project ?? 'first') && (!tool || (a.tool === 'Codex') === (tool === 'codex')))
    const j: Job = { ...structuredClone(sample.jobs[1]), project: b.project ?? 'first', lane: `${b.project ?? 'first'}|${b.base ?? ''}`, base: b.base ?? null, model: b.model ?? 'auto', effort: b.effort ?? 'auto', id, owner: d.me, by: 'model', title: lines[0].split(' ').slice(0, 9).join(' ').replace(/[.!?]$/, ''), ask: b.ask, outcome: b.ask, asked: lines, guesses: [], left: [], word: 'This is a preview, so I only repeat your words.', risk: 'In the real app Hardy reads them with a model and works out what you mean.', question: null, cap: 500, hours: 16, writes: ['src/app'], reads: [], claimedAt: Date.now(), checks: [...lines.slice(0, 4).map((t: string, i: number) => ({ id: 'c' + i, text: t, how: 'A test the agent writes for it, or you look', kind: 'proof' as const, state: 'waiting' as const, proof: null })), sample.jobs[1].checks[2]], steps: [{ ...choose({ minutes: 60, tries: 0 }, mine?.tool === 'Codex' ? 'codex' : 'claude', b.model, b.effort), id: 's1', title: 'Build it and test it', agent: mine?.id ?? null, minutes: 60, state: 'waiting', tries: 0, files: [], summary: null, reason: null, doneAt: null }], spend: [{ who: d.me, label: `${me().name}'s agent`, credits: 300 }, { who: 'hardy', label: 'Hardy', credits: 8 }] }
    d.jobs = [...d.jobs.filter(x => x.id !== id), j]; if (b.id) return { id, talk: null }; const k = speak(b.talk, j.project, j.title, [{ who: 'me', text: b.ask, job: id }]); return { id, talk: k.talk, line: k.lines[0] }
  }
  if (action === 'edit') { const j = job(b.id); if (b.outcome) j.outcome = b.outcome; if (b.dropGuess) j.guesses = j.guesses.filter(g => g.id !== b.dropGuess); if (b.dropCheck) j.checks = j.checks.filter(c => c.id !== b.dropCheck); if (b.addCheck) j.checks.splice(-1, 0, { id: uid(), text: b.addCheck, how: 'A test the agent writes for it, or you look', kind: 'proof', state: 'waiting', proof: null }); if (Number.isInteger(b.pick) && j.question) j.question.pick = b.pick; if (b.writes) j.writes = b.writes; if (b.base !== undefined) j.base = b.base; if (b.model) { j.model = b.model; const m = d.models.find(x => x.id === b.model), a = d.agents.find(x => x.owner === d.me && x.project === j.project && (!m || (x.tool === 'Codex') === (m.tool === 'codex'))); j.steps = j.steps.map(s => ({ ...s, agent: m ? a?.id ?? null : s.agent ?? a?.id ?? null })) } if (b.effort) j.effort = b.effort; if (b.model || b.effort || b.stepAgent) j.steps = j.steps.map(s => ({ ...s, ...choose(s, d.agents.find(x => x.id === s.agent)?.tool === 'Codex' ? 'codex' : 'claude', j.model, j.effort) })); if (b.capCredits) j.cap = b.capCredits; if (b.hours) j.hours = b.hours; if (b.stepAgent) j.steps = j.steps.map(s => (s.id === b.stepAgent.step ? { ...s, agent: b.stepAgent.agent } : s)); return {} }
  if (action === 'go') { for (const id of b.ids) { const j = job(id); d.credits.left -= j.spend.find(s => s.who === 'hardy')!.credits; log(me().name, `Handed over "${j.title}". The outcome and ${j.checks.length} checks are locked`, 'handovers'); const p = planOf(d.jobs, d.areas), wait = p.ok ? p.clashes.filter(c => c.second === id).map(c => c.first) : []; if (wait.length) Object.assign(j, { state: 'queued', after: wait, claimedAt: Date.now() }); else begin(j) } return {} }
  if (action === 'limits') { const j = job(b.id); j.cap = b.capCredits; j.hours = b.hours; if (j.startedAt) j.endsAt = new Date(Date.parse(j.startedAt) + b.hours * 36e5).toISOString(); return {} }
  if (action === 'stop') { const j = job(b.id); if (j.state === 'queued') j.state = 'draft'; else { j.state = 'stuck'; j.stopped = true; j.why = `${me().name} stopped it.`; j.steps = j.steps.map(s => (s.state === 'working' ? { ...s, state: 'waiting' } : s)) } return {} }
  if (action === 'retry') { begin(job(b.id)); return {} }
  if (action === 'drop') { d.jobs = d.jobs.filter(j => j.id !== b.id); return {} }
  if (action === 'say') { d.messages.push({ id: uid(), job: b.id, from: d.me, text: b.text, at: new Date().toISOString() }, { id: uid(), job: b.id, from: 'hardy', text: 'This is a preview, so no model answers here. In Aurora the agent reads your note before its next step.', at: new Date().toISOString() }); return {} }
  if (action === 'swap') { const f = job(b.first), own = f.owner === d.me; if (own) f.yields.push(b.id); else f.swap = { by: b.id, from: me().name }; return { asked: !own } }
  if (action === 'swap-answer') { const j = job(b.id); if (b.yes && j.swap) j.yields.push(j.swap.by); j.swap = null; return {} }
  if (action === 'settings') { if (b.hardyKey) d.hardyKey = b.hardyKey.remove ? null : { provider: b.hardyKey.provider, last4: String(b.hardyKey.key).slice(-4), model: b.hardyKey.model ?? null, by: me().name, at: new Date().toISOString(), works: true }; if (b.addRule) d.rules.push({ id: uid(), text: b.addRule, from: me().name, at: new Date().toISOString() }); if (b.dropRule) d.rules = d.rules.filter(r => r.id !== b.dropRule); if (b.every) d.every = b.every; if (b.limits) d.limits = b.limits; if (b.areas) d.areas = b.areas; if (b.channel) d.channels = d.channels.map(c => { if (c.id !== b.channel.id) return c; const x = { ...c, ...b.channel }; if (b.channel.link || b.channel.token) Object.assign(x, { connected: true, on: true, to: 'Connected' }); if (b.channel.disconnect) Object.assign(x, { connected: false, on: false, to: 'Not connected yet' }); return x }); return {} }
  if (action === 'agent') { if (b.remove) d.agents = d.agents.filter(a => a.id !== b.id); else d.agents = d.agents.map(a => (a.id === b.id ? { ...a, ...(b.live === undefined ? { shared: b.shared } : { live: b.live }) } : a)); if (b.live) CODE.icons.code ||= CODE.mail.code; return {} }
  if (action === 'project') { const slug = b.url ? String(b.url).replace(/^https:\/\/github\.com\//, '') : undefined; if (b.id) { d.projects = d.projects.map(p => (p.id === b.id ? { ...p, ...(b.name ? { name: b.name } : {}), ...(b.colour ? { colour: b.colour } : {}), ...(b.about === undefined ? {} : { about: b.about }), ...(slug ? { repo: slug, connected: false } : {}), ...(b.base !== undefined ? { base: b.base, main: b.base ?? p.main } : {}) } : p)); return { id: b.id } } const id = 'p' + uid(); d.projects = [...d.projects, { id, name: b.name, about: b.about ?? null, repo: slug ?? null, connected: false, base: null, main: null, colour: b.colour ?? 2, branches: [] }]; log(me().name, `Added the project "${b.name}"`); return { id } }
  if (action === 'project-drop') { d.projects = d.projects.filter(p => p.id !== b.id); return {} }
  if (action === 'note') { const id = b.id ?? 'n' + uid(), old = d.notes.find(n => n.id === id); d.notes = [{ id, project: old?.project ?? b.project ?? 'first', title: b.title, body: b.body, by: me().name, at: new Date().toISOString(), rev: (old?.rev ?? 0) + 1 }, ...d.notes.filter(n => n.id !== id)]; return { id } }
  if (action === 'talk-save') { d.talks = d.talks.map(t => (t.id === b.id ? { ...t, ...(b.title ? { title: b.title } : {}), ...(b.pinned === undefined ? {} : { pinned: b.pinned }) } : t)); return {} }
  if (action === 'talk-drop') { d.talks = d.talks.filter(t => t.id !== b.id); return {} }
  if (action === 'note-drop') { d.notes = d.notes.filter(n => n.id !== b.id); return {} }
  if (action === 'chat') { const at = new Date().toISOString(), project = b.project ?? 'first'; d.chat = [...d.chat, { id: uid(), project, from: d.me, text: b.text, at }, ...(/hardy/i.test(b.text) ? [{ id: uid(), project, from: 'hardy', text: `Right now ${d.jobs.filter(j => j.state === 'working' && j.project === project).length} agents are working here and ${d.jobs.filter(j => j.state === 'ready' && j.project === project).length} finished job waits for a decision.`, at }] : [])]; return {} }
  if (action === 'pass') { job(b.id).pass = b.to ? { to: b.to, from: d.me, at: new Date().toISOString() } : null; return {} }
  if (action === 'pass-answer') { const j = job(b.id); if (b.yes) j.owner = d.me; j.pass = null; return {} }
  if (action === 'repeat') { if (b.repeat) d.repeats = b.remove ? d.repeats.filter(r => r.id !== b.repeat) : d.repeats.map(r => (r.id === b.repeat ? { ...r, on: b.on } : r)); else { const j = job(b.id), id = 'r' + uid(); j.repeat = id; d.repeats = [...d.repeats, { id, project: j.project, owner: d.me, title: j.title, days: b.days, time: b.time, tz: b.tz, next: new Date(Date.now() + 8 * 36e5).toISOString(), on: true, last: null, skipped: null }] } return {} }
  return null
}
let asked: RefundView[] = []
let buying: { kind: 'seats' | 'credits'; seats?: number } | null = null
const bill = (what: string) => log('Stripe', what, 'billing')
/** What the stand-in for Stripe's page answers. */
export const wants = () => buying
export function settle(how: 'paid' | 'left' | 'failed') {
  const b = buying; buying = null
  if (how === 'left') { location.hash = 'cancelled'; return }
  if (how === 'failed') { d.credits.seats ||= 3; d.credits.seatStatus = 'past_due'; bill('Subscription updated: 3 seats, past_due'); location.hash = 'billing'; return }
  location.hash = 'paid'; setTimeout(() => { if (b?.kind === 'seats') { d.credits.seats = b.seats ?? 1; d.credits.seatStatus = 'active'; bill(`Seats activated: ${b.seats}`) } else { d.credits.left += 500; bill('Credit pack paid: 500 credits added') } }, 2500)
}
function answer(path: string, b: any): object {
  const u = new URL(path, 'http://x'), action = u.searchParams.get('action') ?? '', p = u.pathname.replace(/^.*\/api/, '')
  if (p === '/auth/signin') { d = structuredClone(sample); return signed() }
  if (p === '/team') {
    if (action === 'signup') { signing = b; d = fresh(b.name, b.email); return { ...signed(), verify: { sent: true, challengeId: 'x' } } }
    if (action === 'email-verify') return { ok: true, verified: true }
    if (action === 'team-new' || action === 'switch') { const from = d.team ?? 'Just you', to = action === 'switch' ? d.spaces.find(s => s.id === b.space)!.name : b.name; if (to === 'Harbour') { d = structuredClone(sample); return signed() } d = fresh(me().name, me().email ?? ''); d.team = to === 'Just you' ? null : to; d.spaces = [{ id: 's9', name: from }]; if (d.team) d.jobs = []; return signed() }
    if (action === 'team-make') { d.team = b.name; log(me().name, `Created the team "${b.name}"`); return signed() }
    if (action === 'invite-create') { d.invites.push({ id: uid(), name: b.name, email: b.email, role: 'member', emailed: true, expiresAt: new Date(Date.now() + 6048e5).toISOString(), link: 'https://aurora.example/#/join/preview' }); return { ok: true } }
    if (action === 'invite-revoke') { d.invites = d.invites.filter(i => i.id !== b.id); return { ok: true } }
    if (action === 'repo') { const slug = String(b.url).replace(/^https:\/\/github\.com\//, ''); d.projects = d.projects.map(p => (p.id === (b.project ?? 'first') ? { ...p, repo: slug, connected: false } : p)); return { ok: true } }
    if (action === 'github-connect') { d.projects = d.projects.map(p => (p.id === (b.project ?? 'first') ? { ...p, connected: true } : p)); return { ok: true } }
    if (action === 'member-remove') { d.people = d.people.filter(x => x.member !== b.memberId); return { ok: true } }
    if (action === 'pin-forgot') return { ok: true, challengeId: 'x' }
    if (action === 'pin-reset') return { ok: true }
    if (action === 'join-info') return { ok: true, team: 'Harbour', name: 'Mira', email: 'mira@harbour.example', people: 3 }
  }
  if (p === '/approve') { const j = job(b.taskId); j.state = 'approved'; log(me().name, `Approved and merged "${j.title}"`, 'approval'); return { ok: true, message: 'Approved. In this preview nothing is really merged.' } }
  if (p === '/reject') { const j = job(b.taskId); j.state = 'declined'; j.reason = b.reason; if (b.reason !== 'Declined') d.rules.push({ id: uid(), text: b.reason, from: me().name, at: new Date().toISOString() }); log(me().name, `Declined "${j.title}": ${b.reason}`, 'approval'); return { ok: true } }
  if (p === '/agent/token') { if (!b.agentId) d.agents.push({ id: uid(), project: b.project ?? 'first', live: false, owner: d.me, tool: b.tool === 'codex' ? 'Codex' : 'Claude Code', state: 'new', shared: false, seenAt: null }); return { ok: true, token: 'preview-key-that-does-nothing' } }
  if (p === '/billing/checkout') { if (b.kind === 'seats' && d.credits.seats) { d.credits.seats = b.seats; bill(`Subscription updated: ${b.seats} seats, active`); return { ok: true, changed: b.seats } } buying = b; return { ok: true, url: '#stripe' } }
  if (p === '/billing/refund') {
    const paid = paymentsOf(d.ledger); if (!b?.place) return { ok: true, payments: paid, requests: asked }
    if (missing(b, paid).length) return no('Answer every question first. Then the request can be sent.')
    const r: RefundView = { id: 'R-' + uid().toUpperCase().slice(0, 6), at: new Date().toISOString(), rule: ruleOf(b, paid)!, state: 'sent', answer: null, lines: linesOf(b, paid) }
    asked = [r, ...asked]; log(me().name, `Asked for a refund: ${r.id}`, 'billing'); return { ok: true, request: r, mailed: true, requests: asked }
  }
  if (p === '/billing/portal') return { ok: true, url: '#stripe' }
  if (p === '/health') return { ok: true, storageOk: true, geminiKeys: 1, chain: { ok: true }, schema: { ok: true, missingMigrations: [] }, githubApp: { configured: true }, email: { configured: false } }
  if (p === '/ledger') return { ok: true, chain: { ok: true, brokenAt: null } }
  if (p === '/handover') {
    if (action === 'here') return { ok: true, here: others(b.page), live: liveNow() }
    if (action === 'branches') { const p = d.projects.find(x => x.id === u.searchParams.get('project')); return { ok: true, names: p?.branches ?? [], main: p?.main ?? null, from: 'github' } }
    if (action === 'map') return { ok: true, map: mapFor(u.searchParams.get('project') ?? 'first', d.jobs) }
    if (action === 'touched') return { ok: true, events: [] }
    if (action === 'projects') { const sum = (id: string) => { const m = mapFor(id, d.jobs), last = m.events.length ? [...m.events].sort((a, b) => (a.at < b.at ? 1 : -1))[0] : null; return m.files.length ? { files: m.total, parts: partsOf(m.files.map(f => f[0])).map(p => [p.name, p.files.length] as [string, number]), last: last ? [last.who, last.at] as [string, string] : null } : null }
      return { ok: true, spaces: [{ id: 'here', name: d.team ?? 'Just you', here: true, projects: d.projects.map(p => ({ ...p, sum: sum(p.id), at: null })) }, ...(d.team === 'Harbour' ? [{ id: 's2', name: 'Just you', here: false, projects: [{ id: 'first', name: 'Side project', about: 'A small page that shows the tides.', colour: 5, repo: 'tom/tides', sum: { files: 48, parts: [['src', 26], ['public', 9], ['Top level', 13]] as Array<[string, number]>, last: ['Tom', new Date(Date.now() - 9 * 864e5).toISOString()] as [string, string] }, at: null }] }] : [])] } }
    if (action === 'talk') { const id = u.searchParams.get('id')!; return d.talks.some(t => t.id === id) ? { ok: true, lines: said[id] ?? [] } : { ok: false, code: 'no_chat', message: 'That chat does not exist.' } }
    if (action === 'talks') { const q = u.searchParams.get('q')!.toLowerCase(); return { ok: true, hits: d.talks.flatMap(t => { const l = (said[t.id] ?? []).find(x => x.text.toLowerCase().includes(q)); return l || t.title.toLowerCase().includes(q) ? [{ id: t.id, line: l?.text.slice(0, 90) ?? null }] : [] }) } }
    if (action === 'ask') { const n = (s: Job['state']) => d.jobs.filter(j => j.state === s).length, reply = `This is a preview, so no model answers here. In Aurora I answer from what I can see. Right now ${n('working')} jobs are running and ${n('ready')} waits for a decision.`; return { ok: true, reply, ...speak(b.talk, b.project ?? 'first', b.text, [{ who: 'me', text: b.text, job: null }, { who: 'hardy', text: reply, job: null }]) } }
    if (action === 'state') { d.live = liveNow(); d.here = others('space') }
    if (action === 'state') return { ok: true, state: d }
    if (action === 'changes') return { ok: true, files: null, link: null, why: 'In the real app the changed lines are read from GitHub here.' }
    const r = jobs(action, b); if (r) return { ok: true, ...r, state: d }
  }
  return no('This needs the real server, so it does nothing in the preview.')
}
export function pretend() {
  const real = window.fetch.bind(window)
  window.fetch = async (input, init) => { const url = String(input instanceof Request ? input.url : input); if (!url.includes('/api/')) return real(input, init); if (/action=(read|ask)/.test(url)) await new Promise(r => setTimeout(r, 1400)); const a = structuredClone(answer(url, init?.body ? JSON.parse(String(init.body)) : {})) as { ok: boolean }; return new Response(JSON.stringify(a), { status: a.ok ? 200 : 409, headers: { 'content-type': 'application/json' } }) }
}
void signing
