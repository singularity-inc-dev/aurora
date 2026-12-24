import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { sketchOf, type Chart } from '../dots'
import { Dots } from '../dotfont'
import { still } from '../motion'
import { I } from '../ui'
import { HOME, World, type Folder, type Look } from '../world'

const DARK = ['#2BFF6A', '#19C3FF', '#FF3EA5', '#FFB300', '#9B5CFF', '#FF5A36', '#12F0C8', '#4D7CFF', '#F04DFF', '#B9FF2B', '#FF2E5F', '#FFE03D', '#5FE3FF'], LIGHT = ['#00A843', '#0089E0', '#E6007E', '#E08600', '#6D2BFF', '#F03A12', '#009E86', '#2450FF', '#B800D6', '#5E9E00', '#D9003C', '#B38A00', '#007FA3']
export const isLight = () => document.documentElement.dataset.theme === 'light'
/** The colour of a land. The same number is the same colour on the box, on the map and in the callout. */
export const landHue = (i: number) => (isLight() ? LIGHT : DARK)[i % DARK.length]
export const useTheme = () => { const [t, set] = useState(isLight()); useEffect(() => { const h = () => set(isLight()); window.addEventListener('aurora:theme', h); return () => window.removeEventListener('aurora:theme', h) }, []); return t }
const lookOf = (): Look => { const c = getComputedStyle(document.documentElement), v = (n: string, d: string) => c.getPropertyValue(n).trim() || d, light = isLight(); return { text: v('--text', '#fff'), ground: light ? '#A9AAA6' : '#565A58', accent: v('--accent', '#2BFF6A'), light } }
const many = (n: number) => `${n.toLocaleString('en-GB')} ${n === 1 ? 'file' : 'files'}`
function fit(c: HTMLCanvasElement, w: number, h: number) { const k = Math.min(2.5, devicePixelRatio || 1); if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k) } const g = c.getContext('2d'); g?.setTransform(k, 0, 0, k, 0, 0); return g }

/** The small world on a project's box. It stands still, and turns while someone points at the box. */
export function Sketch({ parts }: { parts: Array<[string, number]> }) {
  const cv = useRef<HTMLCanvasElement>(null), light = useTheme(), key = JSON.stringify(parts)
  useEffect(() => {
    const c = cv.current; if (!c) return; const chart = sketchOf(parts), w = new World(chart, [], new Array(chart.of.length).fill(2)), card = c.closest('.pm-card') ?? c; w.alive = false; w.margin = 4; w.pad = 26; w.look = lookOf(); w.now.split = w.to.split = 0.3; w.now.tilt = w.to.tilt = 0.78
    w.paint(i => ({ colour: landHue(chart.land[i]), strong: 1 }), () => true)
    let id = 0, on = false, t = performance.now(); const calm = still()
    const step = (now: number) => { const dt = Math.min(0.05, (now - t) / 1000); t = now; w.w = c.clientWidth; w.h = c.clientHeight; if (on) w.to.yaw += dt * 0.7; const more = w.step(dt, calm), g = fit(c, w.w, w.h); if (g) w.draw(g); id = on || more ? requestAnimationFrame(step) : 0 }
    const go = () => { if (!id) { t = performance.now(); id = requestAnimationFrame(step) } }, over = () => { if (!calm) { on = true; go() } }, out = () => { on = false }
    go(); card.addEventListener('pointerenter', over); card.addEventListener('pointerleave', out); card.addEventListener('focusin', over); card.addEventListener('focusout', out)
    const o = typeof ResizeObserver === 'function' ? new ResizeObserver(go) : null; o?.observe(c)
    return () => { cancelAnimationFrame(id); o?.disconnect(); card.removeEventListener('pointerenter', over); card.removeEventListener('pointerleave', out); card.removeEventListener('focusin', over); card.removeEventListener('focusout', out) }
  }, [key, light]) // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={cv} className="pm-sketch" aria-hidden="true" />
}

interface StageProps { chart: Chart; paths: string[]; heights: number[]; colour: (i: number) => [string, number]; lit: (i: number) => boolean; /** files an agent changes right now */ live: Map<number, string>; file: number | null; part: number | null; pickFile: (i: number | null) => void; pickPart: (i: number | null) => void; tell: (i: number) => { title: string; sub: string }; note: (i: number) => { when: string; text: string } | null; /** changes when the colours or the lit files change */ redraw: string; /** inside a part, every folder gets a colour of its own */ tint: boolean }
const NOTE = { w: 186, h: 62 }
/** The whole code as a small world: turn it with a drag, pull its parts away from each other, press a column to read its history. */
export function Stage({ chart, paths, heights, colour, lit, live, file, part, pickFile, pickPart, tell, note, redraw, tint }: StageProps) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), cards = useRef<Array<HTMLButtonElement | null>>([]), names = useRef<Array<HTMLSpanElement | null>>([])
  const [dim, setDim] = useState({ w: 0, h: 0 }), [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null), [spin, setSpin] = useState(!still()), [split, setSplit] = useState(HOME.split), [flat, setFlat] = useState(false), [touched, setTouched] = useState(false), [folders, setFolders] = useState<Folder[]>([])
  const sides = dim.w >= 760 && part === null, flags = dim.w >= 420 && dim.w < 760 && part === null, world = useMemo(() => new World(chart, paths, heights), [chart, heights]) // eslint-disable-line react-hooks/exhaustive-deps
  const wake = useRef((_again?: boolean) => {}), turn = useRef(spin); turn.current = spin
  useLayoutEffect(() => { const b = box.current!, m = () => setDim({ w: b.clientWidth, h: b.clientHeight }); m(); if (typeof ResizeObserver !== 'function') return; const o = new ResizeObserver(m); o.observe(b); return () => o.disconnect() }, [])
  useEffect(() => { world.look = lookOf(); world.paint(i => { const [c, a] = tint && chart.land[i] === part ? [landHue(part + world.folderOf(i) * 4), 1] : colour(i); return { colour: c, strong: a } }, lit); wake.current() }, [world, redraw, tint, part]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { world.w = dim.w; world.h = dim.h; world.margin = sides ? NOTE.w + 22 : 14; world.pad = dim.w < 420 ? 170 : flags ? 290 : 130; world.up = dim.w < 420 ? 42 : flags ? 34 : part === null ? 18 : 30; world.part = part ?? -1; world.to.split = split; world.to.tilt = flat ? 1.5 : HOME.tilt; setFolders(part === null ? [] : world.foldersOf(part)); wake.current(true) }, [world, dim, sides, part, split, flat])
  useEffect(() => { world.file = file ?? -1; world.live = new Set(live.keys()); wake.current() }, [world, file, live])

  // One loop for everything: the view, the dots, and the callouts that follow them.
  const slots = useRef<Array<{ side: 'l' | 'r'; x: number; y: number; tx: number; ty: number; a: number }>>([]), dealt = useRef(99)
  useEffect(() => {
    dealt.current = 99; slots.current = chart.lands.map(() => ({ side: 'l', x: 0, y: 0, tx: 0, ty: -1, a: 0 })); const calm = still(); let id = 0, t = performance.now(), base = world.to.yaw, clock = 0, idle = 0, seen = true
    const deal = () => { // which callout stands where: the lands on the left go left, the higher ones stand higher
      const l = world.spots.map((s, i) => ({ i, ...s })).sort((a, b) => a.x - b.x), cut = Math.ceil(l.length / 2); for (const [side, part] of [['l', l.slice(0, cut)], ['r', l.slice(cut)]] as const) {
        part.sort((a, b) => a.y - b.y); const room = world.h - 74, G = Math.min(NOTE.h + 42, (room - 12) / Math.max(1, part.length)), from = Math.max(14, (room - G * part.length) / 2 + 14), top = part.map((s, k) => (from + k * G) * 0.75 + (s.y - 24) * 0.25); for (let k = 0; k < top.length; k++) top[k] = Math.max(top[k], k ? top[k - 1] + NOTE.h + 12 : 12); for (let k = top.length - 1; k >= 0; k--) top[k] = Math.min(top[k], k === top.length - 1 ? room - NOTE.h : top[k + 1] - NOTE.h - 12)
        part.forEach((s, k) => { const o = slots.current[s.i]; if (o.side !== side || o.ty < 0) { o.side = side; o.y = top[k]; o.a = calm ? 1 : 0 } o.ty = top[k]; o.x = side === 'l' ? 14 : world.w - 14 - NOTE.w }) }
      dealt.current = world.now.yaw }
    const step = (now: number) => {
      id = 0; const c = cv.current; if (!c || !seen || document.hidden) return; const dt = Math.min(0.05, (now - t) / 1000); t = now; clock += dt
      if (turn.current && !calm) { if (held.current) base = world.to.yaw; else if (!inside.current) { base += dt * 0.1; world.to.yaw = base } /* it waits while the mouse is on it, so nothing runs away from a press */ else base = world.to.yaw } else base = world.to.yaw
      world.calm = calm; world.alive = !calm && turn.current; const more = world.step(dt, calm); idle = more || held.current ? 0 : idle + 1
      if (idle < 3 || world.alive || (world.live.size && !calm) || idle % 2) { const g = fit(c, world.w, world.h); if (g) { world.draw(g)
        if (world.part < 0 && world.w >= 760) { const off = Math.abs(world.now.yaw - dealt.current); if (off > 0.32 || dealt.current === 99) deal()
          const clear = Math.max(0, Math.min(1, 1 - (world.now.zoom - 1.2) / 0.3)) // close up, the callouts make room
          slots.current.forEach((o, i) => { const s = world.spots[i], el = cards.current[i]; if (!s) return; o.y += (o.ty - o.y) * (calm ? 1 : 1 - Math.exp(-dt * 8)); o.a = Math.min(1, o.a + dt * 3); if (el) { el.style.transform = `translate(${o.x}px,${o.y.toFixed(1)}px)`; const a = o.a * clear; el.style.opacity = String(a); el.style.pointerEvents = a < 0.4 ? 'none' : ''; el.dataset.side = o.side }
            const x = o.side === 'l' ? o.x + NOTE.w + 7 : o.x - 7, y = o.y + 8, m = o.side === 'l' ? Math.min(x + 22, s.x) : Math.max(x - 22, s.x); g.globalAlpha = o.a * clear * (world.over >= 0 && world.over !== i ? 0.2 : 0.9); g.fillStyle = landHue(i)
            const dash = (x0: number, y0: number, x1: number, y1: number) => { const len = Math.hypot(x1 - x0, y1 - y0), n = Math.floor(len / 5); for (let k = 0; k <= n; k++) { g.beginPath(); g.arc(x0 + ((x1 - x0) * k) / Math.max(1, n), y0 + ((y1 - y0) * k) / Math.max(1, n), 1.15, 0, 7); g.fill() } }
            dash(x, y, m, y); dash(m, y, s.x, s.y); g.beginPath(); g.arc(s.x, s.y, 4.5, 0, 7); g.fillStyle = world.look.light ? '#fff' : '#000'; g.fill(); g.lineWidth = 2; g.strokeStyle = landHue(i); g.stroke(); g.globalAlpha = 1 }) }
        // In a narrower window there is no room at the sides: the names stand in two rows above and two below.
        if (world.part < 0 && world.w >= 420 && world.w < 760) { const clear = Math.max(0, Math.min(1, 1 - (world.now.zoom - 1.2) / 0.3)); if (dealt.current === 99 || Math.abs(world.now.yaw - dealt.current) > 0.32) {
            const l = world.spots.map((s, i) => ({ i, ...s })).sort((a, b) => a.y - b.y), cut = Math.ceil(l.length / 2)
            for (const [side, some] of [['l', l.slice(0, cut)], ['r', l.slice(cut)]] as const) { some.sort((a, b) => a.x - b.x); const cols = Math.max(1, Math.ceil(some.length / 2)), wide = (world.w - 16) / cols; some.forEach((s, k) => { const o = slots.current[s.i], row = k % 2; if (o.side !== side || o.ty < 0) { o.side = side; o.a = calm ? 1 : 0; o.ty = -1 } o.tx = 8 + (Math.floor(k / 2) + (some.length % 2 && k === some.length - 1 ? 0.5 : 0.5 + (row ? 0.24 : -0.24))) * wide; const room = (cards.current[s.i]?.offsetWidth ?? 140) / 2 + 4; o.tx = Math.max(room, Math.min(world.w - room, o.tx)); const y = side === 'l' ? (row ? 82 : 32) : world.h - (row ? 100 : 150); if (o.ty < 0) { o.x = o.tx; o.y = y } o.ty = y }) }
            dealt.current = world.now.yaw }
          slots.current.forEach((o, i) => { const s = world.spots[i], el = cards.current[i], k = calm ? 1 : 1 - Math.exp(-dt * 8); if (!s || !el) return; o.x += (o.tx - o.x) * k; o.y += (o.ty - o.y) * k; o.a = Math.min(1, o.a + dt * 3); const a = o.a * clear; el.style.transform = `translate(${o.x.toFixed(1)}px,${o.y.toFixed(1)}px) translate(-50%,-50%)`; el.style.opacity = String(a); el.style.pointerEvents = a < 0.4 ? 'none' : ''
            const y = o.y + (o.side === 'l' ? 22 : -20), n = Math.max(1, Math.floor(Math.hypot(s.x - o.x, s.y - y) / 5)); g.fillStyle = landHue(i); g.globalAlpha = a * (world.over >= 0 && world.over !== i ? 0.2 : 0.9); for (let q = 0; q <= n; q++) { g.beginPath(); g.arc(o.x + ((s.x - o.x) * q) / n, y + ((s.y - y) * q) / n, 1.15, 0, 7); g.fill() } g.beginPath(); g.arc(s.x, s.y, 4, 0, 7); g.fillStyle = world.look.light ? '#fff' : '#000'; g.fill(); g.lineWidth = 2; g.strokeStyle = landHue(i); g.stroke(); g.globalAlpha = 1 }) }
        world.folders.forEach((f, i) => { const el = names.current[i]; if (el) el.style.transform = `translate(${f.x.toFixed(1)}px,${f.y.toFixed(1)}px) translate(-50%,-100%)` }) } }
      if (more || world.alive || held.current || (world.live.size && !calm) || idle < 30) id = requestAnimationFrame(step)
    }
    wake.current = again => { idle = 0; if (again) dealt.current = 99; if (!id) { t = performance.now(); id = requestAnimationFrame(step) } }; wake.current()
    const back = () => { if (!document.hidden) wake.current() }; document.addEventListener('visibilitychange', back)
    const eye = typeof IntersectionObserver === 'function' ? new IntersectionObserver(e => { seen = e[0].isIntersecting; if (seen) wake.current() }) : null; if (box.current) eye?.observe(box.current)
    return () => { cancelAnimationFrame(id); id = -1; document.removeEventListener('visibilitychange', back); eye?.disconnect(); wake.current = () => {} }
  }, [world]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { wake.current() }, [spin])

  // One finger or the mouse turns it, two fingers or the wheel come closer. A press without a move picks a file.
  const held = useRef(false), inside = useRef(false), fingers = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0), pinch = useRef(0)
  const zoomBy = (k: number) => { world.to.zoom = Math.max(0.55, Math.min(3, world.to.zoom * k)); wake.current() }, spot = (e: { clientX: number; clientY: number }) => { const b = box.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top } }
  useEffect(() => { const b = box.current!, w = (e: WheelEvent) => { if ((e.target as HTMLElement).closest('.cm-bar3')) return; e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.0014)) }; b.addEventListener('wheel', w, { passive: false }); return () => b.removeEventListener('wheel', w) }, [world]) // eslint-disable-line react-hooks/exhaustive-deps
  const down = (e: React.PointerEvent) => { if ((e.target as HTMLElement).closest('button,input,label')) return; fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); held.current = true; moved.current = fingers.current.size > 1 ? 99 : 0; pinch.current = 0; try { box.current!.setPointerCapture(e.pointerId) } catch { /* the finger is gone already */ } wake.current() }
  const move = (e: React.PointerEvent) => {
    const f = fingers.current.get(e.pointerId)
    if (f) { const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY; moved.current += Math.abs(dx) + Math.abs(dy)
      if (fingers.current.size === 2) { const [a, b] = [...fingers.current.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch.current) zoomBy(d / pinch.current); pinch.current = d } else if (moved.current > 5) { world.to.yaw -= dx * 0.0085; if (e.pointerType !== 'touch') { world.to.tilt = Math.max(0.2, Math.min(1.5, world.to.tilt + dy * 0.006)); if (flat && world.to.tilt < 1.42) setFlat(false) } if (!touched) setTouched(true); if (hover) setHover(null); world.hover = -1 }
      return }
    if (e.pointerType === 'touch') return; const p = spot(e), i = (e.target as HTMLElement).closest('button,.cm-bar3') ? -1 : world.hit(p.x, p.y); if (i !== world.hover) { world.hover = i; wake.current(); setHover(i < 0 ? null : { i, ...p }) }
  }
  const up = (e: React.PointerEvent) => { if (!fingers.current.delete(e.pointerId)) return; if (fingers.current.size) return; held.current = false; if (moved.current <= 5 && e.type === 'pointerup') { const p = spot(e), i = world.hit(p.x, p.y); pickFile(i < 0 ? null : i); setHover(null) } }
  const next = (d: number) => { const list = part === null ? paths.map((_, i) => i) : chart.lands[part].part.files, i = file === null ? -1 : list.indexOf(file); pickFile(list[(i + d + list.length) % list.length]) }, look = (yaw: number, tilt = 0) => { world.to.yaw += yaw; world.to.tilt = Math.max(0.2, Math.min(1.5, world.to.tilt + tilt)); setTouched(true); wake.current() }
  const keys = (e: React.KeyboardEvent) => {
    if (e.target !== box.current) return; const k = e.key, s = e.shiftKey
    if (s && k.startsWith('Arrow')) { e.preventDefault(); look(k === 'ArrowLeft' ? 0.25 : k === 'ArrowRight' ? -0.25 : 0, k === 'ArrowUp' ? 0.14 : k === 'ArrowDown' ? -0.14 : 0) }
    else if (k === 'ArrowRight' || k === 'ArrowDown') { e.preventDefault(); next(1) } else if (k === 'ArrowLeft' || k === 'ArrowUp') { e.preventDefault(); next(-1) } else if (k === '+' || k === '=') zoomBy(1.25); else if (k === '-') zoomBy(0.8); else if (k === ' ') { e.preventDefault(); setSpin(v => !v) }
    else if (k === 'Enter' && file !== null && part === null) pickPart(chart.land[file]); else if (k === 'Escape') { if (file !== null) pickFile(null); else pickPart(null) }
  }
  const reset = () => { Object.assign(world.to, HOME); world.now.yaw = Math.atan2(Math.sin(world.now.yaw - HOME.yaw), Math.cos(world.now.yaw - HOME.yaw)) + HOME.yaw; setSplit(HOME.split); setFlat(false); pickFile(null); pickPart(null); setSpin(!still()); wake.current() }
  const lift = (i: number) => ({ onPointerEnter: () => { world.over = i; wake.current() }, onPointerLeave: () => { world.over = -1; wake.current() }, onFocus: () => { world.over = i; wake.current() }, onBlur: () => { world.over = -1; wake.current() } })
  return (
    <div className={'cm-stage' + (part !== null ? ' near' : '')} ref={box} tabIndex={0} role="application" aria-label="The code as dots in 3D. Arrow keys go from file to file, Shift and an arrow turns it, plus and minus come closer or go away, Enter opens a part, Escape goes back." onKeyDown={keys} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerEnter={e => { if (e.pointerType === 'mouse') inside.current = true }} onPointerLeave={() => { inside.current = false; world.hover = -1; setHover(null) }}
      onDoubleClick={e => { const p = spot(e), i = world.hit(p.x, p.y); if (i >= 0 && part === null) pickPart(chart.land[i]) }} style={{ cursor: hover ? 'pointer' : undefined }}>
      <canvas ref={cv} style={{ width: dim.w, height: dim.h }} />
      {sides && chart.lands.map((l, i) => { const t = note(i); return <button type="button" key={l.part.id} ref={e => { cards.current[i] = e }} className="cm-note" data-side="l" style={{ '--hue': landHue(i), opacity: 0 } as CSSProperties} onClick={() => { world.over = -1; pickPart(i) }} {...lift(i)}><Dots text={l.part.name} px={2.3} max={NOTE.w} /><span className="cap num">{many(l.part.files.length)}{t ? `, ${t.when}` : ''}</span>{t && <span className="cap">{t.text}</span>}</button> })}
      {flags && chart.lands.map((l, i) => <button type="button" key={l.part.id} ref={e => { cards.current[i] = e }} className="cm-flag" style={{ '--hue': landHue(i), opacity: 0 } as CSSProperties} onClick={() => { world.over = -1; pickPart(i) }} {...lift(i)}><Dots text={l.part.name} px={1.8} max={142} /><span className="cap num">{many(l.part.files.length)}</span></button>)}
      {!sides && !flags && part === null && <div className="cm-chips">{chart.lands.map((l, i) => <button type="button" key={l.part.id} style={{ '--hue': landHue(i) } as CSSProperties} onClick={() => pickPart(i)}><i />{l.part.name}<span className="num cap">{l.part.files.length}</span></button>)}</div>}
      {part !== null && <><button type="button" className="n-btn sm cm-back" onClick={() => pickPart(null)}>{I.left} Whole map</button>{folders.length > 1 && folders.map((f, i) => <span key={f.name} ref={e => { names.current[i] = e }} className="cm-folder" style={{ color: tint ? landHue((part ?? 0) + i * 4) : undefined }}>{f.name && f.n > 1 ? <Dots text={f.name} px={1.8} max={150} /> : null}</span>)}</>}
      <div className="cm-bar3" role="group" aria-label="Move the map">
        <button type="button" aria-pressed={spin} onClick={() => setSpin(!spin)}>{spin ? PAUSE : PLAY}<span>{spin ? 'Stop turning' : 'Turn'}</span></button>
        <label style={{ "--at": split * 100 + "%" } as CSSProperties}><span>Pull apart</span><i aria-hidden="true" /><input type="range" min={0} max={100} value={Math.round(split * 100)} onChange={e => setSplit(Number(e.target.value) / 100)} /></label>
        <button type="button" aria-pressed={flat} onClick={() => setFlat(!flat)}>{flat ? 'From the side' : 'From above'}</button>
        <span className="cm-pm"><button type="button" aria-label="Go further away" onClick={() => zoomBy(0.8)}>{MINUS}</button><button type="button" aria-label="Come closer" onClick={() => zoomBy(1.25)}>{I.plus}</button></span>
        <button type="button" onClick={reset}>Reset</button></div>
      {!touched && !flags && part === null && dim.w > 0 && <p className="cm-hint">Drag to turn it</p>}
      {hover && <Tip {...tell(hover.i)} x={hover.x} y={hover.y} w={dim.w} />}
    </div>)
}
const ico = (d: string) => <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>, PAUSE = ico('M7 5v10M13 5v10'), PLAY = ico('M7 4.500v11l8.500-5.500z'), MINUS = ico('M4.500 10h11')
const Tip = ({ title, sub, x, y, w }: { title: string; sub: string; x: number; y: number; w: number }): ReactNode => <div className="cm-tip" style={{ left: Math.max(150, Math.min(w - 150, x)), top: y }}><b>{title}</b><span>{sub}</span></div>
