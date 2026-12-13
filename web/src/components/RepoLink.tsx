import { useEffect, useState } from 'react'
import { api } from '../api'
import { useSession } from '../auth'
import { DEMO_REPO, parseRepoUrl } from '../../api/_lib/repo'

export type RepoInfo = { repoUrl: string | null; repoDemo: boolean; repoProject?: string }
/** Reads the team's repo link (display-only). Failure or no link = null: the header just shows nothing. */
export function useRepo(reload = 0): RepoInfo | null {
  const s = useSession()
  const [info, setInfo] = useState<RepoInfo | null>(null)
  useEffect(() => { let on = true; api<RepoInfo>('/team').then(r => { if (on) setInfo(r.ok ? r.data : s?.demo ? { repoUrl: DEMO_REPO.url, repoDemo: true, repoProject: DEMO_REPO.project } : null) }); return () => { on = false } }, [s?.token, reload])
  return info
}

/** A link to the repo. It re-checks the address before rendering, so a bad stored value is never turned into a link. */
export function RepoLink({ info, compact }: { info: RepoInfo | null; compact?: boolean }) {
  const url = info?.repoUrl ? parseRepoUrl(info.repoUrl) : null
  if (!info || !url) return null
  return (<>
    <a className="pill" title={url} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Project repo ${url.slice('https://github.com/'.length)} (opens in a new tab)`}>{compact ? url.slice(url.lastIndexOf('/') + 1) : url.slice('https://'.length)} ↗</a>
    {info.repoDemo && !compact && <span className="cap">Demo’s example project{info.repoProject ? `: ${info.repoProject}` : ''}. Read-only; Aurora never merges or pushes to it.</span>}
  </>)
}
