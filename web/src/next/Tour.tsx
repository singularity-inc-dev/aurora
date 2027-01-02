import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PLACES, WELCOME, type TourStep, type Update, type Welcome } from '../../api/_lib/tour'
import { still } from './motion'
import Mind from './Hardy'
import { go, pageNow, usePage, useStore } from './store'
import { Lockup } from './screens/Outside'
import { I } from './ui'

/** What can be shown: the welcome for new people, or one update. `trial` is the admin looking at it before anybody else does. */
export type Show = { kind: 'welcome'; welcome: Welcome; trial?: boolean } | { kind: 'update'; update: Pick<Update, 'title' | 'note' | 'hardy' | 'steps'> & { id?: string }; trial?: boolean }
const ASK = 'aurora-show', NEVER = ['setup', 'pay', 'paid', 'cancelled', 'refund', 'handover', 'review'], MARK = 'aurora-seen-'
export const show = (s: Show) => window.dispatchEvent(new CustomEvent(ASK, { detail: s }))

/** The place in the menu, or "More" on a phone when the page is not one of the four at the thumb. */
function spot(to: string): HTMLElement | null {
  const seen = (e: HTMLElement | null) => (e && e.getClientRects().length ? e : null)
  return seen(document.querySelector<HTMLElement>(`.n-side nav a[href="#${to}"]`)) ?? seen(document.querySelector<HTMLElement>(`.n-tabbar a[href="#${to}"]`)) ?? seen(document.querySelector<HTMLElement>('.n-tabbar button'))
}

/** One stop: a light around the place in the menu, and a card that says what it is. The line under the card runs down and then the next stop opens. */
function Stops({ steps, seconds, done }: { steps: TourStep[]; seconds: number; done: () => void }) {
  const [n, setN] = useState(0), [hold, setHold] = useState(still), [over, setOver] = useState(false), [away, setAway] = useState(false), [box, setBox] = useState<DOMRect | null>(null), card = useRef<HTMLDivElement>(null), s = steps[n], last = n === steps.length - 1
  useEffect(() => { go(s.to) }, [s.to])
  useEffect(() => { card.current?.focus({ preventScroll: true }) }, [n])
  useLayoutEffect(() => {
    const look = () => { const e = spot(s.to); e?.scrollIntoView?.({ block: 'nearest' }); setBox(e?.getBoundingClientRect() ?? null) }
    look(); const late = setTimeout(look, 260); addEventListener('resize', look); addEventListener('scroll', look, true)
    return () => { clearTimeout(late); removeEventListener('resize', look); removeEventListener('scroll', look, true) }
  }, [s.to])
  useEffect(() => { const f = () => setAway(document.hidden); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f) }, [])
  const next = () => (last ? done() : setN(n + 1)), back = () => setN(Math.max(0, n - 1)), low = !!box && box.top > innerHeight / 2 && innerWidth <= 820
  const where = !box ? { left: '50%', bottom: 24, transform: 'translateX(-50%)' } : low ? { left: 16, right: 16, bottom: innerHeight - box.top + 18 } : { left: box.right + 18, top: Math.max(16, Math.min(box.top - 20, innerHeight - 280)) }
  return (<div className="to" onKeyDown={e => { if (e.key === 'Escape') done(); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft') back() }}>
    {box ? <i className="to-light" aria-hidden="true" style={{ left: box.left - 4, top: box.top - 4, width: box.width + 8, height: box.height + 8 }} /> : <i className="to-shade" aria-hidden="true" />}
    <div key={n} ref={card} className="to-card" role="dialog" aria-modal="true" aria-labelledby="to-t" aria-describedby="to-p" tabIndex={-1} style={where} onPointerEnter={e => { if (e.pointerType === 'mouse') setOver(true) }} onPointerLeave={() => setOver(false)}>
      <div className="to-top"><span className="cap num">{n + 1} of {steps.length}</span><button type="button" className="n-icon" aria-label="Close the tour" onClick={done}>{I.x}</button></div>
      <h2 id="to-t">{s.title}</h2><p id="to-p">{s.text}</p>
      <div className="to-act">{!last && <button type="button" className="to-hold" onClick={() => setHold(!hold)}>{hold ? 'Play' : 'Pause'}</button>}<button type="button" className="n-btn sm" disabled={!n} onClick={back}>Previous</button><button type="button" className="n-btn sm go" onClick={next}>{last ? 'Done' : 'Next'}</button></div>
      {!last && !still() && <div className={'to-bar' + (hold || over || away ? ' hold' : '')} aria-hidden="true"><i style={{ animationDuration: seconds + 's' }} onAnimationEnd={next} /></div>}
    </div></div>)
}

/** The note that comes first: from the Aurora team, and a shorter one from Hardy. */
function Note({ s, start, shut }: { s: Show; start: (() => void) | null; shut: () => void }) {
  const box = useRef<HTMLDialogElement>(null), w = s.kind === 'welcome', note = w ? s.welcome.hello : s.update.note, hardy = w ? s.welcome.hardy : s.update.hardy
  useEffect(() => { const d = box.current; if (d && !d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', '') } }, [])
  return (<dialog ref={box} className="to-note" aria-labelledby="tn-t" onCancel={e => { e.preventDefault(); shut() }}>
    <div className="to-hi"><Lockup size={26} /><h1 id="tn-t">{w ? 'Welcome to Aurora' : s.update.title}</h1><p>{note}</p><p className="to-by">The Aurora team</p></div>
    {hardy && <div className="to-hardy"><Mind size={52} live agents={3} label="Hardy" /><div><p>{hardy}</p><span className="cap">Hardy</span></div></div>}
    <footer>{start ? <><button type="button" className="n-btn quiet" onClick={shut}>{w ? 'Skip the tour' : 'Not now'}</button><button type="button" className="n-btn go" autoFocus onClick={start}>{w ? 'Show me around' : 'Show me'}</button></> : <button type="button" className="n-btn go" autoFocus onClick={shut}>Got it</button>}</footer>
  </dialog>)
}

/** Decides when something is shown. Never in the middle of a payment, a set-up or a plan; an update that arrives while somebody works waits as one line on top. */
export function Tour() {
  const { all, act } = useStore(), t = all.tour, page = usePage(), mine = MARK + (all.email.address ?? all.me), [now, setNow] = useState<Show | null>(null), [walk, setWalk] = useState(false), came = useRef<string | null>(null), from = useRef('')
  const [told, setTold] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(mine) ?? '[]') as string[] } catch { return [] } })
  const due: Show | null = t.first && !told.includes('welcome') ? { kind: 'welcome', welcome: t.welcome } : (() => { const u = t.updates.find(x => !told.includes(x.id)); return u ? { kind: 'update', update: u } : null })()
  const key = due ? (due.kind === 'welcome' ? 'welcome' : due.update.id!) : '', busy = NEVER.some(x => page === x || page.startsWith(x + '-'))
  const open = useCallback((s: Show) => { from.current = pageNow(); setWalk(false); setNow(s) }, [])
  useEffect(() => { const f = (e: Event) => open((e as CustomEvent<Show>).detail); window.addEventListener(ASK, f); return () => window.removeEventListener(ASK, f) }, [open])
  // Opens by itself on a fresh look or when another page is opened, never under somebody's hands.
  useEffect(() => { const moved = came.current !== page; came.current = page; if (due && !now && !busy && moved) open(due) }, [page, key, busy]) // eslint-disable-line react-hooks/exhaustive-deps
  const mark = (s: Show | null) => {
    const id = !s || s.trial ? null : s.kind === 'welcome' ? 'welcome' : s.update.id; if (!id || told.includes(id)) return
    const list = [...told, id].slice(-40); setTold(list); try { localStorage.setItem(mine, JSON.stringify(list)) } catch { /* the server remembers it */ }
    void act.seen(id === 'welcome' ? { welcome: true } : { update: id })
  }
  const end = () => { const s = now, toured = walk; mark(s); setNow(null); setWalk(false); if (s && toured) go(s.trial ? from.current : 'home') }
  if (now) { const steps = now.kind === 'welcome' ? WELCOME : now.update.steps; return walk ? <Stops steps={steps} seconds={t.welcome.seconds} done={end} /> : <Note s={now} start={steps.length ? () => { mark(now); setWalk(true) } : null} shut={end} /> }
  return due?.kind === 'update' && !busy ? <div className="n-news" role="status"><p><b>New in Aurora: {due.update.title}.</b></p><button type="button" className="n-btn sm" onClick={() => open(due)}>See what is new</button></div> : null
}

/** For Help: the tour again, and everything that was new lately. */
export function Again() {
  const { all } = useStore(), t = all.tour
  return <section><h2>See it again</h2><p>The tour shows every part of Aurora in about {Math.max(1, Math.round((WELCOME.length * t.welcome.seconds) / 60))} {(WELCOME.length * t.welcome.seconds) / 60 < 1.5 ? 'minute' : 'minutes'}.</p><div className="to-again"><button type="button" className="n-btn sm" onClick={() => show({ kind: 'welcome', welcome: t.welcome, trial: true })}>Start the tour</button>{t.past.slice(0, 5).map(u => <button type="button" key={u.id} className="n-btn sm quiet" onClick={() => show({ kind: 'update', update: u, trial: true })}>{u.title}</button>)}</div></section>
}
export const placeName = (to: string) => PLACES.find(p => p[0] === to)?.[1] ?? to
