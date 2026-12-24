import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, type ApiResult } from '../api'
import { setSession, useSession } from '../auth'
import { useGithubReturn } from '../githubReturn'
import { STORAGE_MESSAGE, setStorageDown, useStorageDown } from '../storage'
import { StoreProvider, go, type Actions } from './store'
import Hardy from './Hardy'
import { Toast, type Say } from './ui'
import type { Changes, Data } from './types'

const LOOK_AGAIN_MS = 10_000
export const explain = (r: { down: boolean; message: string }) => (r.down ? 'The server could not be reached. Try again in a moment.' : r.message)
type Signed = { token: string; me: { name: string; role: 'admin' | 'member'; owner: string; projectId: string; project: string } }
export const enter = (r: Signed) => setSession({ token: r.token, ...r.me })

/** The real data provider: one state from the server, looked at again every 10 seconds and after every action. */
export function ServerStore({ children, note }: { children: ReactNode; note?: ReactNode }) {
  const s = useSession(), [data, setData] = useState<Data | null>(null), [down, setDown] = useState<string | null>(null), [say, setSay] = useState<Say>(null), storageDown = useStorageDown(), turn = useRef(0)
  const load = useCallback(async () => {
    const mine = ++turn.current, r = await api<{ state: Data }>('/handover?action=state', undefined, 25_000)
    if (mine !== turn.current) return // an answer to a newer question is on its way
    if (r.ok) { setData(r.data.state); setDown(null); setStorageDown(false) } else if (r.code !== 'sign_in') setDown(explain(r))
  }, [])
  useEffect(() => {
    if (!s) { setData(null); return }
    load(); const id = setInterval(() => { if (!document.hidden) load() }, LOOK_AGAIN_MS), back = () => { if (!document.hidden) load() }
    document.addEventListener('visibilitychange', back)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', back) }
  }, [s?.token, load]) // eslint-disable-line react-hooks/exhaustive-deps

  // GitHub sent the person back after connecting: say how it went and look again.
  const [github, seen] = useGithubReturn()
  useEffect(() => { if (github) { setSay({ kind: github.kind === 'ok' ? 'ok' : 'bad', text: github.text }); seen(); load() } }, [github]) // eslint-disable-line react-hooks/exhaustive-deps

  const act = useMemo<Actions>(() => {
    const bad = (r: ApiResult<unknown> & { ok: false }) => { setSay({ kind: 'bad', text: explain(r) }); return null }
    const job = async (action: string, body: Record<string, unknown>, done?: string) => {
      turn.current++; const r = await api<{ state: Data; id?: string; asked?: boolean }>(`/handover?action=${action}`, { method: 'POST', body }, 60_000)
      if (!r.ok) { bad(r); load(); return null }
      turn.current++; setData(r.data.state); if (done) setSay({ kind: 'ok', text: done }); return r.data
    }
    const yes = async (p: Promise<unknown>) => (await p) !== null
    const leave = async (path: string, body: Record<string, unknown>) => { const r = await api<{ url: string }>(path, { method: 'POST', body }, 30_000); if (!r.ok) return bad(r); location.href = r.data.url; return true }
    return {
      read: async b => (await job('read', b))?.id ?? null, edit: (id, patch) => yes(job('edit', { id, ...patch })), go: ids => yes(job('go', { ids })),
      stop: id => yes(job('stop', { id })), limits: (id, b) => yes(job('limits', { id, ...b }, 'New limits are saved.')), retry: id => yes(job('retry', { id })), drop: id => yes(job('drop', { id }, 'Deleted.')), say: (id, text) => yes(job('say', { id, text })),
      approve: async j => { const r = await api<{ message: string }>('/approve', { method: 'POST', body: { taskId: j.id, headSha: j.headSha } }, 45_000); if (!r.ok) bad(r); else setSay({ kind: 'ok', text: r.data.message }); await load(); return r.ok },
      decline: async (id, reason) => { const r = await api('/reject', { method: 'POST', body: { taskId: id, reason } }); if (!r.ok) bad(r); else setSay({ kind: 'ok', text: 'Declined. Nothing was merged, and your reason is now a rule.' }); await load(); return r.ok },
      swap: async (id, first) => { const r = await job('swap', { id, first }); if (r) setSay({ kind: 'ok', text: r.asked ? 'Asked. The order stays until they say yes.' : 'Done. The order has changed.' }); return !!r },
      answerSwap: (id, y) => yes(job('swap-answer', { id, yes: y })), settings: (patch, done) => yes(job('settings', patch, done)), testPlace: id => yes(job('test-place', { id }, 'Test sent. Check that it arrived.')),
      connect: async (tool, agentId) => { const r = await api<{ token: string }>('/agent/token', { method: 'POST', body: { tool, ...(agentId ? { agentId } : {}) } }); if (!r.ok) return bad(r); load(); return r.data.token },
      share: (id, shared) => yes(job('agent', { id, shared })), disconnect: id => yes(job('agent', { id, remove: true }, 'Disconnected. Its key no longer works.')),
      changes: async id => { const r = await api<Changes>(`/handover?action=changes&id=${encodeURIComponent(id)}`, undefined, 30_000); return r.ok ? r.data : bad(r) },
      pdf: async id => {
        const r = await api<{ name: string; base64: string }>(`/handover?action=pdf&id=${encodeURIComponent(id)}`, undefined, 30_000); if (!r.ok) { bad(r); return false }
        const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.data.base64), c => c.charCodeAt(0))], { type: 'application/pdf' })); link.download = r.data.name; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 10_000); return true
      },
      checkLedger: async () => { const r = await api<{ chain: { ok: boolean; brokenAt: number | null } }>('/ledger?limit=1', undefined, 30_000); return r.ok ? r.data.chain : bad(r) },
      team: async (action, body, done) => {
        const r = await api<Record<string, any>>(`/team?action=${action}`, { method: 'POST', body }, 30_000); if (!r.ok) return bad(r)
        if (r.data.token && r.data.me) enter(r.data as unknown as Signed); if (done) setSay({ kind: 'ok', text: done }); await load(); return r.data
      },
      pay: async (kind, seats) => !!(await leave('/billing/checkout', kind === 'seats' ? { kind, seats } : { kind })), billing: async () => !!(await leave('/billing/portal', {})),
      signOut: () => { setSession(null); go('signin') },
    }
  }, [load])

  if (storageDown && !data) return <Wait title="Aurora's storage is not connected" text={STORAGE_MESSAGE} again={load} />
  if (!data) return down ? <Wait title="Aurora cannot be reached" text={down} again={load} /> : <div className="n-wait" role="status"><span style={{ textAlign: 'center' }}><Hardy mood="work" size={96} label="Opening your space" /><br /><span className="cap">Opening your space</span></span></div>
  return <StoreProvider value={{ data, act, note }}>{children}{down && <div className="n-toast bad" role="status">{down} What you see may be out of date.</div>}<Toast say={say} close={() => setSay(null)} /></StoreProvider>
}
const Wait = ({ title, text, again }: { title: string; text: string; again: () => void }) => <div className="n-wait"><div className="n-panel n-empty" style={{ maxWidth: 460 }}><Hardy mood="stuck" size={84} /><b>{title}</b>{text}<br /><button className="n-btn" onClick={again}>Try again</button></div></div>
