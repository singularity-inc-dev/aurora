import { useEffect, useId, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { HardyHead } from './Hardy'
import { usePerson, useStore } from './store'
import type { Check, Job, Share, Step } from './types'

type CheckState = Check['state']; type JobState = Job['state']; type StepState = Step['state']

const p = (d: ReactNode) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
export const I = {
  left: p(<path d="M14 7l-5 5 5 5" />), right: p(<path d="M10 7l5 5-5 5" />), grow: p(<path d="M14 5h5v5M19 5l-6 6M10 19H5v-5M5 19l6-6" />), find: p(<><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.600-4.600" /></>),
  space: p(<><rect x="4" y="4" width="7" height="9" rx="1.500" /><rect x="13" y="4" width="7" height="5" rx="1.500" /><rect x="4" y="15" width="7" height="5" rx="1.500" /><rect x="13" y="11" width="7" height="9" rx="1.500" /></>), live: p(<><path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.500 6l-3 12" /></>), flow: p(<><circle cx="5" cy="12" r="2" /><circle cx="19" cy="6" r="2" /><circle cx="19" cy="18" r="2" /><path d="M7 12h4c3 0 2-6 6-6M11 12c3 0 2 6 6 6" /></>), folder: p(<path d="M4 7a2 2 0 012-2h4l2 2.500h6a2 2 0 012 2V17a2 2 0 01-2 2H6a2 2 0 01-2-2z" />), branch: p(<><circle cx="7" cy="6" r="2" /><circle cx="7" cy="18" r="2" /><circle cx="17" cy="8" r="2" /><path d="M7 8v8M17 10c0 4-10 2-10 6" /></>), chip: p(<><rect x="7" y="7" width="10" height="10" rx="2" /><path d="M10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3" /></>), chat: p(<path d="M5 5h14v10H11l-4 4v-4H5z" />), note: p(<><path d="M6 4h12v11l-5 5H6z" /><path d="M13 20v-5h5M9 8.5h6M9 12h4" /></>), again: p(<><path d="M19 12a7 7 0 11-2-5" /><path d="M19 4v4h-4" /></>), gear: p(<><circle cx="12" cy="12" r="2.500" /><path d="M12 4v2.500M12 17.500V20M4 12h2.500M17.500 12H20M6.400 6.400l1.700 1.700M15.900 15.900l1.700 1.700M17.600 6.400l-1.700 1.700M8.100 15.900l-1.700 1.700" /></>),
  map: p(<><path d="M9 5L4 7v12l5-2 6 2 5-2V5l-5 2-6-2z" /><path d="M9 5v12M15 7v12" /></>), shield: p(<><path d="M12 3l7 3v5c0 4.500-3 8-7 10-4-2-7-5.500-7-10V6z" /><path d="M9 12l2.200 2.200L15.200 10" /></>), play: p(<path d="M8 5.500v13l10.500-6.500z" />), minus: p(<path d="M5 12h14" />), more: p(<><circle cx="6" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="18" cy="12" r="1" /></>), pin: p(<><path d="M9 4h6l-1 6 3 3H7l3-3z" /><path d="M12 13v7" /></>), past: p(<><path d="M4 12a8 8 0 108-8 8 8 0 00-7 4" /><path d="M4 4v4h4M12 8v4.500l3 1.500" /></>),
  link: p(<><path d="M10 14a4 4 0 005.700 0l3-3a4 4 0 00-5.700-5.700l-1 1" /><path d="M14 10a4 4 0 00-5.700 0l-3 3a4 4 0 005.700 5.700l1-1" /></>), key: p(<><circle cx="8" cy="15" r="4" /><path d="M11 12l8-8M16 7l3 3M13.500 9.500l2 2" /></>), pulse: p(<path d="M3 12h4l2.500-6 4 12L16 12h5" />), chart: p(<><path d="M5 20V11M10 20V5M15 20v-7M20 20V9" /></>),
  help: p(<><circle cx="12" cy="12" r="8.5" /><path d="M9.8 9.6a2.3 2.3 0 114 1.6c-.9.8-1.8 1.2-1.8 2.5M12 16.6v.1" /></>),
  home: p(<><path d="M4 11l8-7 8 7" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-6h4v6" /></>),
  day: p(<><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" /></>), night: p(<path d="M20 14A8 8 0 0110 4a8 8 0 1010 10z" />), copy: p(<><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V4H4v12h4" /></>),
  hand: p(<><path d="M4 12h13" /><path d="M12 6l6 6-6 6" /></>),
  queue: p(<><path d="M4 7h9M4 12h13M4 17h6" /><path d="M20 5v14" /></>),
  sun: p(<><path d="M4 18h16" /><path d="M7 18a5 5 0 0110 0" /><path d="M12 6v3M5 10l1.8 1.4M19 10l-1.8 1.4" /></>),
  report: p(<><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></>),
  ledger: p(<><path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z" /><path d="M9 9h6M9 13h6" /></>),
  agents: p(<><rect x="5" y="8" width="14" height="10" rx="2.5" /><path d="M12 8V4M9 13h.01M15 13h.01" /></>),
  team: p(<><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M16 5.2a3 3 0 010 5.6M18 14.5c1.7.8 3 2.6 3 5.5" /></>),
  credits: p(<><rect x="3" y="6" width="18" height="12" rx="2.5" /><path d="M3 10.5h18" /></>),
  prefs: p(<><path d="M4 8h9M17 8h3M4 16h3M11 16h9" /><circle cx="15" cy="8" r="2" /><circle cx="9" cy="16" r="2" /></>),
  check: p(<path d="M5 12.5l4.5 4.5L19 7.5" />), x: p(<path d="M6 6l12 12M18 6L6 18" />), dot: p(<circle cx="12" cy="12" r="3" />), eye: p(<><path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" /><circle cx="12" cy="12" r="2.5" /></>), plus: p(<path d="M12 5v14M5 12h14" />), up: p(<path d="M12 19V5M6 11l6-6 6 6" />), down: p(<path d="M7 10l5 5 5-5" />), stop: p(<rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" />), side: p(<><rect x="4" y="5" width="16" height="14" rx="2.5" /><path d="M10 5v14" /></>), bell: p(<><path d="M6 16V11a6 6 0 0112 0v5l1.500 2h-15z" /><path d="M10 20.500h4" /></>),
}

export const Head = ({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) => (
  <header className="n-head"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="n-head-act">{children}</div>}</header>)
export const Panel = ({ title, sub, icon, side, children, flush, className = '' }: { title?: ReactNode; /** one short line under the title */ sub?: ReactNode; icon?: ReactNode; side?: ReactNode; children: ReactNode; flush?: boolean; className?: string }) => (
  <section className={'n-panel ' + className}>{title && <div className="n-ph">{icon && <span className="n-pi">{icon}</span>}<div className="n-pt"><h2>{title}</h2>{sub && <p className="cap">{sub}</p>}</div>{side && <div className="n-ph-side">{side}</div>}</div>}<div className={flush ? '' : 'n-pb'}>{children}</div></section>)

/** One tab bar for the whole app: links when the tab has its own address, buttons when it does not. */
export function Tabs<T extends string>({ items, value, onPick, label }: { items: Array<{ id: T; label: ReactNode; count?: number }>; value: T; onPick: (t: T) => void; label: string }) {
  const move = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const i = (items.findIndex(t => t.id === value) + d + items.length) % items.length
    onPick(items[i].id); (e.currentTarget.children[i] as HTMLElement).focus()
  }
  return (
    <div className="n-tabs" role="tablist" aria-label={label} onKeyDown={move}>
      {items.map(t => <button key={t.id} role="tab" aria-selected={t.id === value} tabIndex={t.id === value ? 0 : -1} className={t.id === value ? 'on' : ''} onClick={() => onPick(t.id)}>{t.label}{t.count !== undefined && <i>{t.count}</i>}</button>)}
    </div>)
}

/** A person, or Hardy, as a small circle. `tool` adds the agent they bring. */
export function Face({ who, size = 32 }: { who: string; size?: number }) {
  const person = usePerson()(who)
  if (who === 'hardy') return <span className="n-face hardy" style={{ width: size, height: size }} title="Hardy"><HardyHead size={Math.round(size * 0.74)} /></span>
  return <span className={'n-face c' + person.colour} style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} title={person.name}>{person.name.slice(0, 2)}</span>
}
export const Faces = ({ ids, size = 28 }: { ids: string[]; size?: number }) => <span className="n-faces">{ids.map(i => <Face key={i} who={i} size={size} />)}</span>

export const JOB_WORD: Record<JobState, string> = { draft: 'Waiting for your yes', queued: 'In the queue', working: 'Working', ready: 'Ready for you', stuck: 'Stuck, needs you', approved: 'Approved', declined: 'Declined' }
const TONE: Record<string, string> = { ready: 'ok', approved: 'ok', done: 'ok', pass: 'ok', declined: 'bad', fail: 'bad', stuck: 'bad', draft: 'warn', you: 'warn', working: 'live', again: 'warn' }
export const Tag = ({ s, children }: { s: JobState | StepState | CheckState | 'plain'; children: ReactNode }) => <span className={'n-tag ' + (TONE[s] ?? '')}>{children}</span>

export function Mark({ s }: { s: CheckState }) {
  const word = { pass: 'Passed', fail: 'Failed', waiting: 'Not run yet', you: 'You decide' }[s]
  return <span className={'n-mark ' + s} role="img" aria-label={word} title={word}>{s === 'pass' ? I.check : s === 'fail' ? I.x : s === 'you' ? I.eye : I.dot}</span>
}

const colour = (n: number | 'h') => (n === 'h' ? 'var(--ch)' : `var(--c${n})`)
const RING = 40
/** Who the credits go to. The slices, the legend and the total come from the same rows. */
export function Donut({ rows, size = 148, label }: { rows: Share[]; size?: number; label: string }) {
  const person = usePerson(), total = rows.reduce((n, r) => n + r.credits, 0), r = 15.915, id = useId()
  let at = 0
  const seen: Record<string, number> = {}
  const parts = rows.map(x => { const k = (seen[x.who] = (seen[x.who] ?? 0) + 1); const o = { ...x, from: at, pct: total ? (x.credits / total) * 100 : 0, c: colour(x.who === 'hardy' ? 'h' : person(x.who).colour), dim: k > 1 }; at += o.pct; return o })
  return (
    <div className="n-donut">
      <svg width={size} height={size} viewBox="0 0 42 42" role="img" aria-labelledby={id}><title id={id}>{`${label}: ${rows.map(x => `${x.label} ${x.credits}`).join(', ')}`}</title>
        {Array.from({ length: RING }, (_, i) => { const p = ((i + 0.5) / RING) * 100, x = parts.find(y => p >= y.from && p < y.from + y.pct), a = (i / RING) * 2 * Math.PI - Math.PI / 2; return <circle key={i} cx={21 + r * Math.cos(a)} cy={21 + r * Math.sin(a)} r="1.05" fill={x?.c ?? 'var(--dot2)'} fillOpacity={x?.dim ? 0.55 : 1} /> })}
        <text x="21" y="21.2" textAnchor="middle" className="n-donut-n">{total}</text><text x="21" y="25.6" textAnchor="middle" className="n-donut-l">credits</text></svg>
      <ul>{parts.map((x, i) => <li key={i}><i style={{ background: x.c, opacity: x.dim ? 0.55 : 1 }} /><span>{x.label}</span><b>{x.credits}</b></li>)}</ul>
    </div>)
}
export const Meter = ({ value, of, label }: { value: number; of: number; label: string }) => <div className="n-meter" role="img" aria-label={`${label}: ${value} of ${of}`}><i style={{ width: Math.min(100, (value / of) * 100) + '%' }} /></div>
export const Switch = ({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) => <button type="button" role="switch" aria-checked={on} aria-label={label} className="n-switch" onClick={() => set(!on)}><i /></button>
export const Pick = <T extends string>({ items, value, set, label }: { items: Array<[T, string]>; value: T; set: (v: T) => void; label: string }) => (
  <div className="n-pick" role="radiogroup" aria-label={label}>{items.map(([v, t]) => <button type="button" key={v} role="radio" aria-checked={v === value} className={v === value ? 'on' : ''} onClick={() => set(v)}>{t}</button>)}</div>)
export const Field = ({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) => <div className="n-field"><label htmlFor={id}>{label}</label>{children}{hint && <small>{hint}</small>}</div>
export const useAgent = () => { const { all: data } = useStore(), person = usePerson(); return (id: string | null) => { const a = data.agents.find(x => x.id === id); return a ? { ...a, name: a.owner === data.me ? `Your ${a.tool}` : `${person(a.owner).name}'s ${a.tool}` } : undefined } }

/** A button that waits for the answer: it cannot be pressed twice, and it says so while it works. */
export function Do({ run, children, className = 'n-btn', wait, disabled, ask }: { run: () => Promise<unknown> | void; children: ReactNode; className?: string; wait?: string; disabled?: boolean; /** ask once more before doing something that cannot be undone */ ask?: string }) {
  const [busy, setBusy] = useState(false), [sure, setSure] = useState(false)
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 5000); return () => clearTimeout(t) }, [sure])
  const press = async () => { if (ask && !sure) { setSure(true); return } setSure(false); setBusy(true); try { await run() } finally { setBusy(false) } }
  return <button type="button" className={className} disabled={disabled || busy} aria-busy={busy} onClick={press}>{busy ? wait ?? 'One moment' : sure ? ask : children}</button>
}
/** A form whose submit waits for the answer. */
export function Form({ run, children, className = 'o-form', button, wait, disabled, big, extra }: { run: () => Promise<unknown>; children?: ReactNode; className?: string; button: string; wait?: string; disabled?: boolean; big?: boolean; extra?: ReactNode }) {
  const [busy, setBusy] = useState(false)
  return <form className={className} aria-busy={busy} onSubmit={async e => { e.preventDefault(); if (busy) return; setBusy(true); try { await run() } finally { setBusy(false) } }}>{children}<div style={{ display: 'flex', gap: 10 }}><button className={'n-btn go' + (big ? ' big full' : '')} disabled={disabled || busy}>{busy ? wait ?? 'One moment' : button}</button>{extra}</div></form>
}
export type Say = { kind: 'ok' | 'bad'; text: string } | null
export function Toast({ say, close }: { say: Say; close: () => void }) {
  useEffect(() => { if (!say) return; const t = setTimeout(close, say.kind === 'bad' ? 12_000 : 6000); return () => clearTimeout(t) }, [say]) // eslint-disable-line react-hooks/exhaustive-deps
  const it = <div aria-live="assertive">{say && <div className={'n-toast ' + say.kind} role={say.kind === 'bad' ? 'alert' : 'status'}><span>{say.text}</span><button className="rv-x" aria-label="Close" onClick={close}>{I.x}</button></div>}</div>
  // An open card covers the page, so the message has to be inside it to be seen.
  const card = say && document.querySelector('dialog[open]')
  return card ? createPortal(it, card) : it
}
export function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState<null | 'ok' | 'no'>(null)
  return <button type="button" className="n-btn sm" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone('ok') } catch { setDone('no') } setTimeout(() => setDone(null), 2500) }}>{I.copy}{done === 'ok' ? 'Copied' : done === 'no' ? 'Select it and copy' : label}</button>
}

export type Theme = 'dark' | 'light'
export const themeNow = (): Theme => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')
/** Dark or light, in words, on every page. The choice is remembered on this computer. */
export function ThemeSwitch({ full, one }: { full?: boolean; /** one button that flips, where there is no room for two */ one?: boolean }) {
  const [t, set] = useState<Theme>(themeNow)
  useEffect(() => { const h = () => set(themeNow()); window.addEventListener('aurora:theme', h); return () => window.removeEventListener('aurora:theme', h) }, [])
  const pick = (v: Theme) => { document.documentElement.dataset.theme = v; try { localStorage.setItem('aurora-theme', v) } catch { /* private window: not remembered */ } window.dispatchEvent(new Event('aurora:theme')) }
  if (one) { const to = t === 'dark' ? 'light' : 'dark', say = to === 'light' ? 'Light colours' : 'Dark colours'; return <button type="button" className="n-link" aria-label={say} title={say} onClick={() => pick(to)}>{to === 'light' ? I.day : I.night}</button> }
  return <div className={'n-pick theme' + (full ? ' full' : '')} role="radiogroup" aria-label="Colours">{(['dark', 'light'] as const).map(v => <button type="button" key={v} role="radio" aria-checked={t === v} className={t === v ? 'on' : ''} onClick={() => pick(v)}>{v === 'dark' ? I.night : I.day}{v === 'dark' ? 'Dark' : 'Light'}</button>)}</div>
}
