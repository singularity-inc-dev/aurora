import { HttpError } from './http.js'
import { asInstallation, fail, installationToken, reasonOf } from './githubapp.js'
import { outsideClaims } from './core/index.js'

/** "owner/repo" from a stored https://github.com/owner/repo link, or null. */
export const repoSlug = (url: string | null | undefined) => { const m = /^https:\/\/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/.exec(url ?? ''); return m ? `${m[1]}/${m[2]}` : null }

/**
 * Merge exactly `headSha` into the repo's default branch through the team's own GitHub App installation: check the branch still
 * points there, open (or reuse) a PR, squash-merge with the sha parameter. GitHub itself refuses the merge if the PR head differs,
 * and refuses it if branch protection is not satisfied: nothing here bypasses protection. Every refusal becomes one plain sentence;
 * where GitHub gives a reason (protection, conflict) that one line is shown, and nothing else from its answer.
 * Cases: app uninstalled / suspended / repo removed (disconnect), rate limit, moved branch, protection, conflict, already merged.
 */
export async function mergeBranch(installationId: string, slug: string, branch: string, headSha: string, title: string, method: 'squash' | 'merge' = 'squash', into: string | null = null): Promise<{ pr: number; mergeSha: string; already?: boolean }> {
  const [owner, name] = slug.split('/')
  const token = await installationToken(installationId, name)
  const gh = <T>(path: string, init?: RequestInit) => asInstallation<T>(token, `/repos/${slug}${path}`, init)
  const info = await gh<{ default_branch?: string }>('')
  if (info.status === 404 || info.status === 403 && !info.rateLimited) throw new HttpError(409, 'github_repo_removed', 'The Aurora GitHub App can no longer see this repo, so nothing was merged. An admin must connect GitHub again on the Team page.', { disconnect: true })
  if (info.status !== 200) fail('repo lookup', info.status, info)
  const base = into || info.body?.default_branch || 'main'
  const ref = await gh<{ object?: { sha?: string } }>(`/git/ref/heads/${branch.split('/').map(encodeURIComponent).join('/')}`)
  if (ref.status === 404) throw new HttpError(409, 'branch_gone', 'The branch is no longer on GitHub (deleted or renamed). Nothing was merged.')
  if (ref.status !== 200) fail('branch lookup', ref.status, ref)
  if (ref.body?.object?.sha !== headSha) throw new HttpError(409, 'branch_moved', 'The branch on GitHub no longer points at the commit that was handed back. Nothing was merged.')
  // A pull request for this branch may already exist: open (reuse it) or already merged (then there is nothing left to do).
  const known = await gh<Array<{ number: number; state: string; merged_at: string | null; merge_commit_sha?: string | null; head?: { sha?: string } }>>(`/pulls?state=all&head=${encodeURIComponent(owner + ':' + branch)}`)
  if (known.status !== 200) fail('pull request lookup', known.status, known)
  const merged = known.body.find(p => p.merged_at && p.head?.sha === headSha)
  if (merged) return { pr: merged.number, mergeSha: merged.merge_commit_sha ?? '', already: true }
  let pr: number | null = known.body.find(p => p.state === 'open')?.number ?? null
  if (pr === null) {
    const made = await gh<{ number?: number; errors?: Array<{ message?: string }>; message?: string }>('/pulls', { method: 'POST', body: JSON.stringify({ title: title.slice(0, 200), head: branch, base, body: 'Opened by Aurora after the owner tapped Approve.' }) })
    if (made.status === 422 && /no commits between/i.test(JSON.stringify(made.body))) throw new HttpError(409, 'nothing_to_merge', `Everything on this branch is already in ${base}. There is nothing to merge. Decline this task if it is finished.`)
    if (made.status !== 201 || !made.body?.number) fail('pull request', made.status, made)
    pr = made.body.number!
  }
  // Jobs use a merge commit, because a later job may already be built on this branch and a squash would make its history clash.
  // A repo that only allows squash merges still works: GitHub says 405 and the squash is tried once.
  const put = (how: string) => gh<{ merged?: boolean; sha?: string; message?: string }>(`/pulls/${pr}/merge`, { method: 'PUT', body: JSON.stringify({ merge_method: how, sha: headSha }) })
  let m = await put(method)
  if (method === 'merge' && m.status === 405 && /merge commits? (are|is) not allowed/i.test(reasonOf(m.body))) m = await put('squash')
  if (m.status === 200 && m.body?.merged) return { pr, mergeSha: m.body.sha ?? '' }
  if (m.status === 409) throw new HttpError(409, 'branch_moved', 'GitHub says the pull request head changed. Nothing was merged.')
  if (m.rateLimited) fail('merge', m.status, m)
  const why = reasonOf(m.body)
  if (m.status === 405 || m.status === 422) {
    // 405 covers both "not mergeable" (conflicts) and "branch protection not satisfied". Say which, with GitHub's own words.
    if (/conflict|not mergeable|dirty/i.test(why) && !/protect|required|review|status check/i.test(why)) throw new HttpError(409, 'merge_conflict', `This branch conflicts with ${base}, so GitHub cannot merge it${why ? ` (GitHub says: ${why})` : ''}. Nothing was merged. Fix the conflict on the branch, or decline.`)
    throw new HttpError(409, 'merge_blocked', `GitHub did not allow the merge${why ? `: ${why}` : ''}. Aurora does not bypass branch protection. Nothing was merged; meet the rule on GitHub, then approve again, or decline.`)
  }
  if (m.status === 403 || m.status === 404) throw new HttpError(409, 'merge_blocked', `GitHub did not allow the merge${why ? `: ${why}` : ''}. The App may be missing permission on this repo. Nothing was merged.`)
  fail('merge', m.status, m)
  throw new Error('unreachable')
}

/**
 * Looks at the finished commit on GitHub itself before it is merged. Until here every "tests pass" and every file name came from the helper on
 * someone's own computer; this is the one place where Aurora does not take that computer's word for it. Answers why it must not be merged, or null.
 * A question GitHub does not answer (no checks set up, or the App may not read them) is not held against the job.
 */
export async function seenOnGithub(installationId: string, slug: string, into: string | null, sha: string, claims: string[]): Promise<{ code: string; message: string } | null> {
  const token = await installationToken(installationId, slug.split('/')[1]), gh = <T>(path: string) => asInstallation<T>(token, `/repos/${slug}${path}`)
  const base = into || (await gh<{ default_branch?: string }>('')).body?.default_branch || 'main'
  const [diff, runs] = await Promise.all([gh<{ files?: Array<{ filename: string; previous_filename?: string }> }>(`/compare/${encodeURIComponent(base)}...${sha}`), gh<{ check_runs?: Array<{ name: string; conclusion: string | null }> }>(`/commits/${sha}/check-runs?filter=latest&per_page=100`)])
  const out = diff.status === 200 ? outsideClaims([...new Set((diff.body?.files ?? []).flatMap(f => (f.previous_filename ? [f.filename, f.previous_filename] : [f.filename])))], claims) : []
  if (out.length) return { code: 'outside_files', message: `GitHub shows changes outside this job: ${out.slice(0, 3).join(', ')}${out.length > 3 ? ` and ${out.length - 3} more` : ''}. Nothing was merged.` }
  const red = runs.status === 200 ? (runs.body?.check_runs ?? []).filter(r => r.conclusion === 'failure' || r.conclusion === 'timed_out').map(r => r.name) : []
  return red.length ? { code: 'checks_failed', message: `GitHub's own checks fail on this version: ${red.slice(0, 3).join(', ')}. Nothing was merged. Fix it on the branch, or run the check again on GitHub.` } : null
}
