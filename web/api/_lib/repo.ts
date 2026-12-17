/**
 * A team may link any GitHub repo, once, with nobody approving it. What people type is turned into https://github.com/<owner>/<repo>.
 * Linking never checks that the repo exists or is public. The link is only a label: a real merge needs the team's own GitHub App
 * installation (githubapp.ts), never a shared server token.
 */
const OWNER = /^[A-Za-z0-9-]{1,39}$/
const REPO = /^[A-Za-z0-9._-]{1,100}$/
const REPO_URL = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})$/
const HELP = 'For example https://github.com/owner/repo or owner/repo.'

export type RepoInput = { ok: true; owner: string; repo: string; slug: string; url: string } | { ok: false; message: string }

/** Accepts https/http URLs (www., .git, trailing slash), git@github.com:owner/repo.git, ssh://git@github.com/owner/repo.git and owner/repo. */
export function parseRepoInput(v: unknown): RepoInput {
  const bad = (message: string): RepoInput => ({ ok: false, message })
  if (typeof v !== 'string' || !v.trim()) return bad(`Type the GitHub repo you work in. ${HELP}`)
  const s = v.trim()
  if (s.length > 300) return bad('That is too long to be a GitHub address.')
  if (/\s/.test(s)) return bad(`A GitHub address has no spaces. ${HELP}`)
  if (/[?#]/.test(s)) return bad(`Remove everything after the repo name (no ? or #). ${HELP}`)
  let rest: string
  const ssh = /^(?:ssh:\/\/)?git@github\.com[:/](.+)$/i.exec(s)
  const web = /^(?:https?:\/\/)?(?:www\.)?github\.com\/(.+)$/i.exec(s)
  if (ssh) rest = ssh[1]
  else if (web) rest = web[1]
  else if (/[:@]/.test(s) || /^[^/]*\.[^/]*\/[^/]+\/[^/]+/.test(s)) return bad(`That is not a GitHub address. Only github.com repos can be linked. ${HELP}`)
  else rest = s
  const parts = rest.replace(/\/+$/, '').split('/')
  if (parts.length !== 2 || !parts[0] || !parts[1]) return bad(`Use the owner and the repo name only, like owner/repo (no extra path such as /tree/main). ${HELP}`)
  const owner = parts[0], repo = parts[1].replace(/\.git$/i, '')
  if (!OWNER.test(owner)) return bad('The owner (the part before the slash) is 1 to 39 letters, numbers or hyphens.')
  if (!REPO.test(repo) || /^\.+$/.test(repo)) return bad('The repo name (the part after the slash) is up to 100 letters, numbers, dots, underscores or hyphens.')
  return { ok: true, owner, repo, slug: `${owner}/${repo}`, url: `https://github.com/${owner}/${repo}` }
}

/** Re-checks a stored link before it is used as a link or a merge target: exactly the normalised form, nothing else. */
export function parseRepoUrl(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 220) return null
  const m = REPO_URL.exec(v)
  if (!m || /^\.+$/.test(m[2])) return null
  return v
}
