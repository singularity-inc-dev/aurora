// GENERATED COPY of packages/hardy-core/src. Do not edit here; edit the package and run `pnpm sync-core`.
import { covers, normalizeClaim } from './claims.js'

export const MAX_CHANGED_LINES = 400
export type ChecksResult = 'passed' | 'failed' | 'not-tested'
export interface Gate {
  checks: ChecksResult | null
  changedFiles: string[]
  claims: string[]
  changedLines: number
}
export type Readiness = { state: 'ready' } | { state: 'blocked' | 'failed'; reasons: string[] }

/** Files the note did not allow. A claim covers everything below it. */
export function outsideClaims(changedFiles: string[], claims: string[]): string[] {
  const cs = claims.map(normalizeClaim).filter((c): c is string => !!c)
  return changedFiles.filter(f => !cs.some(c => covers(c, f)))
}

/**
 * Ready rule. Only a real "passed" can be Ready: NOT TESTED is never "passed", no changes is never Ready,
 * and files outside the note's claims fail the gate.
 * failed  = the gate says no (checks failed, files outside claims, too large, no changes)
 * blocked = a human must look (not tested, no result yet)
 */
export function readiness(g: Gate): Readiness {
  const failed: string[] = []
  if (g.changedFiles.length === 0) failed.push('no_changes')
  const out = outsideClaims(g.changedFiles, g.claims)
  if (out.length) failed.push(`outside_claims: ${out.slice(0, 5).join(', ')}`)
  if (g.changedLines > MAX_CHANGED_LINES) failed.push(`too_large: ${g.changedLines} lines (limit ${MAX_CHANGED_LINES})`)
  if (g.checks === 'failed') failed.push('checks_failed')
  if (failed.length) return { state: 'failed', reasons: failed }
  if (g.checks !== 'passed') return { state: 'blocked', reasons: [g.checks === 'not-tested' ? 'not_tested' : 'no_checks_result'] }
  return { state: 'ready' }
}
