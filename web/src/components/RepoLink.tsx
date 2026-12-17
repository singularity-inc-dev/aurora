import { useEffect, useState } from 'react'
import { api } from '../api'
import { useSession } from '../auth'
import { parseRepoUrl } from '../../api/_lib/repo'
import { CHANGED_EVENT } from '../onboarding'

export type GithubState = { appOn: boolean; connected: boolean }
export type RepoInfo = { repoUrl: string | null; github: GithubState }
/** Reads the team's repo link. Failure or no link = null. Reloads when setup changes something. */
export function useRepo(reload = 0): RepoInfo | null {
  const s = useSession()
  const [info, setInfo] = useState<RepoInfo | null>(null), [bump, setBump] = useState(0)
  useEffect(() => { const h = () => setBump(b => b + 1); window.addEventListener(CHANGED_EVENT, h); return () => window.removeEventListener(CHANGED_EVENT, h) }, [])
  useEffect(() => { let on = true; if (!s) { setInfo(null); return } api<RepoInfo>('/team').then(r => { if (on) setInfo(r.ok ? { repoUrl: r.data.repoUrl, github: r.data.github ?? { appOn: false, connected: false } } : null) }); return () => { on = false } }, [s?.token, reload, bump]) // eslint-disable-line react-hooks/exhaustive-deps
  return info
}

/** A link to the repo. It re-checks the address before rendering, so a bad stored value is never turned into a link. */
export function RepoLink({ info, compact }: { info: RepoInfo | null; compact?: boolean }) {
  const url = info?.repoUrl ? parseRepoUrl(info.repoUrl) : null
  if (!info || !url) return null
  return <a className="pill" title={url} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Project repo ${url.slice('https://github.com/'.length)} (opens in a new tab)`}>{compact ? url.slice(url.lastIndexOf('/') + 1) : url.slice('https://'.length)} ↗</a>
}
