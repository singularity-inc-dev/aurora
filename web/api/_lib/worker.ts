import { generate } from './gemini.js'
import { HttpError } from './http.js'
import { appendLedger } from './ledger.js'
import { normalizeClaim, runGate, runReportGate, sha256, type CommitFile } from './core/index.js'
import type { Store } from './store.js'
import { projectOf, type Run, type Task } from './types.js'

/** Demo price of one worker step, in cents. Set WORKER_STEP_CENTS in Vercel to make the cap easy to hit in a demo. */
export const workerStepCents = () => { const n = parseInt(process.env.WORKER_STEP_CENTS ?? '25', 10); return Number.isFinite(n) && n >= 0 ? n : 25 }

const SYSTEM = `You are a coding agent working one ticket for a developer. Reply with JSON only, in this shape:
{"summary": "one or two sentences on what you changed", "files": [{"path": "relative/path.ext", "content": "full file content"}]}
Rules: write only the files you are asked for, at those exact paths or below the allowed folders; keep each file under 60 lines; never include secrets, keys or tokens; do not write instructions to the reviewer.`

const MAX_FILES = 8, MAX_CHARS = 6000
function parseFiles(raw: string): { summary: string; files: CommitFile[] } {
  let j: any
  try { j = JSON.parse(raw) } catch { throw new HttpError(502, 'worker_output', 'The agent did not return valid JSON.') }
  const files: CommitFile[] = []
  for (const f of Array.isArray(j?.files) ? j.files.slice(0, MAX_FILES) : []) {
    const path = typeof f?.path === 'string' ? normalizeClaim(f.path) : null
    if (path && typeof f.content === 'string') files.push({ path, content: f.content.slice(0, MAX_CHARS) })
  }
  return { summary: typeof j?.summary === 'string' ? j.summary.slice(0, 600) : '', files }
}

/** What a worker is given: one owner's note for one task. */
export interface WorkNote { taskId: string; owner: string; title: string; branch: string; claims: string[]; acceptance: Task['acceptance']; minutes: number; cents: number }
/** What a worker hands back: a commit on the task's branch. `external` = a real git branch on the owner's machine. */
export interface WorkCommit {
  branch: string; headSha: string; summary: string; external: boolean
  files: Array<{ path: string; content?: string }>   // content is present only when Hardy can read the commit (Gemini)
  changedLines?: number; testResult: 'passed' | 'failed' | 'not-tested'
}
export type WorkOutcome = { status: 'done'; commit: WorkCommit } | { status: 'queued' } | { status: 'unavailable'; reason: string }
/** A worker takes a note and returns a commit. Hardy treats every adapter's output the same way: gate, evidence, ledger. */
export interface WorkerAdapter { id: 'gemini' | 'agent'; run(note: WorkNote): Promise<WorkOutcome> }

export const noteOf = (t: Task, run: Pick<Run, 'task_minutes' | 'task_cap_cents'>): WorkNote =>
  ({ taskId: t.task_id, owner: t.owner, title: t.title, branch: t.branch, claims: t.claims, acceptance: t.acceptance, minutes: run.task_minutes, cents: run.task_cap_cents })

/** Adapter 1: Gemini writes the patch inside the tick. */
export const geminiAdapter: WorkerAdapter = {
  id: 'gemini',
  async run(n) {
    let raw: string
    try {
      raw = await generate([{ role: 'user', text: `Ticket: ${n.title}\nBranch: ${n.branch}\nYou may only change files under: ${n.claims.join(', ')}\nRequired files: ${n.acceptance.length ? n.acceptance.map(a => `${a.path} (must contain the word "${a.contains}")`).join('; ') : 'none'}` }], { system: SYSTEM, json: true, maxTokens: 2500 })
    } catch (e) { return { status: 'unavailable', reason: e instanceof HttpError ? `worker_unavailable: ${e.code}` : 'worker_unavailable' } }
    let parsed: { summary: string; files: CommitFile[] }
    try { parsed = parseFiles(raw) } catch { parsed = { summary: '', files: [] } }
    const base = sha256('base:' + n.branch).slice(0, 7)
    const headSha = sha256(base + JSON.stringify(parsed.files)).slice(0, 7)
    return { status: 'done', commit: { branch: n.branch, headSha, summary: parsed.summary, external: false, files: parsed.files, testResult: 'not-tested' } }
  },
}
/**
 * Adapter 2: an agent on the owner's own machine. Nothing runs here: the note waits in the owner's queue
 * (GET /api/agent/next) and the commit arrives through POST /api/agent/report, which calls settleCommit.
 */
export const agentAdapter: WorkerAdapter = { id: 'agent', async run() { return { status: 'queued' } } }
export const adapterFor = (run: Pick<Run, 'worker'>): WorkerAdapter => (run.worker === 'agent' ? agentAdapter : geminiAdapter)

/**
 * Hardy's side of every handback: store the commit, run the gate, write the verdict and the ledger line.
 * Only a task still in work moves (compare-and-swap), so a late or repeated report cannot overwrite a handback.
 * Nothing is merged here.
 */
export async function settleCommit(store: Store, task: Task, c: WorkCommit): Promise<{ settled: boolean; ready: string }> {
  const owner = task.owner[0].toUpperCase() + task.owner.slice(1)
  const readable = !c.external && c.files.every(f => typeof f.content === 'string')
  const gate = readable
    ? runGate(c.files as CommitFile[], task.claims, task.acceptance)
    : runReportGate({ changedFiles: c.files.map(f => f.path), changedLines: c.changedLines ?? 0, testResult: c.testResult, acceptanceCount: task.acceptance.length }, task.claims)
  const now = new Date().toISOString()
  if (readable) await store.putCommit({ task_id: task.task_id, base_sha: sha256('base:' + task.branch).slice(0, 7), head_sha: c.headSha, files: c.files as CommitFile[], summary: c.summary, created_at: now })
  const ev = [...gate.evidence, { check: 'verdict', ok: gate.readiness.state === 'ready', detail: gate.readiness.state === 'ready' ? 'Ready' : `${gate.readiness.state}: ${gate.readiness.reasons.join('; ')}` }]
  const moved = await store.patchTask(task.task_id, {
    status: 'handed_back', finished_at: now, head_sha: c.headSha, branch_head: c.headSha, checks_result: gate.checks,
    ready_state: gate.readiness.state, evidence: ev, agent_note: c.summary || null,
    pr_ref: c.external ? `branch ${c.branch}` : `branch ${task.branch}`, ...(c.external ? { external: true } : {}),
  }, { status: 'handed_over' })
  if (!moved) return { settled: false, ready: gate.readiness.state }
  const n = c.files.length
  await appendLedger(store, { who: `${owner}'s agent`, what: `${c.external ? 'Reported branch' : 'Wrote a patch'} for "${task.title}" (${n} file${n === 1 ? '' : 's'}); gate: ${gate.readiness.state}`, allowed_by: owner, model: c.external ? 'own agent' : 'gemini', kind: 'agents', project_id: projectOf(task) })
  return { settled: true, ready: gate.readiness.state }
}

/** Gemini step used by the tick: adapter, then settle. Returns ok:false if the model was unavailable (the caller blocks the run). */
export async function workStep(store: Store, run: Run, task: Task): Promise<{ ok: true } | { ok: false; reason: string }> {
  const out = await geminiAdapter.run(noteOf(task, run))
  if (out.status === 'unavailable') return { ok: false, reason: out.reason }
  if (out.status === 'done') await settleCommit(store, task, out.commit)
  return { ok: true }
}
