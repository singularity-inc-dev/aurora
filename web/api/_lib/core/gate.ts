// GENERATED COPY of packages/hardy-core/src. Do not edit here; edit the package and run `pnpm sync-core`.
import { normalizeClaim } from './claims.js'
import { MAX_CHANGED_LINES, outsideClaims, readiness, type ChecksResult, type Readiness } from './ready.js'

/** The checks gate (dossier section 2 step 8), run on a commit's files only. Static checks: no generated code is executed. */
export interface CommitFile { path: string; content: string }
export interface Acceptance { path: string; contains: string }
export interface EvidenceItem { check: string; ok: boolean | null; detail: string }
export interface GateResult { checks: ChecksResult; changedFiles: string[]; changedLines: number; evidence: EvidenceItem[]; readiness: Readiness }

const SECRET_RULES: Array<[string, RegExp]> = [
  ['google-api-key', /AIza[0-9A-Za-z_-]{30,}/], ['openai-style-key', /\bsk-[A-Za-z0-9]{20,}/], ['aws-access-key', /\bAKIA[0-9A-Z]{16}\b/],
  ['private-key-block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/], ['assigned-secret', /(api[_-]?key|secret|token|password)\s*[:=]\s*['"][^'"\s]{12,}['"]/i],
]
/** Reports file and rule name only. Matched text is never copied into evidence. */
export function scanSecrets(files: CommitFile[]): Array<{ path: string; rule: string }> {
  const hits: Array<{ path: string; rule: string }> = []
  for (const f of files) for (const [rule, re] of SECRET_RULES) if (re.test(f.content)) hits.push({ path: f.path, rule })
  return hits
}

export function runGate(files: CommitFile[], claims: string[], acceptance: Acceptance[]): GateResult {
  const paths = files.map(f => normalizeClaim(f.path)).filter((p): p is string => !!p)
  const badPaths = files.length - paths.length
  const lines = files.reduce((n, f) => n + f.content.split('\n').length, 0)
  const outside = outsideClaims(paths, claims)
  const secrets = scanSecrets(files)
  const ev: EvidenceItem[] = []
  ev.push({ check: 'changes', ok: paths.length > 0 && badPaths === 0, detail: badPaths ? `${badPaths} file path(s) not allowed` : `${paths.length} file(s), ${lines} line(s)` })
  ev.push({ check: 'scope', ok: outside.length === 0, detail: outside.length ? `outside the note's files: ${outside.slice(0, 5).join(', ')}` : 'all files inside the note\'s files' })
  ev.push({ check: 'size', ok: lines <= MAX_CHANGED_LINES, detail: `${lines} of ${MAX_CHANGED_LINES} lines` })
  ev.push({ check: 'secret scan', ok: secrets.length === 0, detail: secrets.length ? secrets.map(s => `${s.rule} in ${s.path}`).join('; ') : 'nothing found' })
  const accFail = acceptance.filter(a => !files.some(f => normalizeClaim(f.path) === normalizeClaim(a.path) && f.content.toLowerCase().includes(a.contains.toLowerCase())))
  ev.push(acceptance.length === 0
    ? { check: 'acceptance', ok: null, detail: 'no acceptance checks set: NOT TESTED' }
    : { check: 'acceptance', ok: accFail.length === 0, detail: accFail.length ? `missing: ${accFail.map(a => `${a.path} should contain "${a.contains}"`).join('; ')}` : `${acceptance.length} static check(s) met (no code was run)` })
  const hardFail = ev.some(e => e.ok === false)
  const checks: ChecksResult = hardFail ? 'failed' : acceptance.length === 0 ? 'not-tested' : 'passed'
  const r = readiness({ checks, changedFiles: paths, claims, changedLines: lines })
  return { checks, changedFiles: paths, changedLines: lines, evidence: ev, readiness: r }
}
