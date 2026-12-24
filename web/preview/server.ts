import { fresh, sample } from './sample'
import { planOf } from '../src/next/plan'
import type { Data, Job } from '../src/next/types'

/** A pretend server that lives in this page, so the real screens can be clicked through without one. Nothing leaves the browser. */
let d: Data = structuredClone(sample), signing: { name: string; email: string } | null = null
const no = (message: string) => ({ ok: false, code: 'preview', message }), job = (id: string) => d.jobs.find(j => j.id === id)!
const log = (who: string, what: string, kind: Data['ledger'][number]['kind'] = 'manual') => { d.ledger.unshift({ seq: (d.ledger[0]?.seq ?? 0) + 1, at: new Date().toISOString(), who, what, allowed: who, model: 'none', kind, proof: Math.random().toString(16).slice(2, 8) }) }
const me = () => d.people.find(p => p.id === d.me)!, signed = () => ({ ok: true, token: 'preview', me: { name: me().name, role: 'admin', owner: d.me, projectId: 'p' + d.me, project: d.team ?? 'Just you' } })
const uid = () => Math.random().toString(36).slice(2, 8)

/** The pretend job starts at once and its agent takes the first open step. */
const begin = (j: Job) => { const s = j.steps.find(x => x.state !== 'done'); if (s) { s.state = 'working'; s.tries++ } Object.assign(j, { state: 'working', stopped: false, why: null, claimedAt: Date.now(), startedAt: new Date().toISOString(), endsAt: new Date(Date.now() + j.hours * 36e5).toISOString() }) }
function jobs(action: string, b: any): object | null {
  if (action === 'read') {
    const lines = String(b.ask).split(/(?<=[.!?])\s+|\n+/).filter((x: string) => x.length > 2), id = b.id ?? 'n' + uid(), mine = d.agents.find(a => a.owner === d.me)
    const j: Job = { ...structuredClone(sample.jobs[1]), id, owner: d.me, by: 'model', title: lines[0].split(' ').slice(0, 6).join(' ').replace(/[.!?]$/, ''), ask: b.ask, outcome: b.ask, asked: lines, guesses: [], left: [], word: 'This is a preview, so I only repeat your words.', risk: 'In the real app Hardy reads them with a model and works out what you mean.', question: null, cap: 500, hours: 16, writes: ['src/app'], reads: [], claimedAt: Date.now(), checks: [...lines.slice(0, 4).map((t: string, i: number) => ({ id: 'c' + i, text: t, how: 'A test the agent writes for it, or you look', kind: 'proof' as const, state: 'waiting' as const, proof: null })), sample.jobs[1].checks[2]], steps: [{ id: 's1', title: 'Build it and test it', agent: mine?.id ?? null, minutes: 60, state: 'waiting', tries: 0, files: [], summary: null, reason: null, doneAt: null }], spend: [{ who: d.me, label: `${me().name}'s agent`, credits: 300 }, { who: 'hardy', label: 'Hardy', credits: 8 }] }
    d.jobs = [...d.jobs.filter(x => x.id !== id), j]; return { id }
  }
  if (action === 'edit') { const j = job(b.id); if (b.outcome) j.outcome = b.outcome; if (b.dropGuess) j.guesses = j.guesses.filter(g => g.id !== b.dropGuess); if (b.dropCheck) j.checks = j.checks.filter(c => c.id !== b.dropCheck); if (b.addCheck) j.checks.splice(-1, 0, { id: uid(), text: b.addCheck, how: 'A test the agent writes for it, or you look', kind: 'proof', state: 'waiting', proof: null }); if (Number.isInteger(b.pick) && j.question) j.question.pick = b.pick; if (b.writes) j.writes = b.writes; if (b.capCredits) j.cap = b.capCredits; if (b.hours) j.hours = b.hours; if (b.stepAgent) j.steps = j.steps.map(s => (s.id === b.stepAgent.step ? { ...s, agent: b.stepAgent.agent } : s)); return {} }
  if (action === 'go') { for (const id of b.ids) { const j = job(id); d.credits.left -= j.spend.find(s => s.who === 'hardy')!.credits; log(me().name, `Handed over "${j.title}". The outcome and ${j.checks.length} checks are locked`, 'handovers'); const p = planOf(d.jobs, d.areas), wait = p.ok ? p.clashes.filter(c => c.second === id).map(c => c.first) : []; if (wait.length) Object.assign(j, { state: 'queued', after: wait, claimedAt: Date.now() }); else begin(j) } return {} }
  if (action === 'limits') { const j = job(b.id); j.cap = b.capCredits; j.hours = b.hours; if (j.startedAt) j.endsAt = new Date(Date.parse(j.startedAt) + b.hours * 36e5).toISOString(); return {} }
  if (action === 'stop') { const j = job(b.id); if (j.state === 'queued') j.state = 'draft'; else { j.state = 'stuck'; j.stopped = true; j.why = `${me().name} stopped it.`; j.steps = j.steps.map(s => (s.state === 'working' ? { ...s, state: 'waiting' } : s)) } return {} }
  if (action === 'retry') { begin(job(b.id)); return {} }
  if (action === 'drop') { d.jobs = d.jobs.filter(j => j.id !== b.id); return {} }
  if (action === 'say') { d.messages.push({ id: uid(), job: b.id, from: d.me, text: b.text, at: new Date().toISOString() }, { id: uid(), job: b.id, from: 'hardy', text: 'This is a preview, so no model answers here. In Aurora the agent reads your note before its next step.', at: new Date().toISOString() }); return {} }
  if (action === 'swap') { const f = job(b.first), own = f.owner === d.me; if (own) f.yields.push(b.id); else f.swap = { by: b.id, from: me().name }; return { asked: !own } }
  if (action === 'swap-answer') { const j = job(b.id); if (b.yes && j.swap) j.yields.push(j.swap.by); j.swap = null; return {} }
  if (action === 'settings') { if (b.addRule) d.rules.push({ id: uid(), text: b.addRule, from: me().name, at: new Date().toISOString() }); if (b.dropRule) d.rules = d.rules.filter(r => r.id !== b.dropRule); if (b.every) d.every = b.every; if (b.limits) d.limits = b.limits; if (b.areas) d.areas = b.areas; if (b.channel) d.channels = d.channels.map(c => { if (c.id !== b.channel.id) return c; const x = { ...c, ...b.channel }; if (b.channel.link || b.channel.token) Object.assign(x, { connected: true, on: true, to: 'Connected' }); if (b.channel.disconnect) Object.assign(x, { connected: false, on: false, to: 'Not connected yet' }); return x }); return {} }
  if (action === 'agent') { if (b.remove) d.agents = d.agents.filter(a => a.id !== b.id); else d.agents = d.agents.map(a => (a.id === b.id ? { ...a, shared: b.shared } : a)); return {} }
  return null
}
function answer(path: string, b: any): object {
  const u = new URL(path, 'http://x'), action = u.searchParams.get('action') ?? '', p = u.pathname.replace(/^.*\/api/, '')
  if (p === '/auth/signin') { d = structuredClone(sample); return signed() }
  if (p === '/team') {
    if (action === 'signup') { signing = b; d = fresh(b.name, b.email); return { ...signed(), verify: { sent: true, challengeId: 'x' } } }
    if (action === 'email-verify') return { ok: true, verified: true }
    if (action === 'team-make') { d.team = b.name; log(me().name, `Created the team "${b.name}"`); return signed() }
    if (action === 'invite-create') { d.invites.push({ id: uid(), name: b.name, email: b.email, role: 'member', emailed: true, expiresAt: new Date(Date.now() + 6048e5).toISOString(), link: 'https://aurora.example/#/join/preview' }); return { ok: true } }
    if (action === 'invite-revoke') { d.invites = d.invites.filter(i => i.id !== b.id); return { ok: true } }
    if (action === 'repo') { d.repo = String(b.url).replace(/^https:\/\/github\.com\//, ''); return { ok: true } }
    if (action === 'github-connect') { d.github.connected = true; return { ok: true } }
    if (action === 'member-remove') { d.people = d.people.filter(x => x.member !== b.memberId); return { ok: true } }
    if (action === 'pin-forgot') return { ok: true, challengeId: 'x' }
    if (action === 'pin-reset') return { ok: true }
    if (action === 'join-info') return { ok: true, team: 'Harbour', name: 'Mira', email: 'mira@harbour.example', people: 3 }
  }
  if (p === '/approve') { const j = job(b.taskId); j.state = 'approved'; log(me().name, `Approved and merged "${j.title}"`, 'approval'); return { ok: true, message: 'Approved. In this preview nothing is really merged.' } }
  if (p === '/reject') { const j = job(b.taskId); j.state = 'declined'; j.reason = b.reason; if (b.reason !== 'Declined') d.rules.push({ id: uid(), text: b.reason, from: me().name, at: new Date().toISOString() }); log(me().name, `Declined "${j.title}": ${b.reason}`, 'approval'); return { ok: true } }
  if (p === '/agent/token') { if (!b.agentId) d.agents.push({ id: uid(), owner: d.me, tool: b.tool === 'codex' ? 'Codex' : 'Claude Code', state: 'new', shared: false, seenAt: null }); return { ok: true, token: 'preview-key-that-does-nothing' } }
  if (p === '/billing/checkout') { if (b.kind === 'credits') d.credits.left += 500; else d.credits.seats = b.seats; setTimeout(() => { location.hash = 'paid' }, 0); return no('In the real app Stripe opens now. This preview skips to the page you come back to.') }
  if (p === '/ledger') return { ok: true, chain: { ok: true, brokenAt: null } }
  if (p === '/handover') {
    if (action === 'state') return { ok: true, state: d }
    if (action === 'changes') return { ok: true, files: null, link: null, why: 'In the real app the changed lines are read from GitHub here.' }
    const r = jobs(action, b); if (r) return { ok: true, ...r, state: d }
  }
  return no('This needs the real server, so it does nothing in the preview.')
}
export function pretend() {
  const real = window.fetch.bind(window)
  window.fetch = async (input, init) => { const url = String(input instanceof Request ? input.url : input); if (!url.includes('/api/')) return real(input, init); const a = structuredClone(answer(url, init?.body ? JSON.parse(String(init.body)) : {})) as { ok: boolean }; return new Response(JSON.stringify(a), { status: a.ok ? 200 : 409, headers: { 'content-type': 'application/json' } }) }
}
void signing
