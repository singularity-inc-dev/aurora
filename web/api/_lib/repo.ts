/**
 * The project's repo link is shown to the team. Approve merges for real only when this link names the very same repo as the
 * server's GITHUB_REPO (github.ts): no token is ever paired with a repo a team typed in, and the link never picks the merge target.
 */
const REPO_URL = /^https:\/\/github\.com\/([A-Za-z0-9_.-]{1,100})\/([A-Za-z0-9_.-]{1,100})$/

/** Returns the URL exactly as given if it is https://github.com/<owner>/<repo>, else null. No trimming, no normalising. */
export function parseRepoUrl(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 220) return null
  const m = REPO_URL.exec(v)
  if (!m) return null
  if (/^\.+$/.test(m[1]) || /^\.+$/.test(m[2])) return null // "." and ".." are not names
  return v
}

