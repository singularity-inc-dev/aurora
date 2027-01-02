import { WorkSign } from './Hardy'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, type ApiResult } from '../api'
import { setSession, staying, useSession } from '../auth'
import { useGithubReturn } from '../githubReturn'
import { STORAGE_MESSAGE, setStorageDown, useStorageDown } from '../storage'
import { StoreProvider, go, usePage, type Actions } from './store'
import { notice, turned, wantsNotice } from './notice'
import { Toast, type Say } from './ui'
import type { Branches, Changes, CodeMap, Data, EveryProject, Here, Line, Live, MapEvent } from './types'

/** Every look reads the whole space, so it happens often only while something can change by itself: a job that runs or waits in line. */
const LOOK_AGAIN_MS = 10_000, QUIET_MS = 45_000
export const explain = (r: { down: boolean; message: string }) => (r.down ? 'The server could not be reached. Try again in a moment.' : r.message)
type Signed = { token: string; me: { name: string; role: 'admin' | 'member'; owner: string; projectId: string; project: string } }
export const enter = (r: Signed) => setSession({ token: r.token, ...r.me })

/** What belongs to one project. Everything about people, credits and settings is the team's and stays. */
export function inProject(all: Data, id: string): Data {
  const p = all.projects.find(x => x.id === id) ?? all.projects[0], jobs = all.jobs.filter(j => j.project === p.id), mine = new Set(jobs.map(j => j.id)), here = <T extends { project: string }>(l: T[]) => l.filter(x => x.project === p.id)
  return { ...all, repo: p.repo, github: { ...all.github, connected: p.connected }, jobs, agents: here(all.agents), areas: here(all.areas), notes: here(all.notes), chat: here(all.chat), repeats: here(all.repeats), here: here(all.here), live: all.live.filter(l => mine.has(l.job)), messages: all.messages.filter(m => mine.has(m.job)), reports: all.reports.filter(r => mine.has(r.job)) }
}
const PICKED = 'aurora-project-'

/** The real data provider: one state from the server, looked at again every 10 seconds and after every action. */
export function ServerStore({ children, note }: { children: ReactNode; note?: ReactNode }) {
  const s = useSession(), [data, setData] = useState<Data | null>(null), [down, setDown] = useState<string | null>(null), [say, setSay] = useState<Say>(null), storageDown = useStorageDown(), turn = useRef(0), page = usePage()
  const [picked, setPicked] = useState('first'), at = useRef('first')
  const setProject = useCallback((id: string) => { at.current = id; setPicked(id); try { if (s) localStorage.setItem(PICKED + s.projectId, id) } catch { /* private window */ } }, [s?.projectId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { let id = 'first'; try { id = localStorage.getItem(PICKED + s?.projectId) ?? 'first' } catch { /* private window */ } at.current = id; setPicked(id) }, [s?.projectId])
  // A link to a job opens the project that job is in. A project that was removed falls back to the first one.
  useEffect(() => { if (!data) return; const own = /^map-(.+)$/.exec(page)?.[1]; if (own && data.projects.some(p => p.id === own)) { if (own !== at.current) setProject(own); return } const m = /^(?:job|result|review|handover|flow)[-/](.+)$/.exec(page), j = m ? data.jobs.find(x => x.id === m[1]) : data.talks.find(t => 'chat-' + t.id === page); if (j && j.project !== at.current) setProject(j.project); else if (!data.projects.some(p => p.id === at.current)) setProject('first') }, [page, data, setProject])
  const busy = useRef(false); busy.current = !data || data.jobs.some(j => j.state === 'working' || j.state === 'queued') || data.agents.some(a => a.owner === data.me && !a.seenAt)
  // Tells the person about their own finished or stuck job when they look at another tab.
  const states = useRef(new Map<string, string>()); useEffect(() => { if (!data) return; if (document.hidden && wantsNotice()) turned(states.current, data.jobs, data.me).forEach(notice); states.current = new Map(data.jobs.map(j => [j.id, j.state])) }, [data])
  const looked = useRef(0), known = useRef(new Set<string>()); known.current = new Set(data?.jobs.map(j => j.id))
  const load = useCallback(async () => {
    looked.current = Date.now(); const mine = ++turn.current, r = await api<{ state: Data }>('/handover?action=state', undefined, 25_000)
    if (mine !== turn.current) return // an answer to a newer question is on its way
    if (r.ok) { setData(r.data.state); setDown(null); setStorageDown(false) } else if (r.code !== 'sign_in') setDown(explain(r))
  }, [])
  useEffect(() => {
    if (!s) { setData(null); return }
    load(); let id: ReturnType<typeof setTimeout>; const again = () => { id = setTimeout(() => { if (!document.hidden || (busy.current && wantsNotice())) load(); again() }, busy.current ? LOOK_AGAIN_MS : QUIET_MS) }, back = () => { if (!document.hidden) load() }
    again(); document.addEventListener('visibilitychange', back)
    return () => { clearTimeout(id); document.removeEventListener('visibilitychange', back) }
  }, [s?.token, load]) // eslint-disable-line react-hooks/exhaustive-deps
  // While nothing runs the team is asked for rarely, so opening another page looks again when the last look is old.
  useEffect(() => { if (s && Date.now() - looked.current > 8000) load() }, [page]) // eslint-disable-line react-hooks/exhaustive-deps

  // GitHub sent the person back after connecting: say how it went and look again.
  const [github, seen] = useGithubReturn()
  useEffect(() => { if (github) { setSay({ kind: github.kind === 'ok' ? 'ok' : 'bad', text: github.text }); seen(); load() } }, [github]) // eslint-disable-line react-hooks/exhaustive-deps

  const act = useMemo<Actions>(() => {
    const bad = (r: ApiResult<unknown> & { ok: false }) => { setSay({ kind: 'bad', text: explain(r) }); return null }
    const job = async (action: string, body: Record<string, unknown>, done?: string) => {
      turn.current++; const r = await api<{ state: Data; id?: string; talk?: string | null; line?: Line; asked?: boolean }>(`/handover?action=${action}`, { method: 'POST', body }, 60_000)
      if (!r.ok) { bad(r); load(); return null }
      turn.current++; setData(r.data.state); if (done) setSay({ kind: 'ok', text: done }); return r.data
    }
    const yes = async (p: Promise<unknown>) => (await p) !== null
    const leave = async (path: string, body: Record<string, unknown>) => { const r = await api<{ url: string }>(path, { method: 'POST', body }, 30_000); if (!r.ok) return bad(r); location.href = r.data.url; return true }
    return {
      read: async b => { const r = await job('read', { project: at.current, ...b }); return r?.id ? { id: r.id, talk: r.talk ?? null, line: r.line } : null }, edit: (id, patch) => yes(job('edit', { id, ...patch })), go: ids => yes(job('go', { ids })), seen: b => yes(job('seen', b, b.suggest === false ? 'Hardy stays quiet. Switch it on again under Settings, Rules.' : b.suggest ? 'Hardy tells you when he has an idea.' : undefined)), next: (id, next, y) => yes(job('next', { id, next, yes: y })),
      stop: id => yes(job('stop', { id })), limits: (id, b) => yes(job('limits', { id, ...b }, 'New limits are saved.')), retry: id => yes(job('retry', { id })), drop: id => yes(job('drop', { id }, 'Deleted.')), say: (id, text) => yes(job('say', { id, text })),
      approve: async j => { const r = await api<{ message: string; ledgerOnly?: boolean }>('/approve', { method: 'POST', body: { taskId: j.id, headSha: j.headSha } }, 45_000); if (!r.ok) bad(r); else setSay({ kind: 'ok', text: r.data.ledgerOnly ? `Approved. Nothing is merged yet: the finished work is on the branch ${j.branch}.` : r.data.message }); await load(); return r.ok },
      decline: async (id, reason) => { const r = await api('/reject', { method: 'POST', body: { taskId: id, reason } }); if (!r.ok) bad(r); else setSay({ kind: 'ok', text: 'Declined. Nothing was merged, and your reason is now a rule.' }); await load(); return r.ok },
      swap: async (id, first) => { const r = await job('swap', { id, first }); if (r) setSay({ kind: 'ok', text: r.asked ? 'Asked. The order stays until they say yes.' : 'Done. The order has changed.' }); return !!r },
      answerSwap: (id, y) => yes(job('swap-answer', { id, yes: y })), settings: (patch, done) => yes(job('settings', { project: at.current, ...patch }, done)), testPlace: id => yes(job('test-place', { id }, 'Test sent. Check that it arrived.')),
      connect: async (tool, agentId) => { const r = await api<{ token: string }>('/agent/token', { method: 'POST', body: { tool, project: at.current, ...(agentId ? { agentId } : {}) } }); if (!r.ok) return bad(r); load(); return r.data.token },
      share: (id, shared) => yes(job('agent', { id, shared })), disconnect: id => yes(job('agent', { id, remove: true }, 'Disconnected. Its key no longer works.')),
      show: (id, live) => yes(job('agent', { id, live })),
      project: async b => (await job('project', b, b.id ? 'Saved.' : 'Project added.'))?.id ?? null, dropProject: id => yes(job('project-drop', { id }, 'Removed from Aurora. GitHub was not touched.')),
      map: async id => { const r = await api<{ map: CodeMap }>(`/handover?action=map&project=${encodeURIComponent(id)}`, undefined, 30_000); return r.ok ? r.data.map : bad(r) },
      touched: async (id, path) => { const r = await api<{ events: MapEvent[] }>(`/handover?action=touched&project=${encodeURIComponent(id)}&path=${encodeURIComponent(path)}`, undefined, 20_000); return r.ok ? r.data.events : [] },
      everyProject: async () => { const r = await api<EveryProject>('/handover?action=projects', undefined, 20_000); return r.ok ? r.data.spaces : null },
      branches: async id => { const r = await api<Branches>(`/handover?action=branches&project=${encodeURIComponent(id)}`, undefined, 20_000); return r.ok ? r.data : null },
      note: async b => (await job('note', { project: at.current, ...b }))?.id ?? null, dropNote: id => yes(job('note-drop', { id }, 'Note deleted.')), chat: text => yes(job('chat', { project: at.current, text })),
      ask: async (text, talk) => { const r = await api<{ reply: string; talk: string | null; lines: Line[] }>('/handover?action=ask', { method: 'POST', body: { text, talk, project: at.current } }, 45_000); if (!r.ok) return bad(r); void load(); return r.data },
      talk: async id => { const r = await api<{ lines: Line[] }>(`/handover?action=talk&id=${encodeURIComponent(id)}`, undefined, 20_000); return r.ok ? r.data.lines : r.code === 'no_chat' ? null : bad(r) },
      findTalks: async q => { const r = await api<{ hits: Array<{ id: string; line: string | null }> }>(`/handover?action=talks&q=${encodeURIComponent(q)}`, undefined, 20_000); return r.ok ? r.data.hits : bad(r) ?? [] },
      saveTalk: (id, b) => yes(job('talk-save', { id, ...b })), dropTalk: id => yes(job('talk-drop', { id }, 'Chat deleted. The jobs in it stay.')),
      pass: (id, to) => yes(job('pass', { id, to }, to ? 'Offered. It stays yours until they say yes.' : 'Taken back.')), answerPass: (id, y) => yes(job('pass-answer', { id, yes: y }, y ? 'It is your job now.' : undefined)), repeat: (b, done) => yes(job('repeat', b, done)),
      here: async b => { const r = await api<{ here: Here[]; live: Live[] }>('/handover?action=here', { method: 'POST', body: { project: at.current, ...b } }, 8000); if (!r.ok) return null; if (r.data.live.some(l => !known.current.has(l.job)) && Date.now() - looked.current > 2000) void load() /* a teammate's new job */; return r.data },
      changes: async id => { const r = await api<Changes>(`/handover?action=changes&id=${encodeURIComponent(id)}`, undefined, 30_000); return r.ok ? r.data : bad(r) },
      pdf: async id => {
        const r = await api<{ name: string; base64: string }>(`/handover?action=pdf&id=${encodeURIComponent(id)}`, undefined, 30_000); if (!r.ok) { bad(r); return false }
        const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.data.base64), c => c.charCodeAt(0))], { type: 'application/pdf' })); link.download = r.data.name; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 10_000); return true
      },
      myData: async () => { const r = await api<{ data: unknown }>('/handover?action=mine', undefined, 30_000); if (!r.ok) { bad(r); return false } const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([JSON.stringify(r.data.data, null, 2)], { type: 'application/json' })); link.download = 'my-aurora-data.json'; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 10_000); return true },
      checkLedger: async () => { const r = await api<{ chain: { ok: boolean; brokenAt: number | null } }>('/ledger?limit=1', undefined, 30_000); return r.ok ? r.data.chain : bad(r) },
      team: async (action, body, done) => {
        const r = await api<Record<string, any>>(`/team?action=${action}`, { method: 'POST', body: action === 'repo' || action === 'github-connect' ? { project: at.current, ...body } : { stay: staying(), ...body } }, 30_000); if (!r.ok) return bad(r)
        if (r.data.token && r.data.me) enter(r.data as unknown as Signed); if (done) setSay({ kind: 'ok', text: done }); await load(); return r.data
      },
      look: load,
      pay: async (kind, seats) => {
        const r = await api<{ url?: string; changed?: number }>('/billing/checkout', { method: 'POST', body: kind === 'seats' ? { kind, seats } : { kind } }, 30_000); if (!r.ok) { bad(r); return null }
        if (r.data.url) { location.href = r.data.url; return 'gone' }
        setSay({ kind: 'ok', text: `Changed to ${r.data.changed} seats. Stripe adjusts your next bill.` }); await load(); return 'changed'
      }, billing: async () => !!(await leave('/billing/portal', {})),
      signOut: () => { setSession(null); go('signin') },
    }
  }, [load])

  const mine = useMemo(() => (data ? inProject(data, picked) : null), [data, picked])
  if (storageDown && !data) return <Wait title="Aurora's storage is not connected" text={STORAGE_MESSAGE} again={load} />
  if (!data) return down ? <Wait title="Aurora cannot be reached" text={down} again={load} /> : <div className="n-wait" role="status"><span style={{ textAlign: 'center' }}><WorkSign state="in" size={64} label="Opening your space" /><br /><span className="cap">Opening your space</span></span></div>
  return <StoreProvider value={{ data: mine!, all: data, project: data.projects.find(p => p.id === picked) ?? data.projects[0], setProject, act, note }}>{children}{down && <div className="n-toast bad" role="status">{down} What you see may be out of date.</div>}<Toast say={say} close={() => setSay(null)} /></StoreProvider>
}
const Wait = ({ title, text, again }: { title: string; text: string; again: () => void }) => <div className="n-wait"><div className="n-panel n-empty" style={{ maxWidth: 460 }}><b>{title}</b>{text}<br /><button className="n-btn" onClick={again}>Try again</button></div></div>
