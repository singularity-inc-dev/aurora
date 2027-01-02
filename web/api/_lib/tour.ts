/** The welcome tour and the update tours. Plain data, shared by the server and the screens, so there are no server imports here. */
export const PLACES = [['home', 'Home'], ['hardy', 'Hardy'], ['overview', 'Overview'], ['space', 'Workspace'], ['results', 'Results'], ['schedule', 'Schedule'], ['projects', 'Project map'], ['team', 'Team and agents'], ['keys', 'Keys'], ['credits', 'Credits'], ['connections', 'Settings']] as const
export type Place = (typeof PLACES)[number][0]
export interface TourStep { to: Place; title: string; text: string }
export interface Update { id: string; title: string; note: string; hardy: string; steps: TourStep[]; at: string; by: string }
export interface Welcome { on: boolean; hello: string; hardy: string; seconds: number }
export interface Seen { welcome?: string; updates?: string[]; suggest?: boolean }

export const SECONDS = { least: 6, most: 30, normal: 10 }, MOST_STEPS = 6, KEEP_UPDATES = 12
export const HELLO = 'Thank you for trying Aurora. Your team and your coding agents now share one place: hand over a job, close your laptop, and come back to work that is finished and proven. Nothing is merged until you say yes.'
export const HARDY = "I'm Hardy. I plan the jobs, give out the steps and check the work. Tell me what you want finished and I'll take it from there."
export const WELCOME: TourStep[] = [
  { to: 'home', title: 'Tell Hardy what to finish', text: 'Write the job in your own words. Hardy makes a plan first. Nothing starts until you press Go.' },
  { to: 'hardy', title: 'Watch Hardy work', text: 'He gives out the steps, checks each one and keeps the files apart. This page shows it live.' },
  { to: 'space', title: 'See all the work', text: 'Every job, and who is on which file. Two jobs on the same file wait for each other.' },
  { to: 'results', title: 'Say yes or no', text: 'Finished jobs land here with their proof. You decide, always.' },
  { to: 'schedule', title: 'Jobs that repeat', text: 'A weekly check or a nightly clean-up can start by itself.' },
  { to: 'projects', title: 'Your project, drawn', text: 'The map shows which files belong together and what changed.' },
  { to: 'team', title: 'Bring your team and agents', text: 'Invite people and connect your own Claude Code or Codex. You can pass a job to a teammate while it runs.' },
  { to: 'credits', title: 'Know what it costs', text: 'Hardy uses Aurora credits. The code is written on your own Claude or Codex plan.' },
]
const words = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
export const secondsIn = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(SECONDS.most, Math.max(SECONDS.least, n)) : SECONDS.normal }
export const stepsIn = (v: unknown): TourStep[] => (Array.isArray(v) ? v : []).slice(0, MOST_STEPS).flatMap(x => { const s = (x ?? {}) as Record<string, unknown>, to = PLACES.find(p => p[0] === s.to)?.[0], title = words(s.title, 60), text = words(s.text, 220); return to && title && text ? [{ to, title, text }] : [] })
export const welcomeIn = (v: Record<string, unknown> | undefined): Welcome => ({ on: v?.on !== false, hello: words(v?.hello, 500) || HELLO, hardy: words(v?.hardy, 240) || HARDY, seconds: secondsIn(v?.seconds) })
export const updateIn = (v: Record<string, unknown>) => ({ title: words(v.title, 70), note: words(v.note, 400), hardy: words(v.hardy, 240), steps: stepsIn(v.steps) })

/** What one person still has to see: the welcome first, then up to three updates that came after they joined. */
export function tourFor(app: { welcome: Welcome; updates: Update[] }, seen: Seen | null | undefined, joined: string) {
  const done = new Set(seen?.updates ?? [])
  return { welcome: app.welcome, first: app.welcome.on && !seen?.welcome, updates: app.updates.filter(u => Date.parse(u.at) > Date.parse(joined) && !done.has(u.id)).slice(-3), past: [...app.updates].reverse() }
}
