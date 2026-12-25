import { decideTick, type EvidenceItem, type TickAction } from './core/index.js'
import { appendLedger } from './ledger.js'
import type { Store } from './store.js'
import { projectOf, type Run } from './types.js'
import { adapterFor, workStep, workerStepCents } from './worker.js'

const cap = (s: string) => s.replace(/(^|[ '’.])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
export interface TickReport { checked: number; actions: Array<{ task: string; project: string; action: string; rule: number }>; workerCalls: number }

/**
 * Runs Hardy's pure tick over every open run. Every state change is a compare-and-swap on the run's state
 * (UPDATE ... WHERE state = 'running'), so two ticks at once, or a tick and an Approve, cannot both win.
 * At most one worker (Gemini) step per call keeps one tick inside the function time limit.
 */
export async function runTick(store: Store, now = Date.now()): Promise<TickReport> {
  const report: TickReport = { checked: 0, actions: [], workerCalls: 0 }
  const all = (await store.runs()).filter(r => !r.note_id.startsWith('j-')) // jobs have their own limits: see tickJobs
  const spentByNote = new Map<string, number>()
  for (const r of all) spentByNote.set(r.note_id, (spentByNote.get(r.note_id) ?? 0) + r.task_spent_cents)

  for (const r0 of all.filter(r => r.state === 'running')) {
    report.checked++
    let run: Run = r0
    let d = decide(run, spentByNote.get(run.note_id) ?? 0, now)

    if (d.action === 'continue' && adapterFor(run).id === 'gemini' && run.step_count === 0 && report.workerCalls === 0) {
      const cost = workerStepCents()
      // Check the spend BEFORE paying for the step: a step that would pass a cap is never started.
      if ((spentByNote.get(run.note_id) ?? 0) + cost > run.handover_cap_cents) d = { action: 'stop_cap', rule: 3 }
      else if (run.task_spent_cents + cost > run.task_cap_cents) d = { action: 'block_task', rule: 4, reason: 'task_cents' }
      else {
        // Claim the step: only one tick can move step_count 0 -> 1.
        const claimed = await store.patchRun(run.task_id, { step_count: 1, last_step_at: new Date(now).toISOString() }, { state: 'running', step_count: 0 })
        if (claimed) {
          report.workerCalls++
          const task = await store.task(run.task_id)
          if (task && task.status === 'handed_over') {
            const out = await workStep(store, claimed, task)
            if (out.ok) {
              const done = await store.patchRun(run.task_id, { ticket_done: true, task_spent_cents: claimed.task_spent_cents + cost }, { state: 'running' })
              if (done) { run = done; spentByNote.set(run.note_id, (spentByNote.get(run.note_id) ?? 0) + cost) }
            } else {
              const b = await store.patchRun(run.task_id, { blocked_reason: out.reason }, { state: 'running' })
              if (b) run = b
            }
            d = decide(run, spentByNote.get(run.note_id) ?? 0, now)
          }
        }
      }
    }
    if (d.action !== 'continue') { report.actions.push({ task: run.task_id, project: projectOf(run), action: d.action, rule: d.rule }); await apply(store, run, d, all, now) }
  }
  return report
}

function decide(run: Run, handoverSpent: number, now: number): TickAction {
  return decideTick({
    now, ticketDone: run.ticket_done, windowEnd: Date.parse(run.window_end),
    handoverCapCents: run.handover_cap_cents, handoverSpentCents: handoverSpent,
    taskCapCents: run.task_cap_cents, taskSpentCents: run.task_spent_cents, blockedReason: run.blocked_reason,
    taskStartedAt: Date.parse(run.started_at), taskMinutes: run.task_minutes,
    lastStepAt: Date.parse(run.last_step_at), stepTimeoutMinutes: run.step_timeout_minutes,
    retries: run.retries, maxRetries: run.max_retries, externalAgent: run.worker === 'agent',
  })
}

async function closeTask(store: Store, run: Run, state: 'blocked' | 'failed', why: string, nowIso: string) {
  const ev: EvidenceItem[] = [{ check: 'run', ok: false, detail: why }]
  // Only a task still in work moves: a task already handed back keeps its own evidence.
  await store.patchTask(run.task_id, { status: 'handed_back', finished_at: nowIso, ready_state: state, evidence: ev, checks_result: state === 'failed' ? 'failed' : 'not-tested' }, { status: 'handed_over' })
}

async function apply(store: Store, run: Run, d: Exclude<TickAction, { action: 'continue' }>, all: Run[], now: number) {
  const nowIso = new Date(now).toISOString(), who = `${cap(run.owner)}'s agent`
  const task = await store.task(run.task_id); const title = task?.title ?? run.task_id
  switch (d.action) {
    case 'handback': {
      if (await store.patchRun(run.task_id, { state: 'handed_back' }, { state: 'running' }))
        await appendLedger(store, { who: 'Hardy', what: `Handed back "${title}": ${task?.ready_state ?? 'ready'}`, allowed_by: cap(run.owner), model: 'none', kind: 'handovers', project_id: projectOf(run) })
      return
    }
    case 'stop_window': case 'stop_cap': {
      const why = d.action === 'stop_cap' ? 'Stopped: the handover credit cap was reached' : 'Stopped: the handover window ended'
      let stopped = 0
      for (const r of all.filter(x => x.note_id === run.note_id)) {
        if (await store.patchRun(r.task_id, { state: 'stopped' }, { state: 'running' })) { stopped++; await closeTask(store, r, 'blocked', why, nowIso) }
      }
      if (stopped) await appendLedger(store, { who: 'Hardy', what: d.action === 'stop_cap' ? `Stopped ${cap(run.owner)}'s handover and paused the agent: credit cap reached` : `Ended ${cap(run.owner)}'s handover: window over`, allowed_by: 'Team rule', model: 'none', kind: 'blocked', project_id: projectOf(run) })
      return
    }
    case 'block_task': {
      const why = d.reason === 'task_cents' ? 'Blocked: the task budget was used up' : `Blocked: ${d.detail ?? 'the agent reported it is blocked'}`
      if (await store.patchRun(run.task_id, { state: 'blocked' }, { state: 'running' })) { await closeTask(store, run, 'blocked', why, nowIso); await appendLedger(store, { who: 'Hardy', what: `${why.replace('Blocked: ', 'Blocked "' + title + '": ')}`, allowed_by: 'Team rule', model: 'none', kind: 'blocked', project_id: projectOf(run) }) }
      return
    }
    case 'fail_task': {
      const why = d.reason === 'task_minutes' ? 'Failed: the time limit passed' : 'Failed: a step got stuck and the retry did not help'
      if (await store.patchRun(run.task_id, { state: 'failed' }, { state: 'running' })) { await closeTask(store, run, 'failed', why, nowIso); await appendLedger(store, { who: 'Hardy', what: `${why.replace('Failed: ', `Failed "${title}": `)}`, allowed_by: 'Team rule', model: 'none', kind: 'blocked', project_id: projectOf(run) }) }
      return
    }
    case 'stop_idle': {
      // The agent on the owner's machine went quiet: stop the task. The task comes back Blocked, labelled.
      if (await store.patchRun(run.task_id, { state: 'stopped' }, { state: 'running' })) {
        await closeTask(store, run, 'blocked', 'stopped: agent idle (no heartbeat within the step timeout)', nowIso)
        await appendLedger(store, { who: 'Hardy', what: `Stopped "${title}": agent idle`, allowed_by: 'Team rule', model: 'none', kind: 'blocked', project_id: projectOf(run) })
      }
      return
    }
    case 'retry_step': {
      if (await store.patchRun(run.task_id, { retries: run.retries + 1, last_step_at: nowIso, step_count: 0 }, { state: 'running' }))
        await appendLedger(store, { who: 'Hardy', what: `Retried a stuck step on "${title}"`, allowed_by: 'Team rule', model: 'none', kind: 'agents', project_id: projectOf(run) })
      void who
      return
    }
  }
}
