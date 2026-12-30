import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { MenuButton } from '../../components/Dropdown'
import { when } from '../plan'
import { go, useStore } from '../store'
import { I } from '../ui'
import { Tile } from './Projects'
import type { Talk } from '../types'

const SHUT = 'aurora-chats-shut', day = (iso: string, now = new Date()) => { const d = new Date(iso); return Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000) }
const group = (t: Talk) => { if (t.pinned) return 'Pinned'; const d = day(t.at); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 7 ? 'This week' : d < 31 ? 'This month' : 'Earlier' }
const ORDER = ['Pinned', 'Today', 'Yesterday', 'This week', 'This month', 'Earlier']
/** Open or shut is remembered on this computer. On a small screen it starts shut and lies over the page. */
export function useChatPanel() {
  const small = () => typeof matchMedia === 'function' && matchMedia('(max-width:1100px)').matches
  const [open, set] = useState(() => { if (small()) return false; try { return localStorage.getItem(SHUT) !== '1' } catch { return true } })
  return { open, small, set: (v: boolean) => { set(v); if (!small()) try { localStorage.setItem(SHUT, v ? '0' : '1') } catch { /* not remembered */ } } }
}

/** Every past conversation of this person, newest first. Only they can see it. */
export default function Chats({ at, close, small }: { at: string; close: () => void; small: () => boolean }) {
  const { all, project, act } = useStore(), [q, setQ] = useState(''), [hits, setHits] = useState<Array<{ id: string; line: string | null }> | null>(null), [name, setName] = useState<{ id: string; text: string } | null>(null), [other, setOther] = useState(false), [sure, setSure] = useState<string | null>(null)
  const w = q.trim(); useEffect(() => { if (w.length < 2) { setHits(null); return } let on = true; const t = setTimeout(async () => { const r = await act.findTalks(w); if (on) setHits(r) }, 250); return () => { on = false; clearTimeout(t) } }, [w]) // eslint-disable-line react-hooks/exhaustive-deps
  const here = all.talks.filter(t => t.project === project.id), rest = all.talks.length - here.length, list = hits ? all.talks.filter(t => hits.some(h => h.id === t.id)) : other ? all.talks : here
  const groups = useMemo(() => ORDER.map(g => [g, list.filter(t => group(t) === g)] as const).filter(([, l]) => l.length), [list])
  const pick = (id: string) => { go('chat-' + id); if (small()) close() }
  const mark = (t: Talk) => { const j = all.jobs.filter(x => t.jobs.includes(x.id)); return j.some(x => x.state === 'stuck') ? ['bad', 'A job in it needs you'] : j.some(x => x.state === 'ready') ? ['rest', 'A finished job waits for your yes'] : j.some(x => x.state === 'working' || x.state === 'queued') ? ['now', 'A job in it is running'] : null }
  const rename = async () => { const n = name; setName(null); if (n && n.text.trim() && n.text.trim() !== all.talks.find(t => t.id === n.id)?.title) await act.saveTalk(n.id, { title: n.text.trim() }) }
  const it = <>
    <button type="button" className="ch-shade" aria-label="Close your chats" onClick={close} />
    <aside className="ch" aria-label="Your chats">
      <header><h2>Chats</h2><button type="button" className="n-icon" aria-label="Close your chats" title="Close your chats" onClick={close}>{I.side}</button></header>
      <button type="button" className="n-btn ch-new" onClick={() => { go('home'); if (small()) close(); setTimeout(() => document.getElementById('hm')?.focus(), 60) }}>{I.plus} New chat</button>
      <button type="button" className="n-btn ch-hand" onClick={() => { go('handover'); if (small()) close() }}>{I.hand} New handover</button>
      <label className="ch-q">{I.find}<span className="vh">Search your chats</span><input value={q} maxLength={80} placeholder="Search your chats" onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setQ('') }} /></label>
      <div className="ch-list">
        {groups.map(([g, l]) => <section key={g} aria-label={g}><h3>{g}</h3><ul>{l.map(t => { const m = mark(t), line = hits?.find(h => h.id === t.id)?.line
          return <li key={t.id} className={t.id === at ? 'on' : ''}>{name?.id === t.id ? <input className="n-in" autoFocus aria-label="Name of this chat" maxLength={80} value={name.text} onChange={e => setName({ id: t.id, text: e.target.value })} onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') void rename(); if (e.key === 'Escape') setName(null) }} />
            : sure === t.id ? <div className="ch-sure"><span>Delete this chat?</span><button type="button" className="n-btn sm stop" onClick={async () => { setSure(null); if (await act.dropTalk(t.id) && t.id === at) go('home') }}>Delete</button><button type="button" className="n-btn sm quiet" onClick={() => setSure(null)}>Keep</button></div>
            : <><button type="button" className="ch-row" aria-current={t.id === at} onClick={() => pick(t.id)}>{(other || hits) && all.projects.length > 1 && <Tile p={all.projects.find(p => p.id === t.project) ?? project} size={20} />}<span className="grow"><b>{t.title}</b><span className="cap">{line ?? when(t.at)}</span></span>{m && <i className={'ch-dot ' + m[0]} role="img" aria-label={m[1]} title={m[1]} />}</button>
              <MenuButton label={`More for ${t.title}`} align="right" className="ch-more" actions={[{ key: 'n', label: 'Rename', onSelect: () => setName({ id: t.id, text: t.title }) }, { key: 'p', label: t.pinned ? 'Unpin' : 'Pin', onSelect: () => void act.saveTalk(t.id, { pinned: !t.pinned }) }, { key: 'd', label: 'Delete', danger: true, onSelect: () => setSure(t.id) }]}>{I.more}</MenuButton></>}</li> })}</ul></section>)}
        {!list.length && <p className="ch-none">{hits ? `Nothing with "${w}".` : 'Your chats are kept here. Ask Hardy something or hand over a job, and it shows up.'}</p>}
        {!hits && rest > 0 && <button type="button" className="n-a ch-rest" onClick={() => setOther(!other)}>{other ? `Only ${project.name}` : `${rest} more in other projects`}</button>}
      </div>
      <p className="ch-foot cap">Only you see these. Jobs in them are seen by your team.</p>
    </aside></>
  // On a small screen it lies over everything, so it may not live inside a part of the page that moves or scrolls.
  return small() ? createPortal(it, document.body) : it
}
