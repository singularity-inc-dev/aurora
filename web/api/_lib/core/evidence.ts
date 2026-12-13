// GENERATED COPY of packages/hardy-core/src. Do not edit here; edit the package and run `pnpm sync-core`.
/**
 * Evidence rule (dossier 12.7), as read from the brief: Hardy recommends a version only when the evidence is clear.
 *
 *   PA, PB = tests version A / version B passes on its own.
 *   PC     = tests the combined (A and B merged) version passes.
 *   SB     = the tests B was written to satisfy (B's own specification tests), SA likewise for A.
 *
 * Recommend A iff SB ⊆ PA (A also keeps everything B was built for) and PC ⊂ PA strictly (merging both loses
 * something A keeps, so combining is worse than choosing A). Symmetric for B. If both or neither hold, or
 * the evidence is missing, the answer is "owner decision". The recommendation never merges anything.
 *
 * ASSUMPTION: the dossier section was not available when this was written; the meaning of SB, PA, PC above is an
 * interpretation. Change it here, in one place, with the tests in tests/evidence.test.ts.
 */
export interface VersionEvidence { id: string; passed: ReadonlySet<string> | readonly string[]; spec: ReadonlySet<string> | readonly string[] }
export interface Matrix { tests: string[]; rows: Array<{ test: string; a: boolean; b: boolean; combined: boolean }> }
export type Recommendation =
  | { kind: 'recommend'; pick: 'A' | 'B'; reason: string }
  | { kind: 'owner_decision'; reason: string }

const S = (x: ReadonlySet<string> | readonly string[]) => new Set(x)
const subset = (x: Set<string>, y: Set<string>) => [...x].every(v => y.has(v))
const strict = (x: Set<string>, y: Set<string>) => subset(x, y) && x.size < y.size

export function recommend(a: VersionEvidence | null, b: VersionEvidence | null, combinedPassed: ReadonlySet<string> | readonly string[] | null): Recommendation {
  if (!a || !b || !combinedPassed) return { kind: 'owner_decision', reason: 'Evidence is missing, so Hardy does not recommend.' }
  const PA = S(a.passed), PB = S(b.passed), PC = S(combinedPassed)
  const aWins = subset(S(b.spec), PA) && strict(PC, PA)
  const bWins = subset(S(a.spec), PB) && strict(PC, PB)
  if (aWins && !bWins) return { kind: 'recommend', pick: 'A', reason: 'Version A passes every test B was written for, and merging both passes fewer tests than A alone.' }
  if (bWins && !aWins) return { kind: 'recommend', pick: 'B', reason: 'Version B passes every test A was written for, and merging both passes fewer tests than B alone.' }
  if (aWins && bWins) return { kind: 'owner_decision', reason: 'Both versions satisfy the rule, so neither clearly wins.' }
  return { kind: 'owner_decision', reason: 'The evidence does not show one clear winner.' }
}

export function matrix(a: VersionEvidence, b: VersionEvidence, combined: ReadonlySet<string> | readonly string[]): Matrix {
  const PA = S(a.passed), PB = S(b.passed), PC = S(combined)
  const tests = [...new Set([...PA, ...PB, ...PC, ...S(a.spec), ...S(b.spec)])].sort()
  return { tests, rows: tests.map(t => ({ test: t, a: PA.has(t), b: PB.has(t), combined: PC.has(t) })) }
}
