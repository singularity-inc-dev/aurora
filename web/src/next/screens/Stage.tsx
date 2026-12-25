import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { sketchOf, type Chart } from '../dots'
import { still } from '../motion'
import { Face, I } from '../ui'
import { HOME, World, type Folder, type Look } from '../world'

const DARK = ['#34D982', '#4AA8FF', '#FF5E93', '#FFB83D', '#A97DFF', '#FF7B57', '#35D6CB', '#7D8DFF', '#EC70DE', '#B2E04A', '#FF5663', '#FFDA4D', '#78D3FF'], LIGHT = ['#12B061', '#1E86EA', '#EF3F79', '#F09A0B', '#8653F0', '#F15C33', '#0FAEA3', '#5568F2', '#D048C0', '#7FB51B', '#E53645', '#D9AE12', '#35A9E6']
export const isLight = () => document.documentElement.dataset.theme === 'light'
/** The colour of a part. The same number is the same colour on the box, on the model and in the list. */
export const landHue = (i: number) => (isLight() ? LIGHT : DARK)[i % DARK.length]
export const useTheme = () => { const [t, set] = useState(isLight()); useEffect(() => { const h = () => set(isLight()); window.addEventListener('aurora:theme', h); return () => window.removeEventListener('aurora:theme', h) }, []); return t }
const lookOf = (): Look => (isLight() ? { text: '#14181A', ground: '#B9BBB6', mute: '#B4B7B2', light: true } : { text: '#FFFFFF', ground: '#5A5F5D', mute: '#5A605E', light: false })
const mix = (a: string, b: string, k: number) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * k + parseInt(b.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('')
/** The top and the edge of a tray: a breath of the part's own colour, or plain when the colours mean something else. */
const trayOf = (i: number, tinted: boolean): [string, string] => (isLight() ? tinted ? [mix(landHue(i), '#FFFFFF', 0.17), mix(landHue(i), '#D9DBD6', 0.3)] : ['#ECEDE9', '#D3D5D0'] : tinted ? [mix(landHue(i), '#141617', 0.17), mix(landHue(i), '#060707', 0.13)] : ['#1D2021', '#0E1010'])
const many = (n: number) => `${n.toLocaleString('en-GB')} ${n === 1 ? 'file' : 'files'}`
function fit(c: HTMLCanvasElement, w: number, h: number) { const k = Math.min(2.5, devicePixelRatio || 1); if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k) } const g = c.getContext('2d'); g?.setTransform(k, 0, 0, k, 0, 0); return g }

/** The small model on a project's box. It stands still, and turns while someone points at the box. */
export function Sketch({ parts }: { parts: Array<[string, number]> }) {
  const cv = useRef<HTMLCanvasElement>(null), light = useTheme(), key = JSON.stringify(parts)
  useEffect(() => {
    const c = cv.current; if (!c) return; const chart = sketchOf(parts), w = new World(chart, [], new Array(chart.of.length).fill(0)), card = c.closest('.pm-card') ?? c; w.margin = 6; w.pad = 30; w.look = lookOf(); w.trays = chart.lands.map((_, i) => trayOf(i, true)); w.now.split = w.to.split = 0.34
    w.paint(i => ({ colour: landHue(chart.land[i]), strong: 1 }), () => true)
    let id = 0, on = false, t = performance.now(); const calm = still()
    const step = (now: number) => { const dt = Math.max(0, Math.min(0.05, (now - t) / 1000)); t = now; w.w = c.clientWidth; w.h = c.clientHeight; if (on) w.to.yaw += dt * 0.5; const more = w.step(dt, calm), g = fit(c, w.w, w.h); if (g) w.draw(g); id = on || more ? requestAnimationFrame(step) : 0 }
    const go = () => { if (!id) { t = performance.now(); id = requestAnimationFrame(step) } }, over = () => { if (!calm) { on = true; go() } }, out = () => { on = false }
    go(); card.addEventListener('pointerenter', over); card.addEventListener('pointerleave', out); card.addEventListener('focusin', over); card.addEventListener('focusout', out)
    const o = typeof ResizeObserver === 'function' ? new ResizeObserver(go) : null; o?.observe(c)
    return () => { cancelAnimationFrame(id); o?.disconnect(); card.removeEventListener('pointerenter', over); card.removeEventListener('pointerleave', out); card.removeEventListener('focusin', over); card.removeEventListener('focusout', out) }
  }, [key, light]) // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={cv} className="pm-sketch" aria-hidden="true" />
}

/** Small tabs in one bar. The light part slides to the tab that is chosen. */
export function Seg<T extends string>({ label, value, set, items }: { label: string; value: T; set: (v: T) => void; items: Array<readonly [T, string]> }) {
  const box = useRef<HTMLDivElement>(null), [at, setAt] = useState<{ x: number; w: number } | null>(null)
  useLayoutEffect(() => { const b = box.current!, m = () => { const e = b.querySelector<HTMLElement>('[aria-checked=true]'); if (e) setAt({ x: e.offsetLeft, w: e.offsetWidth }) }; m(); if (typeof ResizeObserver !== 'function') return; const o = new ResizeObserver(m); o.observe(b); return () => o.disconnect() }, [value])
  const step = (d: number) => { const i = items.findIndex(x => x[0] === value), n = items[(i + d + items.length) % items.length][0]; set(n); requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('[aria-checked=true]')?.focus()) }
  return <div className="sg" role="radiogroup" aria-label={label} ref={box} onKeyDown={e => { if (e.key === 'ArrowRight') { e.preventDefault(); step(1) } else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1) } }}>{at && <i style={{ transform: `translateX(${at.x}px)`, width: at.w }} />}{items.map(([v, t]) => <button type="button" key={v} role="radio" aria-checked={v === value} tabIndex={v === value ? 0 : -1} onClick={() => set(v)}>{t}</button>)}</div>
}
const Flip = ({ on, set, children, className = '' }: { on: boolean; set: (v: boolean) => void; children: string; className?: string }) => <button type="button" role="switch" aria-checked={on} className={'fl ' + className} onClick={() => set(!on)}>{children}<i /></button>

/** One change in the history, oldest first. */
export interface Tale { files: number[]; who: string; name: string; what: string; when: string }
interface StageProps { chart: Chart; paths: string[]; heights: number[]; colour: (i: number) => [string, number]; lit: (i: number) => boolean; /** files an agent changes right now */ live: Map<number, string>; file: number | null; part: number | null; pickFile: (i: number | null) => void; pickPart: (i: number | null) => void; tell: (i: number) => { title: string; sub: string }; /** changes when the colours or the lit files change */ redraw: string; /** the colours are those of the parts */ tint: boolean; tales: Tale[]; /** what floats above the model */ top: ReactNode; /** the panel beside it, and whether it is open */ side: ReactNode; open: boolean }
/** The whole code as a small model on trays: turn it with a drag, move its parts apart, press a dot to read its history, or play how it was built. */
export function Stage({ chart, paths, heights, colour, lit, live, file, part, pickFile, pickPart, tell, redraw, tint, tales, top, side, open }: StageProps) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), names = useRef<Array<HTMLButtonElement | null>>([]), subs = useRef<Array<HTMLSpanElement | null>>([])
  const [dim, setDim] = useState({ w: 0, h: 0 }), [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null), [turning, setTurning] = useState(false), [apart, setApart] = useState(false), [flat, setFlat] = useState(false), [named, setNamed] = useState(true), [folders, setFolders] = useState<Folder[]>([]), [play, setPlay] = useState<{ k: number; on: boolean } | null>(null), telling = play !== null
  const small = dim.w < 560, wideOne = dim.w >= 860, beside = open && wideOne, world = useMemo(() => { const w = new World(chart, paths, heights); if (!still()) { w.now.yaw = HOME.yaw + 0.95; w.now.tilt = 1.25; w.slow = true } return w }, [chart, heights]) // eslint-disable-line react-hooks/exhaustive-deps
  const sides = useRef(new Map<string, { k: number; dx: number; dy: number; x: number; y: number }>()), wake = useRef(() => {}), turn = useRef(turning), show = useRef(named); turn.current = turning; show.current = named
  useLayoutEffect(() => { const b = box.current!, m = () => setDim({ w: b.clientWidth, h: b.clientHeight }); m(); if (typeof ResizeObserver !== 'function') return; const o = new ResizeObserver(m); o.observe(b); return () => o.disconnect() }, [])
  useEffect(() => { world.look = lookOf(); world.trays = chart.lands.map((_, i) => trayOf(i, tint)); world.paint(i => { const [c, a] = tint && chart.land[i] === part ? [landHue(part + world.folderOf(i) * 4), 1] : colour(i); return { colour: c, strong: a } }, lit); wake.current() }, [world, redraw, tint, part]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { world.w = dim.w; world.h = dim.h; world.room = beside ? dim.w - 332 : dim.w; world.mx = world.room / 2; world.margin = small ? 12 : 34; world.pad = (small ? 176 : 172) + (telling ? 58 : 0); world.up = (small ? 12 : 14) + (telling ? 29 : 0); world.part = part ?? -1; world.to.split = apart ? 0.95 : HOME.split; world.to.tilt = flat ? 1.5 : HOME.tilt; setFolders(part === null ? [] : world.foldersOf(part)); wake.current() }, [world, dim, small, beside, part, apart, flat, telling])
  useEffect(() => { world.file = file ?? -1; world.live = new Set(live.keys()); wake.current() }, [world, file, live])

  // The history: every change lights its files for a moment, and what was touched stays lit.
  const pace = Math.max(110, Math.min(700, 11_000 / Math.max(1, tales.length)))
  const tellAt = useCallback((k: number) => { world.tell(true); for (let i = 0; i < k; i++) world.touch(tales[i].files); if (k > 0) { world.hot.forEach((h, i) => { if (h > -99) world.hot[i] = h - 3 }); world.touch(tales[k - 1].files) } wake.current() }, [world, tales])
  const begin = () => { pickPart(null); pickFile(null); world.tell(true); setPlay({ k: 0, on: true }) }, end = () => { world.tell(false); setPlay(null); wake.current() }
  useEffect(() => { if (!play?.on) return; if (play.k >= tales.length) { setPlay({ k: tales.length, on: false }); return } const t = setTimeout(() => { world.touch(tales[play.k].files); wake.current(); setPlay({ k: play.k + 1, on: true }) }, play.k ? pace : 700); return () => clearTimeout(t) }, [play, tales, world, pace])
  useEffect(() => { world.tell(false); setPlay(null) }, [world, redraw]) // eslint-disable-line react-hooks/exhaustive-deps
  const tale = play && play.k > 0 ? tales[play.k - 1] : null

  // One loop for the view, the dots and the names. It rests when nothing moves.
  useEffect(() => {
    sides.current.clear(); let id = 0, t = performance.now(), idle = 0, seen = true; const calm = still()
    const step = (now: number) => {
      id = 0; const c = cv.current; if (!c || !seen || !world.w || document.hidden) return; const dt = Math.max(0, Math.min(0.05, (now - t) / 1000)); t = now
      if (turn.current && !calm && !held.current && !inside.current) world.to.yaw += dt * 0.14
      world.calm = calm; const more = world.step(dt, calm), g = fit(c, world.w, world.h); if (!g) return; world.draw(g); idle = more || held.current ? 0 : idle + 1
      // A name stands next to its part, on the side where it covers the fewest other dots, and glides when that side changes.
      const taken: Array<[number, number, number, number]> = [], H = 24, ease = calm ? 1 : 1 - Math.exp(-dt * 9); let glide = false
      const put = (el: HTMLElement | null, key: string, spots: Array<[number, number]>, on: boolean, land: number, few: number) => {
        if (!el) return; const w = el.offsetWidth || 60, was = sides.current.get(key); let best = -1, cost = Infinity
        if (on) spots.forEach(([cx, y], k) => { const x = Math.max(8, Math.min((world.room || world.w) - w - 8, cx - w / 2)); if (taken.some(([a, b, p, q]) => x < a + p + 3 && x + w + 3 > a && y < b + q + 2 && y + H + 2 > b) || y < 56 || y > world.h - 92) return; const c = (land < 0 ? 0 : world.covers(land, x, y, w, H)) + k * 0.4 - (was?.k === k ? 1.6 : 0); if (c < cost) { cost = c; best = k } })
        if (cost > few) best = -1; el.classList.toggle('off', best < 0); if (best < 0) { sides.current.delete(key); return }
        const [cx, y] = spots[best], x = Math.max(8, Math.min((world.room || world.w) - w - 8, cx - w / 2)); taken.push([x, y, w, H]); const o = was ? { k: best, dx: was.dx + (was.k === best ? 0 : was.x - x), dy: was.dy + (was.k === best ? 0 : was.y - y), x, y } : { k: best, dx: 0, dy: 0, x, y }; o.dx *= 1 - ease; o.dy *= 1 - ease; if (Math.abs(o.dx) + Math.abs(o.dy) > 0.5) glide = true; sides.current.set(key, o)
        el.style.transform = `translate(${(x + o.dx).toFixed(1)}px,${(y + o.dy).toFixed(1)}px)` }
      const order = world.spots.map((s, i) => ({ i, s })).sort((a, b) => (b.i === world.over ? 1 : 0) - (a.i === world.over ? 1 : 0) || b.s.wide - a.s.wide)
      for (const { i, s } of order) { const w = names.current[i]?.offsetWidth ?? 60, m = (s.top + s.y) / 2 - H / 2; put(names.current[i], 'n' + i, [[s.x, s.y + 4], [s.x, s.top - H - 4], [s.left - w / 2 - 6, m], [s.right + w / 2 + 6, m]], world.part < 0 && (show.current || i === world.over), i, i === world.over ? 999 : 6) }
      world.folders.map((f, i) => ({ f, i })).sort((a, b) => b.f.n - a.f.n).forEach(({ f, i }) => put(subs.current[i], 'f' + i, [[f.x, f.y + 4], [f.x, f.y + 32]], show.current, -1, 999))
      if (more || glide || held.current || (turn.current && !calm) || (world.live.size && !calm) || (world.story && idle < 160) || idle < 4) id = requestAnimationFrame(step)
    }
    wake.current = () => { idle = 0; if (!id) { t = performance.now(); id = requestAnimationFrame(step) } }; wake.current()
    const back = () => { if (!document.hidden) wake.current() }; document.addEventListener('visibilitychange', back)
    const eye = typeof IntersectionObserver === 'function' ? new IntersectionObserver(e => { seen = e[0].isIntersecting; if (seen) wake.current() }) : null; if (box.current) eye?.observe(box.current)
    return () => { cancelAnimationFrame(id); id = -1; document.removeEventListener('visibilitychange', back); eye?.disconnect(); wake.current = () => {} }
  }, [world])
  useEffect(() => { wake.current() }, [turning, named])

  // One finger or the mouse turns it, two fingers or the wheel come closer. A press without a move picks a file.
  const held = useRef(false), inside = useRef(false), fingers = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0), pinch = useRef(0), OVER = '.cm-dock,.cm-glass,.cm-top,.cm-tale,.cm-lab'
  const zoomBy = (k: number) => { world.to.zoom = Math.max(0.6, Math.min(3, world.to.zoom * k)); wake.current() }, spot = (e: { clientX: number; clientY: number }) => { const b = box.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top } }
  useEffect(() => { const b = box.current!, w = (e: WheelEvent) => { if ((e.target as HTMLElement).closest('.cm-dock,.cm-glass')) return; e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.0014)) }; b.addEventListener('wheel', w, { passive: false }); return () => b.removeEventListener('wheel', w) }, [world]) // eslint-disable-line react-hooks/exhaustive-deps
  const down = (e: React.PointerEvent) => { if ((e.target as HTMLElement).closest(OVER)) return; fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); held.current = true; world.slow = false; moved.current = fingers.current.size > 1 ? 99 : 0; pinch.current = 0; try { box.current!.setPointerCapture(e.pointerId) } catch { /* the finger is gone already */ } wake.current() }
  const move = (e: React.PointerEvent) => {
    const f = fingers.current.get(e.pointerId)
    if (f) { const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY; moved.current += Math.abs(dx) + Math.abs(dy)
      if (fingers.current.size === 2) { const [a, b] = [...fingers.current.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch.current) zoomBy(d / pinch.current); pinch.current = d } else if (moved.current > 5) { world.to.yaw -= dx * 0.0085; if (e.pointerType !== 'touch') { world.to.tilt = Math.max(0.35, Math.min(1.5, world.to.tilt + dy * 0.006)); if (flat && world.to.tilt < 1.42) setFlat(false) } if (hover) setHover(null); world.hover = -1 }
      return }
    if (e.pointerType === 'touch') return; const p = spot(e), i = (e.target as HTMLElement).closest(OVER) ? -1 : world.hit(p.x, p.y); if (i !== world.hover) { world.hover = i; wake.current(); setHover(i < 0 ? null : { i, ...p }) }
  }
  const up = (e: React.PointerEvent) => { if (!fingers.current.delete(e.pointerId)) return; if (fingers.current.size) return; held.current = false; if (moved.current <= 5 && e.type === 'pointerup') { const p = spot(e), i = world.hit(p.x, p.y); pickFile(i < 0 ? null : i); setHover(null) } }
  const next = (d: number) => { const list = part === null ? paths.map((_, i) => i) : chart.lands[part].part.files, i = file === null ? -1 : list.indexOf(file); pickFile(list[(i + d + list.length) % list.length]) }, look = (yaw: number, tilt = 0) => { world.to.yaw += yaw; world.to.tilt = Math.max(0.35, Math.min(1.5, world.to.tilt + tilt)); wake.current() }
  const keys = (e: React.KeyboardEvent) => {
    if (e.target !== box.current) return; const k = e.key, s = e.shiftKey
    if (s && k.startsWith('Arrow')) { e.preventDefault(); look(k === 'ArrowLeft' ? 0.25 : k === 'ArrowRight' ? -0.25 : 0, k === 'ArrowUp' ? 0.14 : k === 'ArrowDown' ? -0.14 : 0) }
    else if (k === 'ArrowRight' || k === 'ArrowDown') { e.preventDefault(); next(1) } else if (k === 'ArrowLeft' || k === 'ArrowUp') { e.preventDefault(); next(-1) } else if (k === '+' || k === '=') zoomBy(1.25); else if (k === '-') zoomBy(0.8); else if (k === ' ') { e.preventDefault(); setTurning(v => !v) }
    else if (k === 'Enter' && file !== null && part === null) pickPart(chart.land[file]); else if (k === 'Escape') { if (play) end(); else if (file !== null) pickFile(null); else pickPart(null) }
  }
  const lift = (i: number) => ({ onPointerEnter: () => { world.over = i; wake.current() }, onPointerLeave: () => { world.over = -1; wake.current() }, onFocus: () => { world.over = i; wake.current() }, onBlur: () => { world.over = -1; wake.current() } })
  return (<>
    <div className={'cm-stage' + (beside ? ' with' : '')} ref={box} tabIndex={0} role="application" aria-label="The code as dots in 3D. Arrow keys go from file to file, Shift and an arrow turns it, plus and minus come closer or go away, Enter opens a part, Escape goes back." onKeyDown={keys} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerEnter={e => { if (e.pointerType === 'mouse') inside.current = true }} onPointerLeave={() => { inside.current = false; world.hover = -1; setHover(null); wake.current() }}
      onDoubleClick={e => { if ((e.target as HTMLElement).closest(OVER)) return; const p = spot(e), i = world.hit(p.x, p.y); if (i >= 0 && part === null) pickPart(chart.land[i]) }} style={{ cursor: hover ? 'pointer' : undefined }}>
      <canvas ref={cv} style={{ width: dim.w, height: dim.h }} />
      {chart.lands.map((l, i) => <button type="button" key={l.part.id} ref={e => { names.current[i] = e }} className="cm-lab off" onClick={() => { world.over = -1; pickPart(i) }} {...lift(i)} aria-label={`${l.part.name}, ${many(l.part.files.length)}. Open it.`}>{l.part.name}<span className="num">{l.part.files.length}</span></button>)}
      {folders.length > 1 && folders.map((f, i) => <span key={part + f.name} ref={e => { subs.current[i] = e }} className="cm-lab off still">{f.name || 'Files'}<span className="num">{f.n}</span></span>)}
      <div className="cm-top">{top}</div>
      {beside && side}
      {play ? <div className="cm-dock story" role="group" aria-label="How it was built">
          <button type="button" className="ic" aria-label={play.on ? 'Pause' : 'Play'} onClick={() => { if (play.on) setPlay({ ...play, on: false }); else if (play.k >= tales.length) begin(); else setPlay({ ...play, on: true }) }}>{play.on ? PAUSE : PLAY}</button>
          <input type="range" aria-label="Where in the history" min={0} max={tales.length} value={play.k} style={{ '--at': (play.k / Math.max(1, tales.length)) * 100 + '%' } as CSSProperties} onChange={e => { const k = Number(e.target.value); tellAt(k); setPlay({ k, on: false }) }} />
          <span className="num cm-when">{tale ? tale.when : 'Start'}</span><button type="button" className="ic" aria-label="Close the history" onClick={end}>{I.x}</button></div>
        : <div className="cm-dock" role="group" aria-label="View">
          <Seg label="View" value={flat ? 'top' : '3d'} set={v => setFlat(v === 'top')} items={[['3d', '3D'], ['top', 'Top']]} />
          <Flip on={apart} set={setApart}>Apart</Flip><Flip on={named} set={setNamed}>Names</Flip><Flip on={turning} set={setTurning} className="big">Turn</Flip>
          {tales.length > 1 && <button type="button" className="cm-play" onClick={begin} aria-label="Play how it was built">{PLAY}<span>History</span></button>}</div>}
      {tale && <div className="cm-tale" key={play!.k} aria-live="off"><Face who={tale.who} size={28} /><div><b>{tale.what}</b><span>{tale.name}, {many(tale.files.length)}</span></div></div>}
      {hover && !play && <Tip {...tell(hover.i)} x={hover.x} y={hover.y} w={world.room || dim.w} />}
    </div>
    {dim.w > 0 && !wideOne && side}</>)
}
const ico = (d: string, full = false) => <svg viewBox="0 0 20 20" width="15" height="15" fill={full ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>, PAUSE = ico('M7 5v10M13 5v10'), PLAY = ico('M7 4.500v11l8.500-5.500z', true)
const Tip = ({ title, sub, x, y, w }: { title: string; sub: string; x: number; y: number; w: number }): ReactNode => <div className={'cm-tip' + (y < 130 ? ' low' : '')} style={{ left: Math.max(150, Math.min(w - 150, x)), top: y }}><b>{title}</b><span>{sub}</span></div>
