import { hm, minutesOf, planOf, until, when } from './plan'
import { modelName, stagesOf } from './flow'
import type { Data, Job, Live } from './types'

/**
 * The workflow as a drawing: what goes into what, from the first word to the merge. Everything is worked out from the job as it is right now;
 * nothing here is kept anywhere. The canvas only draws what these two functions answer.
 */
export type NState = 'done' | 'now' | 'rest' | 'wait' | 'bad'
/** One line in the panel beside the canvas. */
export interface Fact { t: string; d?: string; s?: 'pass' | 'fail' | 'waiting' | 'you'; code?: boolean }
export type Icon = 'chat' | 'hardy' | 'order' | 'go' | 'step' | 'check' | 'proof' | 'you' | 'merge' | 'no' | 'ledger' | 'files' | 'notes' | 'rules' | 'model' | 'agent' | 'report' | 'job' | 'branch' | 'together'
export interface GNode { id: string; shape: 'box' | 'wide' | 'dot'; icon: Icon; who?: string; x: number; y: number; w: number; h: number; label: string; sub?: string; state: NState; tries?: number; bar?: number; inn: Fact[]; did?: string; out: Fact[]; job?: string; at?: string | null }
export interface GEdge { id: string; a: string; b: string; state: NState; label?: string; /** the words stand by the box the line ends in */ near?: boolean; kind: 'main' | 'part' | 'back' | 'turn'; /** the height at which a line to the next row runs back */ via?: number }
/** One stretch of the way, as a pale field behind its boxes. */
export interface Band { label: string; state: NState; x: number; y: number; w: number; h: number }
export interface Graph { nodes: GNode[]; edges: GEdge[]; bands: Band[]; now: string; order: string[] }

const BOX = 84, WIDE = 232, DOT = 54, GAP = 90
const files = (l: Array<{ path: string; added: number; removed: number }>): Fact[] => l.map(f => ({ t: f.path, d: `+${f.added} -${f.removed}`, code: true }))
const plus = (l: Array<{ added: number; removed: number }>) => `+${l.reduce((n, f) => n + f.added, 0)} -${l.reduce((n, f) => n + f.removed, 0)}`
const many = (n: number, one: string, more = one + 's') => `${n} ${n === 1 ? one : more}`

export interface Names { person: (id: string) => string; agent: (id: string | null) => { name: string; owner: string; tool: string } | undefined }

/** One handover. */
export function jobGraph(job: Job, data: Data, name: Names, live: Live | undefined, main: string, connected: boolean): Graph {
  const st = stagesOf(job), stage = (id: string) => st.find(s => s.id === id)!.state, nodes: GNode[] = [], edges: GEdge[] = [], order: string[] = [], decided = job.state === 'approved' || job.state === 'declined', started = job.state !== 'draft' && job.state !== 'queued', base = job.base ?? main
  let x = 0, prev = '', carry = '', row = 0
  const rowOf = new Map<string, number>(), names: string[] = ['Agree'], next = (label: string) => { row++; x = 0; names[row] = label }
  const put = (n: Omit<GNode, 'x' | 'y' | 'w' | 'h'>, edge?: Partial<GEdge>) => {
    const w = n.shape === 'wide' ? WIDE : BOX; nodes.push({ ...n, x, y: 0, w, h: BOX }); order.push(n.id); rowOf.set(n.id, row)
    if (prev) edges.push({ id: `${prev}>${n.id}`, a: prev, b: n.id, state: n.state, kind: rowOf.get(prev) === row ? 'main' : 'turn', label: carry || undefined, ...edge })
    prev = n.id; carry = ''; x += w + GAP
  }
  const part = (of: string, n: Omit<GNode, 'x' | 'y' | 'w' | 'h' | 'shape'>, i: number, all: number, up = false) => {
    const p = nodes.find(q => q.id === of)!, gap = Math.max(92, p.w / Math.max(1, all)); nodes.push({ ...n, shape: 'dot', x: p.x + p.w / 2 + (i - (all - 1) / 2) * gap - DOT / 2, y: up ? -136 : BOX + (p.shape === 'wide' ? 40 : 80), w: DOT, h: DOT }); rowOf.set(n.id, rowOf.get(of)!)
    edges.push({ id: `${n.id}>${of}`, a: n.id, b: of, state: n.state === 'now' ? 'now' : n.state === 'wait' ? 'wait' : 'done', kind: 'part' })
  }
  const notes = data.notes.length, rules = data.rules.length, waits = job.after.map(id => data.jobs.find(j => j.id === id)).filter((j): j is Job => !!j)

  put({ id: 'words', shape: 'box', icon: 'chat', who: job.owner, label: 'Your words', sub: name.person(job.owner), state: 'done', at: job.startedAt, inn: [{ t: `${name.person(job.owner)} wrote it on Home` }], out: [{ t: job.ask }] })
  carry = many(job.asked.length, 'thing') + ' asked'
  put({ id: 'read', shape: 'box', icon: 'hardy', label: 'Hardy reads it', sub: `${many(job.steps.length, 'step')}, ${many(job.checks.length, 'check')}`, state: 'done',
    inn: job.asked.map(t => ({ t })), did: job.guesses.length ? `Filled in ${many(job.guesses.length, 'thing')} you did not say.` : 'Nothing had to be guessed.',
    out: [{ t: job.outcome }, ...job.guesses.map(g => ({ t: g.text, d: 'filled in by Hardy' })), ...job.writes.map(t => ({ t, d: 'may be changed', code: true }))] })
  part('read', { id: 'in-files', icon: 'files', label: 'Files', sub: job.seen ? `${job.seen} names` : 'not seen', state: job.seen ? 'done' : 'wait', inn: [{ t: `The file names on ${base}` }], out: [{ t: job.seen ? `Hardy looked at ${job.seen} file names. He reads names, not the code.` : 'No file names yet. Connect GitHub on the Projects page, and Hardy plans with the real names.' }] }, 0, 3)
  part('read', { id: 'in-notes', icon: 'notes', label: 'Notes', sub: notes ? String(notes) : 'none', state: notes ? 'done' : 'wait', inn: [{ t: 'The shared notes in the workspace' }], out: data.notes.length ? data.notes.slice(0, 8).map(n => ({ t: n.title, d: n.by })) : [{ t: 'There are no notes in this project.' }] }, 1, 3)
  part('read', { id: 'in-rules', icon: 'rules', label: 'Rules', sub: rules ? String(rules) : 'none', state: rules ? 'done' : 'wait', inn: [{ t: 'What your team told Hardy' }], out: data.rules.length ? data.rules.slice(0, 8).map(r => ({ t: r.text, d: r.from })) : [{ t: 'Your team has no rules yet.' }] }, 2, 3)
  carry = many(job.writes.length, 'path')
  put({ id: 'order', shape: 'box', icon: 'order', label: waits.length ? 'Waits its turn' : 'No clash', sub: waits.length ? `after ${many(waits.length, 'job')}` : 'free to start', state: job.state === 'draft' ? 'wait' : job.state === 'queued' ? 'rest' : 'done',
    inn: [{ t: 'The files of every open job in this project' }], did: waits.length ? 'Both change the same files, so one goes first and the other starts from its finished work.' : 'No other open job changes these files.', out: waits.length ? waits.map(j => ({ t: j.title, d: `${name.person(j.owner)}, goes first` })) : [{ t: 'It can start at once.' }] })
  waits.slice(0, 3).forEach((j, i) => part('order', { id: 'after-' + j.id, icon: 'job', who: j.owner, job: j.id, label: j.title, sub: j.state === 'approved' ? 'merged' : 'goes first', state: j.state === 'approved' || j.state === 'ready' ? 'done' : j.state === 'stuck' ? 'bad' : j.state === 'working' ? 'now' : 'wait', inn: [{ t: j.ask }], out: [{ t: j.outcome }] }, i, Math.min(3, waits.length), true))
  put({ id: 'go', shape: 'box', icon: 'go', label: job.state === 'draft' ? 'Your Go' : 'Go', sub: job.state === 'draft' ? 'waits for you' : 'plan locked', state: job.state === 'draft' ? 'rest' : 'done',
    inn: [{ t: 'The plan and the checks, as you agreed to them' }], did: 'From here on nobody can quietly change what "done" means.', out: [{ t: `Stops at ${job.cap} credits` }, { t: `Stops after ${hm(job.hours * 60)}`, d: job.endsAt ? until(job.endsAt) : undefined }, { t: `Works on ${job.branch}`, d: `from ${base}` }] })
  carry = `${job.cap} credits, ${job.hours} h`
  const perRow = job.steps.length === 4 ? 4 : 3 // four fit in one row, and a row less makes everything bigger
  job.steps.forEach((s, i) => {
    if (i % perRow === 0) next(i ? 'Build, further' : 'Build')
    const state = st.find(q => q.id === s.id)!.state, a = name.agent(s.agent), l = state === 'now' && live?.step === s.id ? live : undefined, f = l?.files?.length ? l.files : s.files, testing = l?.doing === 'testing', id = 's-' + s.id, check = 'c-' + s.id
    put({ id, shape: 'wide', icon: 'step', who: a?.owner, label: s.title, sub: state === 'now' ? (testing ? 'Running the tests' : l ? `Writing ${l.files[l.files.length - 1]?.path.split('/').pop() ?? ''}` : 'Starting') : state === 'done' ? `${many(s.files.length, 'file')} ${plus(s.files)}` : state === 'bad' ? (job.stopped ? 'Stopped' : 'Needs you') : `about ${hm(s.minutes)}`, state: state === 'now' && testing ? 'done' : state, at: s.doneAt,
      inn: [{ t: i ? `The finished work of "${job.steps[i - 1].title}"` : waits.length ? `The finished work of "${waits[waits.length - 1].title}"` : `The code on ${base}` }, { t: 'The plan, the checks and the shared notes' }, ...(l?.code ? [{ t: l.code.lines.filter(q => q.trim()).slice(-9).join('\n'), d: l.code.path, code: true }] : [])],
      did: s.summary || (state === 'bad' ? s.reason ?? job.why : s.why) || undefined, out: f.length ? files(f) : [{ t: state === 'wait' ? 'Nothing yet.' : 'No changed files so far.' }] })
    part(id, { id: 'a-' + s.id, icon: 'agent', who: a?.owner, label: a ? a.tool : 'No agent', sub: a ? (a.owner === data.me ? 'yours' : name.person(a.owner)) : 'pick one', state: a ? (state === 'wait' ? 'wait' : 'done') : 'bad', inn: [{ t: a ? `${a.name}, on their own computer and plan` : 'No agent is picked for this step' }], out: [{ t: 'Works in its own copy of the project, on its own branch' }] }, 0, 2)
    part(id, { id: 'm-' + s.id, icon: 'model', label: s.model ? modelName(data, s.model, a?.tool).replace(/^Claude /, '') : a?.tool === 'Codex' ? 'Own model' : 'Auto', sub: s.effort ? `${s.effort} effort` : 'fits the step', state: state === 'wait' ? 'wait' : 'done', inn: [{ t: s.why ?? 'Picked for the size of this step' }], out: [{ t: `${modelName(data, s.model, a?.tool)}${s.effort ? `, ${s.effort} effort` : ''}` }] }, 1, 2)
    carry = f.length && state !== 'wait' ? `${many(f.length, 'file')} ${plus(f)}` : ''
    put({ id: check, shape: 'box', icon: 'check', label: state === 'done' ? 'Checked' : 'Hardy checks', sub: state === 'done' ? 'tests pass' : testing ? 'testing now' : 'tests, files', state: state === 'done' ? 'done' : testing ? 'now' : 'wait', tries: s.tries,
      inn: f.length ? files(f) : [{ t: 'What the agent changed' }], did: 'Runs the project’s own tests, runs the old tests again if tests were changed, and refuses files outside the job.', out: state === 'done' ? [{ t: 'Tests pass', s: 'pass' }, { t: 'Only files that belong to the job', s: 'pass' }] : [{ t: 'Tests pass', s: 'waiting' }, { t: 'Only files that belong to the job', s: 'waiting' }] })
    if (s.tries > 1) edges.push({ id: `${check}<${id}`, a: check, b: id, state: 'bad', kind: 'back', label: `sent back ${s.tries - 1 === 1 ? 'once' : s.tries - 1 + ' times'}` })
    carry = i < job.steps.length - 1 && state === 'done' ? 'builds on it' : ''
  })
  next('Prove and decide')
  const g = job.together, pass = job.checks.filter(c => c.state === 'pass').length, you = job.checks.filter(c => c.state === 'you').length, fail = job.checks.filter(c => c.state === 'fail').length
  put({ id: 'proof', shape: 'box', icon: 'proof', label: 'Proof', sub: pass + fail + you && started ? `${pass} of ${job.checks.length} passed` : many(job.checks.length, 'check'), state: stage('proof') as NState,
    inn: job.steps.map(s => ({ t: s.title, d: s.state === 'done' ? 'finished' : 'not yet' })), did: 'Every check you agreed to is answered with something you can look at.', out: job.checks.map(c => ({ t: c.text, d: c.proof ?? c.how, s: c.state })) })
  if (g) part('proof', { id: 'together', icon: 'together', label: 'With the others', sub: g.result === 'passed' ? 'tests pass' : g.result === 'failed' ? 'tests fail' : 'does not fit', state: g.result === 'passed' ? 'done' : 'bad', inn: g.with.map(w => ({ t: w.title, d: 'also finished' })), did: 'Finished jobs are put together and tested as one, before anyone decides.', out: [{ t: g.result === 'passed' ? 'They work together' : g.result === 'failed' ? 'Together the tests fail' : 'They change the same lines', s: g.result === 'passed' ? 'pass' : 'fail' }] }, 0, 1, true)
  const reports = data.reports.filter(r => r.job === job.id), sent = [...new Set(reports.flatMap(r => Object.entries(r.sent).filter(([, v]) => v === 'sent').map(([k]) => (k === 'gmail' ? 'Email' : k[0].toUpperCase() + k.slice(1)))))]
  part('proof', { id: 'report', icon: 'report', label: 'Report', sub: reports.length ? (sent.join(', ') || 'in Aurora') : 'when done', state: reports.length ? 'done' : 'wait', inn: [{ t: 'What was done, checked and spent' }], out: reports.length ? reports.map(r => ({ t: r.title, d: when(r.at) })) : [{ t: 'Comes by itself when a step ends or the job is done.' }] }, 0, 1)
  carry = you && started ? `${you} for you` : ''
  put({ id: 'you', shape: 'box', icon: 'you', who: job.owner, label: 'Your yes', sub: decided ? (job.state === 'approved' ? 'approved' : 'declined') : job.state === 'ready' ? 'waits for you' : name.person(job.owner), state: decided ? 'done' : job.state === 'ready' ? 'rest' : 'wait',
    inn: [{ t: 'The proof, the changed lines and what it cost', d: `${job.agentSpent} credits` }], did: 'Nothing is merged without a person. The yes counts for exactly the version you saw.', out: [{ t: job.state === 'approved' ? 'Yes' : job.state === 'declined' ? `No. ${job.reason ?? ''}` : 'Not decided yet' }] })
  for (const id of ['merge', 'no', 'ledger']) rowOf.set(id, row)
  const yes = job.state === 'approved', no = job.state === 'declined'
  nodes.push({ id: 'merge', shape: 'box', icon: 'merge', x, y: -86, w: BOX, h: BOX, label: yes ? (connected ? 'Merged' : 'Approved') : 'Merge', sub: yes && !connected ? 'merge it on GitHub' : `into ${base}`, state: yes ? 'done' : 'wait', at: job.finishedAt, inn: [{ t: `The branch ${job.branch}`, code: false }], did: 'If the branch has moved since you looked, Aurora refuses.', out: [{ t: yes ? (connected ? `It is in ${base} now.` : `GitHub is not connected, so Aurora only wrote the yes down. Merge ${job.branch} yourself.`) : connected ? `Goes into ${base} after your yes.` : `GitHub is not connected yet. Your yes is written down, and you merge ${job.branch} yourself.` }] },
    { id: 'no', shape: 'box', icon: 'no', x, y: 86, w: BOX, h: BOX, label: 'Decline', sub: no ? 'becomes a rule' : 'nothing merged', state: no ? 'done' : 'wait', inn: [{ t: 'Your reason' }], did: 'The reason becomes a rule, so Hardy does not make the same mistake again.', out: [{ t: no ? job.reason ?? 'Declined' : 'Not used' }] },
    { id: 'ledger', shape: 'box', icon: 'ledger', x: x + BOX + GAP, y: 0, w: BOX, h: BOX, label: 'Ledger', sub: decided ? 'written down' : 'keeps a line', state: decided ? 'done' : 'wait', inn: [{ t: 'Who did it, who allowed it and which model' }], did: 'Every line is sealed to the one before it, so a change shows.', out: data.ledger.filter(l => l.what.includes(`"${job.title}"`)).slice(0, 8).map(l => ({ t: l.what, d: `${l.who}, ${when(l.at)}` })) })
  edges.push({ id: 'you>merge', a: 'you', b: 'merge', state: yes ? 'done' : 'wait', kind: 'main', label: 'yes' }, { id: 'you>no', a: 'you', b: 'no', state: no ? 'done' : 'wait', kind: 'main', label: 'no' }, { id: 'merge>ledger', a: 'merge', b: 'ledger', state: yes ? 'done' : 'wait', kind: 'main' }, { id: 'no>ledger', a: 'no', b: 'ledger', state: no ? 'done' : 'wait', kind: 'main' })
  order.push(yes ? 'merge' : no ? 'no' : 'merge', 'ledger')
  const now = nodes.find(n => n.shape !== 'dot' && (n.state === 'now' || n.state === 'bad' || n.state === 'rest'))?.id ?? (decided ? 'ledger' : 'words')
  // Now every row knows how much room it needs above and below its line, so the rows are set under each other.
  const bands: Band[] = [], wide = Math.max(...nodes.map(n => n.x + n.w)) + 40; let top = 0
  for (let r = 0; r <= row; r++) {
    const mine = nodes.filter(n => rowOf.get(n.id) === r), up = Math.min(...mine.map(n => n.y), edges.some(e => e.kind === 'back' && rowOf.get(e.a) === r) ? -44 : 0) - 44, low = Math.max(...mine.map(n => n.y + n.h + (n.shape === 'dot' ? 58 : n.shape === 'box' ? 62 : 18)))
    for (const n of mine) n.y += top - up
    const main = mine.filter(n => n.shape !== 'dot'), state: NState = main.some(n => n.state === 'bad') ? 'bad' : main.some(n => n.state === 'now') ? 'now' : main.some(n => n.state === 'rest') ? 'rest' : main.every(n => n.state === 'done' || n.id === 'no' || n.id === 'merge') && main.some(n => n.state === 'done') ? 'done' : 'wait'
    bands.push({ label: names[r], state, x: -40, y: top, w: wide + 40, h: low - up }); for (const e of edges) if (e.kind === 'turn' && rowOf.get(e.b) === r) e.via = top - 17
    top += low - up + 34
  }
  return { nodes, edges, bands, now, order }
}

/** Every handover of the open project at once: where each one starts, which waits for which, and who says yes at the end. */
export function allGraph(jobs: Job[], data: Data, name: Names, main: string): Graph {
  const nodes: GNode[] = [], edges: GEdge[] = [], order: string[] = [], plan = planOf(data.jobs, data.areas), H = 92, ROW = 128, COL = 232, lanes = [...new Set(jobs.map(j => j.base ?? main))]
  const why = (first: string, second: string) => (plan.clashes.find(c => c.first === first && c.second === second)?.on ?? '').split('/').filter(Boolean).slice(-2).join('/')
  let row = 0
  lanes.forEach((base, li) => {
    const mine = jobs.filter(j => (j.base ?? main) === base), ids = new Set(mine.map(j => j.id)), before = new Map(mine.map(j => [j.id, [...new Set([...j.after, ...(plan.ok ? plan.slots.find(s => s.id === j.id)?.after ?? [] : [])])].filter(id => ids.has(id))]))
    const depth = (id: string, seen: string[] = []): number => (seen.includes(id) ? 0 : Math.max(0, ...before.get(id)!.map(b => depth(b, [...seen, id]) + 1))), sorted = [...mine].sort((a, b) => depth(a.id) - depth(b.id)), top = row, deep = Math.max(0, ...mine.map(j => depth(j.id)))
    const b4 = (id: string) => before.get(id)!, open = mine.filter(j => !['approved', 'declined'].includes(j.state)), wait = mine.filter(j => j.state === 'ready').length, merged = mine.filter(j => j.state === 'approved').length
    for (const j of sorted) {
      const s = stagesOf(j), done = s.filter(q => q.state === 'done').length, state: NState = j.state === 'working' ? 'now' : j.state === 'stuck' ? 'bad' : j.state === 'ready' || j.state === 'draft' ? 'rest' : j.state === 'queued' ? 'wait' : 'done', at = s.find(q => q.state === 'now' || q.state === 'bad')
      nodes.push({ id: j.id, job: j.id, shape: 'wide', icon: 'job', who: j.owner, x: 190 + depth(j.id) * (COL + 110), y: row * ROW, w: COL, h: H, label: j.title, sub: j.state === 'working' ? `${at?.label ?? ''}, ${hm(minutesOf(j))} left` : { draft: 'Waits for a Go', queued: 'In line', ready: 'Waits for a yes', stuck: 'Needs a person', approved: 'Merged', declined: 'Declined', working: '' }[j.state], state, bar: done / s.length,
        inn: [{ t: j.ask }, ...b4(j.id).map(f => ({ t: `Waits for "${data.jobs.find(q => q.id === f)?.title}"`, d: why(f, j.id) ? `both change ${why(f, j.id)}` : undefined }))], did: at?.step?.summary || undefined, out: j.checks.map(c => ({ t: c.text, s: c.state })), at: j.finishedAt ?? j.startedAt })
      order.push(j.id)
      const b = before.get(j.id)!; if (!b.length) edges.push({ id: `b${li}>${j.id}`, a: 'b' + li, b: j.id, state: state === 'rest' ? 'done' : state, kind: 'main' })
      for (const f of b) edges.push({ id: `${f}>${j.id}`, a: f, b: j.id, state: j.state === 'working' ? 'now' : 'wait', kind: 'main', label: f !== b[0] ? undefined : b.length > 1 ? `waits for ${b.length} jobs` : why(f, j.id) ? `both change ${why(f, j.id)}` : 'goes first', near: true })
      edges.push({ id: `${j.id}>y${li}`, a: j.id, b: 'y' + li, state: j.state === 'approved' || j.state === 'declined' ? 'done' : j.state === 'ready' ? 'rest' : 'wait', kind: 'main' })
      row++
    }
    const mid = (top + row - 1) / 2 * ROW + (H - BOX) / 2, far = 190 + deep * (COL + 110) + COL + 130
    nodes.push({ id: 'b' + li, shape: 'box', icon: 'branch', x: 0, y: mid, w: BOX, h: BOX, label: base, sub: 'starts here', state: 'done', inn: [{ t: 'The code as it is now' }], out: [{ t: `${many(open.length, 'open job')} started from here` }] },
      { id: 'y' + li, shape: 'box', icon: 'you', x: far, y: mid, w: BOX, h: BOX, label: 'A person decides', sub: wait ? `${wait} waiting` : 'nothing waiting', state: wait ? 'rest' : merged ? 'done' : 'wait', inn: mine.filter(j => j.state === 'ready').map(j => ({ t: j.title, d: name.person(j.owner) })), did: 'Each job goes to the person who handed it over.', out: [{ t: 'Only the version they saw is merged.' }] },
      { id: 'm' + li, shape: 'box', icon: 'merge', x: far + BOX + 110, y: mid, w: BOX, h: BOX, label: base, sub: merged ? `${merged} merged` : 'nothing yet', state: merged ? 'done' : 'wait', inn: [{ t: 'Every approved job' }], out: mine.filter(j => j.state === 'approved').map(j => ({ t: j.title, d: j.finishedAt ? when(j.finishedAt) : undefined })) })
    edges.push({ id: `y${li}>m${li}`, a: 'y' + li, b: 'm' + li, state: merged ? 'done' : 'wait', kind: 'main', label: 'yes' }); order.unshift('b' + li); order.push('y' + li, 'm' + li); row += 0.4
  })
  return { nodes, edges, bands: [], now: jobs.find(j => j.state === 'working')?.id ?? jobs[0]?.id ?? '', order }
}

/** The line between two boxes. Parts hang below or above their box, a job that is sent back gets a bow over the top. */
export function wire(a: GNode, b: GNode, { kind, via = 0, near }: Pick<GEdge, 'kind' | 'via' | 'near'>): { d: string; at: [number, number]; end: [number, number] } {
  if (kind === 'turn') { const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2, r = 16, o = x1 + 34, i = x2 - 26; return { d: `M${x1} ${y1}H${o - r}Q${o} ${y1} ${o} ${y1 + r}V${via - r}Q${o} ${via} ${o - r} ${via}H${i + r}Q${i} ${via} ${i} ${via + r}V${y2 - r}Q${i} ${y2} ${i + r} ${y2}H${x2}`, at: [(o + i) / 2, via], end: [x2, y2] } }
  if (kind === 'part') { const up = a.y < b.y, x1 = a.x + a.w / 2, y1 = up ? a.y + a.h : a.y, x2 = Math.max(b.x + 16, Math.min(b.x + b.w - 16, x1)), y2 = up ? b.y : b.y + b.h + (b.shape === 'box' ? 54 : 0), m = (y1 + y2) / 2; return { d: `M${x1} ${y1}C${x1} ${m} ${x2} ${m} ${x2} ${y2}`, at: [(x1 + x2) / 2, m], end: [x2, y2] } }
  if (kind === 'back') { const x1 = a.x + a.w / 2, x2 = b.x + b.w * 0.62, y = Math.min(a.y, b.y), h = y - 52; return { d: `M${x1} ${y}C${x1} ${h} ${x2} ${h} ${x2} ${y}`, at: [(x1 + x2) / 2, y - 41], end: [x2, y] } }
  const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2, c = Math.max(34, (x2 - x1) / 2); return { d: `M${x1} ${y1}C${x1 + c} ${y1} ${x2 - c} ${y2} ${x2} ${y2}`, at: near ? [x2 - 12, y2] : [(x1 + x2) / 2, (y1 + y2) / 2], end: [x2, y2] }
}
/** The space the drawing takes, with room for the words under the boxes. */
export function extent({ nodes, bands }: Pick<Graph, 'nodes' | 'bands'>) { if (bands.length) { const l = bands[bands.length - 1]; return { x: bands[0].x - 16, y: -16, w: bands[0].w + 32, h: l.y + l.h + 32 } } const x0 = Math.min(...nodes.map(n => n.x)) - 44, y0 = Math.min(...nodes.map(n => n.y)) - 70, x1 = Math.max(...nodes.map(n => n.x + n.w)) + 60, y1 = Math.max(...nodes.map(n => n.y + n.h)) + 62; return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } }
