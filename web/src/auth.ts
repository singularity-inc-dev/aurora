import { useSyncExternalStore } from 'react'

export type Session = { token: string; name: string; owner: string; role: 'admin' | 'member'; projectId: string; project: string; demo: boolean; offline?: boolean } | null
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

export const DEMO_NAMES = ['Asha', 'Tom', 'Rui'] as const
/** A demo session made in the browser alone: no token, no backend call. api() answers "down" for it, so screens show their example data. */
export const offlineDemo = (name: string): NonNullable<Session> => ({ token: '', name, owner: name.toLowerCase(), role: 'member', projectId: 'demo', project: 'Demo', demo: true, offline: true })
