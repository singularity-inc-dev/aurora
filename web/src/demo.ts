import { api } from './api'
import { offlineDemo, setSession, type Session } from './auth'

/** Enter the labelled demo team as a sample member. Uses the server's demo token; if that fails for any reason, a browser-only session. */
export async function enterDemo(name: string): Promise<void> {
  const r = await api<{ token: string; me: object }>('/auth/demo', { method: 'POST', body: { name } }, 4000)
  setSession(r.ok ? { token: r.data.token, ...r.data.me } as NonNullable<Session> : offlineDemo(name))
}
