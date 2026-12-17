import { useSyncExternalStore } from 'react'

export type Session = { token: string; name: string; owner: string; role: 'admin' | 'member'; projectId: string; project: string } | null
type Listener = () => void
const KEY = 'aurora-session-v2' // a new key: a session saved by an older version is simply not read
let session: Session = null
try {
  const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
  session = saved && typeof saved.token === 'string' && saved.token ? saved : null
  sessionStorage.removeItem('aurora-session')
} catch { session = null }
const listeners = new Set<Listener>()
const emit = () => listeners.forEach(l => l())

export const getSession = () => session
export function setSession(s: Session) {
  session = s
  try { s ? sessionStorage.setItem(KEY, JSON.stringify(s)) : sessionStorage.removeItem(KEY) } catch { /* private mode */ }
  emit()
}
export function useSession(): Session { return useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l) } }, getSession) }
