import { HttpError } from './http.js'
import { DEMO } from './types.js'

/** Real Approve needs both variables. Without them Approve is ledger-only, as before. */
export const githubOn = () => !!(process.env.GITHUB_TOKEN?.trim() && /^[\w.-]+\/[\w.-]+$/.test(process.env.GITHUB_REPO?.trim() ?? ''))

async function gh<T>(path: string, init: RequestInit = {}): Promise<{ status: number; body: T }> {
  const repo = process.env.GITHUB_REPO!.trim()
  const r = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    ...init, signal: AbortSignal.timeout(9000),
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN!.trim()}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'content-type': 'application/json', 'user-agent': 'aurora-hardy' },
  })
  let body: unknown = null
  try { body = await r.json() } catch { /* empty body */ }
  return { status: r.status, body: body as T }
}
// Errors name the step and the HTTP status only: never the response body, never the token.
const fail = (step: string, status: number): never => { throw new HttpError(502, 'github', `GitHub refused the ${step} (HTTP ${status}). Nothing was merged.`) }

/**
 * Merge exactly `headSha`: check the branch still points there, open (or reuse) a PR, squash-merge with the sha parameter.
 * GitHub itself refuses the merge if the PR head differs from `headSha`, so a push after the check still cannot slip in.
 */
export async function mergeBranch(projectId: string, branch: string, headSha: string, title: string): Promise<{ pr: number; mergeSha: string }> {
  // Last line of defence: the demo team can never reach GitHub, whatever calls this and whatever is configured.
  if (projectId === DEMO) throw new HttpError(403, 'demo_no_merge', 'The demo team never merges to GitHub.')
  const repo = process.env.GITHUB_REPO!.trim(), base = process.env.GITHUB_BASE?.trim() || 'main'
  const ref = await gh<{ object?: { sha?: string } }>(`/git/ref/heads/${branch.split('/').map(encodeURIComponent).join('/')}`)
  if (ref.status !== 200) fail('branch lookup', ref.status)
  if (ref.body?.object?.sha !== headSha) throw new HttpError(409, 'branch_moved', 'The branch on GitHub no longer points at the commit that was handed back. Nothing was merged.')
  let pr: number | null = null
  const open = await gh<Array<{ number: number }>>(`/pulls?state=open&head=${encodeURIComponent(repo.split('/')[0] + ':' + branch)}`)
  if (open.status === 200 && open.body.length) pr = open.body[0].number
  if (pr === null) {
    const made = await gh<{ number?: number }>('/pulls', { method: 'POST', body: JSON.stringify({ title: title.slice(0, 200), head: branch, base, body: 'Opened by Aurora after the owner tapped Approve.' }) })
    if (made.status !== 201 || !made.body?.number) fail('pull request', made.status)
    pr = made.body.number!
  }
  const m = await gh<{ merged?: boolean; sha?: string }>(`/pulls/${pr}/merge`, { method: 'PUT', body: JSON.stringify({ merge_method: 'squash', sha: headSha }) })
  if (m.status === 409) throw new HttpError(409, 'branch_moved', 'GitHub says the pull request head changed. Nothing was merged.')
  if (m.status !== 200 || !m.body?.merged) fail('merge', m.status)
  return { pr, mergeSha: m.body.sha ?? '' }
}
