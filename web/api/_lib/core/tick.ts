// GENERATED COPY of packages/hardy-core/src. Do not edit here; edit the package and run `pnpm sync-core`.
/**
 * Handover tick (dossier 5.1 order, as given in the brief): one pure decision per running task.
 * The caller reads the run, passes `now`, applies the answer with compare-and-swap, and writes the ledger.
 * Rules are checked in this order and the first that applies wins:
 *   1 ticket done   2 window over   3 handover cap   4 task cents   5 blocked   6 task minutes   7 step timeout
 */
export interface TickInput {
  now: number
  ticketDone: boolean
  windowEnd: number
  handoverCapCents: number; handoverSpentCents: number
  taskCapCents: number; taskSpentCents: number
  blockedReason: string | null
  taskStartedAt: number; taskMinutes: number
  lastStepAt: number; stepTimeoutMinutes: number
  retries: number; maxRetries: number
  /** An agent on the owner's own machine: no retry is possible from here, so silence means stopped. */
  externalAgent?: boolean
}
export type TickAction =
  | { action: 'handback'; rule: 1 }
  | { action: 'stop_window'; rule: 2 }          // end the run, tasks come back as Blocked
  | { action: 'stop_cap'; rule: 3 }             // end the whole handover, pause the agent
  | { action: 'block_task'; rule: 4 | 5; reason: 'task_cents' | 'blocked'; detail?: string }
  | { action: 'fail_task'; rule: 6 | 7; reason: 'task_minutes' | 'step_timeout' }
  | { action: 'retry_step'; rule: 7 }
  | { action: 'stop_idle'; rule: 7 }             // external agent sent no heartbeat past the step timeout
  | { action: 'continue'; rule: 0 }

const MIN = 60_000
export function decideTick(i: TickInput): TickAction {
  if (i.ticketDone) return { action: 'handback', rule: 1 }
  if (i.now >= i.windowEnd) return { action: 'stop_window', rule: 2 }
  if (i.handoverSpentCents >= i.handoverCapCents) return { action: 'stop_cap', rule: 3 }
  if (i.taskSpentCents >= i.taskCapCents) return { action: 'block_task', rule: 4, reason: 'task_cents' }
  if (i.blockedReason) return { action: 'block_task', rule: 5, reason: 'blocked', detail: i.blockedReason }
  if (i.now - i.taskStartedAt >= i.taskMinutes * MIN) return { action: 'fail_task', rule: 6, reason: 'task_minutes' }
  if (i.now - i.lastStepAt >= i.stepTimeoutMinutes * MIN) return i.externalAgent ? { action: 'stop_idle', rule: 7 } : i.retries < i.maxRetries ? { action: 'retry_step', rule: 7 } : { action: 'fail_task', rule: 7, reason: 'step_timeout' }
  return { action: 'continue', rule: 0 }
}
