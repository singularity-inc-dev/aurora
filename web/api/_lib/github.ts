import { HttpError } from './http.js'
import { asInstallation, fail, installationToken } from './githubapp.js'

/** "owner/repo" from a stored https://github.com/owner/repo link, or null. */
export const repoSlug = (url: string | null | undefined) => { const m = /^https:\/\/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/.exec(url ?? ''); return m ? `${m[1]}/${m[2]}` : null }

/**
 * Merge exactly `headSha` into the repo's default branch through the team's own GitHub App installation: check the branch still
 * points there, open (or reuse) a PR, squash-merge with the sha parameter. GitHub itself refuses the merge if the PR head differs,
 * and refuses it if branch protection is not satisfied: nothing here bypasses protection.
 */
export async function mergeBranch(installationId: string, slug: string, branch: string, headSha: string, title: string): Promise<{ pr: number; mergeSha: string }> {
  const [owner, name] = slug.split('/')
  const token = await installationToken(installationId, name)
  const gh = <T>(path: string, init?: RequestInit) => asInstallation<T>(token, `/repos/${slug}${path}`, init)
  const info = await gh<{ default_branch?: string }>('')
  if (info.status !== 200) fail('repo lookup', info.status)
  const base = info.body?.default_branch || 'main'
  const ref = await gh<{ object?: { sha?: string } }>(`/git/ref/heads/${branch.split('/').map(encodeURIComponent).join('/')}`)
  if (ref.status !== 200) fail('branch lookup', ref.status)
  if (ref.body?.object?.sha !== headSha) throw new HttpError(409, 'branch_moved', 'The branch on GitHub no longer points at the commit that was handed back. Nothing was merged.')
  let pr: number | null = null
  const open = await gh<Array<{ number: number }>>(`/pulls?state=open&head=${encodeURIComponent(owner + ':' + branch)}`)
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
