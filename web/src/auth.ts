import { useSyncExternalStore } from 'react'

export type Session = { token: string; name: string; owner: string; role: 'admin' | 'member'; projectId: string; project: string; demo: boolean } | null
type Listener = () => void
const KEY = 'aurora-session'
let session: Session = null
try { session = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') } catch { session = null }
const listeners = new Set<Listener>()
const emit = () => listeners.forEach(l => l())

export const getSession = () => session
export function setSession(s: Session) {
  session = s
  try { s ? sessionStorage.setItem(KEY, JSON.stringify(s)) : sessionStorage.removeItem(KEY) } catch { /* private mode */ }
  emit()
}
export function useSession(): Session { return useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l) } }, getSession) }
