import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Branches, Changes, CodeMap, Data, EveryProject, Here, Job, Line, Live, MapEvent, Proj } from './types'

/** Everything a person can do. Each one asks the server and answers true when it worked; a refusal is shown on screen by the provider. */
export interface Actions {
  read: (b: { ask: string; id?: string; base?: string | null; model?: string; effort?: string; talk?: string }) => Promise<{ id: string; talk: string | null; line?: Line } | null>
  edit: (id: string, patch: { outcome?: string; dropGuess?: string; dropCheck?: string; addCheck?: string; pick?: number; writes?: string[]; capCredits?: number; hours?: number; stepAgent?: { step: string; agent: string }; base?: string | null; model?: string; effort?: string }) => Promise<boolean>
  go: (ids: string[]) => Promise<boolean>
  /** What this person was shown, and whether Hardy may suggest a next job. */
  seen: (b: { welcome?: true; update?: string; suggest?: boolean }) => Promise<boolean>
  /** Answers Hardy's idea for what comes after a finished job. */
  next: (job: string, idea: string, yes: boolean) => Promise<boolean>
  stop: (id: string) => Promise<boolean>
  limits: (id: string, b: { hours: number; capCredits: number }) => Promise<boolean>
  retry: (id: string) => Promise<boolean>
  drop: (id: string) => Promise<boolean>
  approve: (job: Job) => Promise<boolean>
  decline: (id: string, reason: string) => Promise<boolean>
  say: (id: string, text: string) => Promise<boolean>
  swap: (id: string, first: string) => Promise<boolean>
  answerSwap: (id: string, yes: boolean) => Promise<boolean>
  settings: (patch: Record<string, unknown>, done?: string) => Promise<boolean>
  testPlace: (id: string) => Promise<boolean>
  connect: (tool: 'claude' | 'codex', agentId?: string) => Promise<string | null>
  share: (id: string, shared: boolean) => Promise<boolean>
  /** Show the lines this agent writes to the team while it writes them. Only its owner can. */
  show: (id: string, live: boolean) => Promise<boolean>
  project: (b: { id?: string; name?: string; url?: string; base?: string | null; colour?: number; about?: string }) => Promise<string | null>
  dropProject: (id: string) => Promise<boolean>
  /** Every file of a project and who changed it last. */
  map: (id: string) => Promise<CodeMap | null>
  /** The last changes of one file, asked of GitHub, for a map without history. */
  touched: (id: string, path: string) => Promise<MapEvent[]>
  /** The projects of every team this person is in. */
  everyProject: () => Promise<EveryProject['spaces'] | null>
  branches: (id: string) => Promise<Branches | null>
  note: (b: { id?: string; rev?: number; title: string; body: string }) => Promise<string | null>
  dropNote: (id: string) => Promise<boolean>
  chat: (text: string) => Promise<boolean>
  /** A question to Hardy that is no job. Answers his words and the chat they were saved in. */
  ask: (text: string, talk?: string) => Promise<{ reply: string; talk: string | null; lines: Line[] } | null>
  /** Everything said in one of this person's saved chats. */
  talk: (id: string) => Promise<Line[] | null>
  findTalks: (q: string) => Promise<Array<{ id: string; line: string | null }>>
  saveTalk: (id: string, b: { title?: string; pinned?: boolean }) => Promise<boolean>
  dropTalk: (id: string) => Promise<boolean>
  pass: (id: string, to: string | null) => Promise<boolean>
  answerPass: (id: string, yes: boolean) => Promise<boolean>
  repeat: (b: Record<string, unknown>, done?: string) => Promise<boolean>
  /** Says "I am here" and answers who else is and what agents are writing right now. */
  here: (b: { page: string; x?: number | null; y?: number | null; bye?: boolean }) => Promise<{ here: Here[]; live: Live[] } | null>
  disconnect: (id: string) => Promise<boolean>
  changes: (id: string) => Promise<Changes | null>
  pdf: (id: string) => Promise<boolean>
  /** Everything this person wrote or handed over in this space, as a file. */
  myData: () => Promise<boolean>
  /** Checks every line of the team's ledger against the one before it. */
  checkLedger: () => Promise<{ ok: boolean; brokenAt: number | null } | null>
  /** Account and team calls: /api/team?action=... Answers the body, or null after showing why not. */
  team: (action: string, body: Record<string, unknown>, done?: string) => Promise<Record<string, any> | null>
  /** Opens Stripe, or changes the seats of a team that already pays ('changed'). */
  pay: (kind: 'seats' | 'credits', seats: number) => Promise<'gone' | 'changed' | null>
  /** Asks the server again now. */
  look: () => Promise<void>
  billing: () => Promise<boolean>
  signOut: () => void
}
/** `data` is the project that is open; `all` is everything in the team, for the bell, the search and the project list. */
export interface Store { data: Data; all: Data; project: Proj; setProject: (id: string) => void; act: Actions; note?: ReactNode }
export const Ctx = createContext<Store | null>(null)
export const useStore = () => { const s = useContext(Ctx); if (!s) throw new Error('No data provider'); return s }
export const StoreProvider = ({ value, children }: { value: Store; children: ReactNode }) => <Ctx.Provider value={value}>{children}</Ctx.Provider>

const NOBODY = { member: '', role: 'member' as const, colour: 4 as const, email: null, checked: false }
/** Works without a store too, so the front page can show a review card before anyone signs in. */
export const usePerson = () => { const s = useContext(Ctx); return (id: string): Data['people'][number] => s?.data.people.find(p => p.id === id) ?? { ...NOBODY, id, name: id ? id[0].toUpperCase() + id.slice(1) : 'Someone' } }
export const useJob = (id: string): Job | undefined => useStore().all.jobs.find(j => j.id === id)

/** Page names live in the address as #home or #job-t-abc, so Back works and a page can be bookmarked. "#/home" and "#/join/KEY" work as well. */
export const go = (page: string) => { location.hash = page }
export const pageNow = () => { try { return decodeURIComponent(location.hash.replace(/^#\/?/, '')) } catch { return '' } }
export function usePage(): string {
  const [p, set] = useState(pageNow)
  useEffect(() => { const h = () => { set(pageNow()); window.scrollTo(0, 0) }; window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h) }, [])
  return p
}
