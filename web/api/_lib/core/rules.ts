// GENERATED COPY of packages/hardy-core/src. Do not edit here; edit the package and run `pnpm sync-core`.
import { classify, type Area, type PlanTask } from './planCheck.js'
import { normalizeClaim } from './claims.js'

/** Exchange rate: 1 credit = 2 cents, the price of the credit pack that is on sale (500 credits for $10, see billing/stripe.ts). */
export const CENTS_PER_CREDIT = 2

export type Refusal = { code: string; message: string; conflicts?: Array<{ task: string; with: string; owner: string; keeper: string; keeperOwner: string; reason: 'area_owner' | 'earlier_claim' }> }
const isCents = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0

/** Minimal task shape the rules need. The app's Task satisfies it. */
export interface TaskLike {
  task_id: string; owner: string; title: string; branch: string; claims: string[]
  status: 'proposed' | 'handed_over' | 'handed_back'
  outcome: string | null
  claimed_at: number          // ms; when the claim was opened
  checks_result: 'passed' | 'failed' | 'not-tested' | null
  head_sha: string | null; branch_head: string | null
  /** Hardy's verdict on the handback; absent or null on older rows. Only 'ready' can be approved. */
  ready_state?: 'ready' | 'blocked' | 'failed' | null
}

/** Rule: refuse a handover if the cent budget is over the owner cap. Whole cents only. */
export function checkBudget(cap: { cap_cents: number; spent_cents: number }, requestedCapCents: unknown, estTotalCents: number): Refusal | null {
  if (!isCents(requestedCapCents)) return { code: 'bad_cap', message: 'The credit cap must be a whole number of cents, zero or more.' }
  if (requestedCapCents > cap.cap_cents) return { code: 'over_owner_cap', message: `Your cap of ${requestedCapCents}¢ is over the ${cap.cap_cents}¢ your owner limit allows.` }
  const left = cap.cap_cents - cap.spent_cents
  if (estTotalCents > requestedCapCents) return { code: 'over_budget', message: `These tasks are estimated at ${estTotalCents}¢, over the ${requestedCapCents}¢ cap you set.` }
  if (estTotalCents > left) return { code: 'over_owner_cap', message: `These tasks are estimated at ${estTotalCents}¢ but only ${left}¢ of your owner limit is left.` }
  return null
}

/**
 * Pure compare-and-swap step for the cap: the new spent value, or null if it would pass the cap.
 * Stores apply it as UPDATE ... SET spent = new WHERE spent = old, so two handovers cannot both fit.
 */
export function reserveStep(cap: { cap_cents: number; spent_cents: number }, cents: number): number | null {
  if (!Number.isInteger(cents) || cents < 0) return null
  const next = cap.spent_cents + cents
  return next > cap.cap_cents ? null : next
}

/**
 * Rule: refuse if file claims overlap another owner's open claims, and name the keeper.
 * Keeper rule (12.4): the area owner keeps it, otherwise the earlier open claim. `now` is when the new claim is made.
 */
export function checkClaims(selected: TaskLike[], all: TaskLike[], owner: string, areas: Area[] = [], now = Date.now()): Refusal | null {
  const open = all.filter(t => t.owner !== owner && t.outcome === null && (t.status === 'handed_over' || t.status === 'handed_back'))
  const toPlan = (t: TaskLike, claimedAt: number): PlanTask => ({ id: t.task_id, owner: t.owner, title: t.title, writes: t.claims, reads: [], claimedAt })
  const conflicts: NonNullable<Refusal['conflicts']> = []
  for (const t of selected) {
    for (const raw of t.claims) if (!normalizeClaim(raw)) return { code: 'bad_claim', message: `"${t.title}" has a claim Hardy cannot read: ${raw}` }
    for (const o of open) {
      const p = classify(toPlan(t, now), toPlan(o, o.claimed_at), areas)
      if (p.verdict !== 'block' || !p.keep) continue
      const keeperTask = p.keep.keeper === t.task_id ? t : o
      conflicts.push({ task: t.title, with: `${p.on} (${o.title})`, owner: o.owner, keeper: keeperTask.title, keeperOwner: keeperTask.owner, reason: p.keep.reason })
    }
  }
  if (!conflicts.length) return null
  const c = conflicts[0]
  const why = c.reason === 'area_owner' ? `${cap(c.keeperOwner)} owns that area` : `${cap(c.keeperOwner)} claimed it first`
  return { code: 'claims_overlap', message: `"${c.task}" overlaps ${cap(c.owner)}'s open work on ${c.with}. ${cap(c.keeperOwner)} keeps it (${why}), so "${c.keeper}" goes first and yours waits.`, conflicts }
}
const cap = (s: string) => s.replace(/(^|[ '’.])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())

/** Rule: only allowed branches may be handed over. "feat/*" style. */
export function checkBranches(selected: TaskLike[], pattern: string): Refusal | null {
  const re = new RegExp('^(' + pattern.split(',').map(p => p.trim()).filter(Boolean).map(p => p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')).join('|') + ')$')
  const bad = selected.find(t => !re.test(t.branch))
  return bad ? { code: 'branch_not_allowed', message: `"${bad.title}" is on ${bad.branch}, which is not in the allowed branches (${pattern}).` } : null
}

/**
 * Rule: nothing merges without an Approve tap, once, by the owner, and only for the exact commit handed back.
 * This is the only check in front of the merge.
 */
export function checkApprove(t: TaskLike | null, approver: string, headSha: string): (Refusal & { status: number }) | null {
  if (!t) return { status: 404, code: 'not_found', message: 'That task does not exist.' }
  if (t.outcome !== null) return { status: 409, code: 'already_decided', message: `Already ${t.outcome}. Approve works once.` }
  if (t.status !== 'handed_back') return { status: 409, code: 'not_ready', message: 'This task has not been handed back yet.' }
  if (t.owner !== approver) return { status: 403, code: 'not_owner', message: `Only ${t.owner} can approve this.` }
  if (t.ready_state && t.ready_state !== 'ready') return { status: 409, code: 'not_ready_state', message: `Hardy marked this ${t.ready_state}, so there is nothing to approve. You can decline it.` }
  if (t.checks_result !== 'passed') return { status: 409, code: 'checks_not_passed', message: 'Checks have not passed, so there is nothing to approve.' }
  if (headSha !== t.head_sha) return { status: 409, code: 'stale_approval', message: 'You approved a different commit than the one handed back. Reload and look again.' }
  if (t.branch_head !== t.head_sha) return { status: 409, code: 'branch_changed', message: 'The branch changed since the handback. Nothing was merged. Ask for a new handback.' }
  return null
}
