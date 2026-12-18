import { useEffect, useSyncExternalStore } from 'react'

/** True when the server says its storage is not connected. Then nothing can be saved, so the app says so and switches the forms off. */
let down = false
const listeners = new Set<() => void>()
export const setStorageDown = (v: boolean) => { if (v !== down) { down = v; listeners.forEach(l => l()) } }
export const isStorageDown = () => down
export const STORAGE_MESSAGE = 'Storage is not connected. Nothing you enter can be saved.'

/** One look at /api/health when the app opens (booleans only). Later, any 503 storage_unavailable answer flips the same switch. */
export function useStorageDown(): boolean {
  useEffect(() => {
    let on = true
    fetch('/api/health').then(r => r.json()).then(j => { if (on && j && (j.storageOk === false || j.storage === 'missing')) setStorageDown(true) }).catch(() => { /* unreachable server is shown by each screen */ })
    return () => { on = false }
  }, [])
  return useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l) } }, isStorageDown)
}
