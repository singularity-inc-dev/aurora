import { useEffect, useState } from 'react'
import { api } from './api'
import { useSession } from './auth'
import { CHANGED_EVENT } from './onboarding'

const KEY = 'aurora-gh-return'
/**
 * GitHub sends the browser back to the site root with ?installation_id=...&state=... after the App is installed.
 * This runs once at start-up: it keeps those two values for this tab only, and cleans the address bar so they are never
 * bookmarked or shared. The server does all the checking; nothing here is trusted.
 */
export function captureGithubReturn() {
  try {
    const q = new URLSearchParams(location.search), id = q.get('installation_id'), state = q.get('state')
    if (!id || !state) return
    sessionStorage.setItem(KEY, JSON.stringify({ installationId: id, state }))
    history.replaceState(null, '', location.pathname + '#/team')
  } catch { /* storage blocked: the person just starts the connection again */ }
}

export type ReturnResult = { kind: 'ok' | 'err'; text: string } | null
/** Finishes the connection once the admin is signed in: one call to the server, then the result is shown. */
export function useGithubReturn(): [ReturnResult, () => void] {
  const s = useSession()
  const [result, setResult] = useState<ReturnResult>(null)
  useEffect(() => {
    if (!s) return
    let raw: string | null = null
    try { raw = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY) } catch { /* ignore */ }
    if (!raw) return
    let pending: { installationId: string; state: string }
    try { pending = JSON.parse(raw) } catch { return }
    api<{ slug: string }>('/team/github-return', { method: 'POST', body: pending }).then(r => {
      if (r.ok) { setResult({ kind: 'ok', text: `GitHub connected: Approve now merges for real into ${r.data.slug}.` }); window.dispatchEvent(new Event(CHANGED_EVENT)) }
      else setResult({ kind: 'err', text: r.down ? 'The server could not be reached, so GitHub was not connected. Press "Connect GitHub for real merges" to try again.' : r.message })
    })
  }, [s?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  return [result, () => setResult(null)]
}
