import type { Store } from '../store.js'
import type { TeamCredits } from '../types.js'

/** Hardy's credits a new space starts with while Aurora is in pilot. PILOT_CREDITS changes it. */
export const pilotCredits = () => { const n = parseInt(process.env.PILOT_CREDITS ?? '500', 10); return Number.isFinite(n) && n >= 0 ? n : 500 }
/** Every team has its own balance. The first look opens it; later looks only read it. */
export async function openCredits(store: Store, team: string): Promise<TeamCredits | null> {
  const have = await store.credits(team); if (have) return have
  await store.openCredits(team, pilotCredits())
  return store.credits(team)
}
