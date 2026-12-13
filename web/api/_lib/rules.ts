import { claimsOverlap, normalizeClaim } from './claims.js'
import type { Task } from './types.js'

/** Demo exchange rate: 1 credit = 17 cents ($85 per 500 credits, from the Credits screen). */
export const CENTS_PER_CREDIT = 17

export type Refusal = { code: string; message: string; conflicts?: Array<{ task: string; with: string; owner: string }> }
const isCents = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0

/** Rule: refuse a handover if the cent budget is over the owner cap. Whole cents only. */
export function checkBudget(cap: { cap_cents: number; spent_cents: number }, requestedCapCents: unknown, estTotalCents: number): Refusal | null {
  if (!isCents(requestedCapCents)) return { code: 'bad_cap', message: 'The credit cap must be a whole number of cents, zero or more.' }
  if (requestedCapCents > cap.cap_cents) return { code: 'over_owner_cap', message: `Your cap of ${requestedCapCents}¢ is over the ${cap.cap_cents}¢ your owner limit allows.` }
  const left = cap.cap_cents - cap.spent_cents
  if (estTotalCents > requestedCapCents) return { code: 'over_budget', message: `These tasks are estimated at ${estTotalCents}¢, over the ${requestedCapCents}¢ cap you set.` }
  if (estTotalCents > left) return { code: 'over_owner_cap', message: `These tasks are estimated at ${estTotalCents}¢ but only ${left}¢ of your owner limit is left.` }
  return null
}

/** Rule: refuse if file claims overlap another owner's open claims. A claim ends when its task has an outcome. */
export function checkClaims(selected: Task[], all: Task[], owner: string): Refusal | null {
  const open = all.filter(t => t.owner !== owner && t.outcome === null && (t.status === 'handed_over' || t.status === 'handed_back'))
  const conflicts: NonNullable<Refusal['conflicts']> = []
  for (const t of selected) {
    for (const raw of t.claims) {
      const c = normalizeClaim(raw)
      if (!c) return { code: 'bad_claim', message: `"${t.title}" has a claim Hardy cannot read: ${raw}` }
      for (const o of open) for (const oc of o.claims) {
        const n = normalizeClaim(oc)
        if (n && claimsOverlap(c, n)) conflicts.push({ task: t.title, with: `${oc} (${o.title})`, owner: o.owner })
      }
    }
  }
  if (!conflicts.length) return null
  const first = conflicts[0]
  return { code: 'claims_overlap', message: `"${first.task}" overlaps ${first.owner}'s open work on ${first.with}. Hardy sequences it behind that task instead.`, conflicts }
}

/** Rule: only allowed branches may be handed over. "feat/*" style, "*" = one folder level. */
export function checkBranches(selected: Task[], pattern: string): Refusal | null {
  const re = new RegExp('^(' + pattern.split(',').map(p => p.trim()).filter(Boolean).map(p => p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')).join('|') + ')$')
  const bad = selected.find(t => !re.test(t.branch))
  return bad ? { code: 'branch_not_allowed', message: `"${bad.title}" is on ${bad.branch}, which is not in the allowed branches (${pattern}).` } : null
}

/**
 * Rule: nothing merges without an Approve tap, once, and only for the exact commit handed back.
 * This is the only check in front of the merge; handover and chat code never set merged_at.
 */
export function checkApprove(t: Task | null, approver: string, headSha: string): (Refusal & { status: number }) | null {
  if (!t) return { status: 404, code: 'not_found', message: 'That task does not exist.' }
  if (t.outcome !== null) return { status: 409, code: 'already_decided', message: `Already ${t.outcome}. Approve works once.` }
  if (t.status !== 'handed_back') return { status: 409, code: 'not_ready', message: 'This task has not been handed back yet.' }
  if (t.owner !== approver) return { status: 403, code: 'not_owner', message: `Only ${t.owner} can approve this.` }
  if (t.checks_result !== 'passed') return { status: 409, code: 'checks_not_passed', message: 'Checks have not passed, so there is nothing to approve.' }
  if (headSha !== t.head_sha) return { status: 409, code: 'stale_approval', message: 'You approved a different commit than the one handed back. Reload and look again.' }
  if (t.branch_head !== t.head_sha) return { status: 409, code: 'branch_changed', message: 'The branch changed since the handback. Nothing was merged. Ask for a new handback.' }
  return null
}
