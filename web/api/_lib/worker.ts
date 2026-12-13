import { generate } from './gemini.js'
import { HttpError } from './http.js'
import { appendLedger } from './ledger.js'
import { normalizeClaim, runGate, sha256, type CommitFile } from './core/index.js'
import type { Store } from './store.js'
import type { Run, Task } from './types.js'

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

/**
 * One worker step: Gemini writes a patch, it is stored as a commit on the task's branch, the checks gate runs on that
 * commit, and the task comes back Ready, Blocked or Failed with evidence. Nothing is merged here.
 * Returns false if the model was unavailable (the caller marks the run blocked).
 */
export async function workStep(store: Store, run: Run, task: Task): Promise<{ ok: true } | { ok: false; reason: string }> {
  const owner = task.owner[0].toUpperCase() + task.owner.slice(1)
  let raw: string
  try {
    raw = await generate([{ role: 'user', text: `Ticket: ${task.title}\nBranch: ${task.branch}\nYou may only change files under: ${task.claims.join(', ')}\nRequired files: ${task.acceptance.length ? task.acceptance.map(a => `${a.path} (must contain the word "${a.contains}")`).join('; ') : 'none'}` }], { system: SYSTEM, json: true, maxTokens: 2500 })
  } catch (e) { return { ok: false, reason: e instanceof HttpError ? `worker_unavailable: ${e.code}` : 'worker_unavailable' } }
  let parsed: { summary: string; files: CommitFile[] }
  try { parsed = parseFiles(raw) } catch { parsed = { summary: '', files: [] } }

  const base = sha256('base:' + task.branch).slice(0, 7)
  const head = sha256(base + JSON.stringify(parsed.files)).slice(0, 7)
  const now = new Date().toISOString()
  await store.putCommit({ task_id: task.task_id, base_sha: base, head_sha: head, files: parsed.files, summary: parsed.summary, created_at: now })
  const gate = runGate(parsed.files, task.claims, task.acceptance)
  const ev = [...gate.evidence, { check: 'verdict', ok: gate.readiness.state === 'ready', detail: gate.readiness.state === 'ready' ? 'Ready' : `${gate.readiness.state}: ${gate.readiness.reasons.join('; ')}` }]
  const moved = await store.patchTask(task.task_id, {
    status: 'handed_back', finished_at: now, head_sha: head, branch_head: head, checks_result: gate.checks,
    ready_state: gate.readiness.state, evidence: ev, agent_note: parsed.summary || null, pr_ref: `branch ${task.branch}`,
  }, { status: 'handed_over' })
  if (!moved) return { ok: true }
  await appendLedger(store, { who: `${owner}'s agent`, what: `Wrote a patch for "${task.title}" (${parsed.files.length} file${parsed.files.length === 1 ? '' : 's'}); gate: ${gate.readiness.state}`, allowed_by: owner, model: 'gemini', kind: 'agents' })
  return { ok: true }
}
