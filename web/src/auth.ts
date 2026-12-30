import { useSyncExternalStore } from 'react'

export type Session = { token: string; name: string; owner: string; role: 'admin' | 'member'; projectId: string; project: string } | null
type Listener = () => void
const KEY = 'aurora-session-v2' // a new key: a session saved by an older version is simply not read
let session: Session = null
try {
  const saved = JSON.parse(sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY) ?? 'null')
  session = saved && typeof saved.token === 'string' && saved.token ? saved : null
  sessionStorage.removeItem('aurora-session')
} catch { session = null }
const listeners = new Set<Listener>()
const emit = () => listeners.forEach(l => l())

const STAY = 'aurora-stay'
/** "Stay signed in on this computer": the session is then kept for 14 days instead of for this tab. */
export const staying = () => { try { return localStorage.getItem(STAY) === '1' } catch { return false } }
export const setStaying = (on: boolean) => { try { on ? localStorage.setItem(STAY, '1') : localStorage.removeItem(STAY) } catch { /* private mode */ } }
export const getSession = () => session
export function setSession(s: Session) {
  session = s
  try {
    if (!s) { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY) }
    else if (staying()) { localStorage.setItem(KEY, JSON.stringify(s)); sessionStorage.removeItem(KEY) } else { sessionStorage.setItem(KEY, JSON.stringify(s)); localStorage.removeItem(KEY) }
  } catch { /* private mode */ }
  emit()
}
export function useSession(): Session { return useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l) } }, getSession) }
