/**
 * The project's repo link is DISPLAY-ONLY. Nothing in this app calls GitHub with it, and no token is ever
 * paired with it: Approve reads GITHUB_REPO / GITHUB_TOKEN from the server's environment (github.ts), never this value.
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

/** The demo's example project. Shown read-only; it is a constant, not stored, and nothing may merge or push to it. */
export const DEMO_REPO = { project: 'Operon', url: 'https://github.com/hemanphadvas/operon-ai-procurement' } as const
