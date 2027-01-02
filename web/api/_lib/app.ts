import { setServerKeys } from './gemini.js'
import { unseal } from './seal.js'
import type { Store } from './store.js'
import { updateIn, welcomeIn, type Update, type Welcome } from './tour.js'

/** What Aurora's own admin set for the whole server. Read again at most every 20 seconds, so a change reaches every server instance quickly. */
export interface SavedKey { secret: string; last4: string; model: string | null }
export type Door = 'open' | 'invited'
export interface App { sarvam: (SavedKey & { by: string; at: string }) | null; gemini: (SavedKey & { by: string; at: string }) | null; door: Door; notice: string | null; welcome: Welcome; updates: Update[] }
const FRESH_MS = 20_000
let held: { store: Store; at: number; app: App; turn: number } | null = null, turns = 0

export async function loadApp(store: Store, again = false): Promise<App> {
  if (!again && held && held.store === store && Date.now() - held.at < FRESH_MS) return held.app
  const turn = ++turns
  const app: App = { sarvam: null, gemini: null, door: 'open', notice: null, welcome: welcomeIn(undefined), updates: [] }
  try {
    for (const r of await store.appSettings()) {
      const v = r.value as Record<string, unknown>
      if ((r.name === 'sarvam' || r.name === 'gemini') && typeof v.secret === 'string') app[r.name] = { secret: v.secret, last4: String(v.last4 ?? ''), model: typeof v.model === 'string' ? v.model : null, by: r.updated_by, at: r.updated_at }
      if (r.name === 'door' && v.who === 'invited') app.door = 'invited'
      if (r.name === 'welcome') app.welcome = welcomeIn(v)
      if (r.name === 'updates' && Array.isArray(v.items)) app.updates = (v.items as Array<Record<string, unknown>>).map(u => ({ ...updateIn(u), id: String(u.id), at: String(u.at), by: String(u.by) })).filter(u => u.title)
      if (r.name === 'notice' && typeof v.text === 'string' && v.text) app.notice = v.text
    }
  } catch { if (held?.store === store) return held.app } // the database did not answer: the last known settings stay
  // A look that began before a newer one must not put the older settings back.
  if (held && held.store === store && held.turn > turn) return app
  const s = unseal(app.sarvam?.secret), g = unseal(app.gemini?.secret)
  setServerKeys({ sarvam: s ? { key: s, model: app.sarvam!.model } : null, gemini: g })
  held = { store, at: Date.now(), app, turn }
  return app
}
