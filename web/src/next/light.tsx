import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { still } from './motion'

/**
 * Aurora's one pattern: a grid of small cells of light. A cell is brighter where there is more of something, so the pattern always carries a number.
 * In the dark theme a cell is an upright tick, in the light theme a square that grows. Drawn on one canvas, only while it is on screen.
 */
export type Hue = 'l' | 'a' | 'r' | 'b' | 'v' | 'g' | 'p'
export type Lit = number | readonly [level: number, hue: Hue]
export interface Cell { u: number; v: number; c: number; r: number; cols: number; rows: number; t: number }
export type Draw = (x: Cell) => Lit
/** The same number for the same cell every time, from 0 to 1. */
export const grain = (c: number, r: number) => { const x = Math.sin(c * 12.9898 + r * 78.233) * 43758.5453; return x - Math.floor(x) }
export const soft = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }
const HUES: Hue[] = ['l', 'a', 'r', 'b', 'v', 'g', 'p'], FRAME = 1000 / 24

export function Light({ draw, h, label, move = true, className = '', children }: { draw: Draw; h?: number; /** said to people who cannot see it; without one it is decoration */ label?: string; move?: boolean; className?: string; children?: ReactNode }) {
  const box = useRef<HTMLCanvasElement>(null), fn = useRef(draw), again = useRef(() => {}); fn.current = draw
  useEffect(() => { again.current() })
  useEffect(() => {
    const el = box.current, g = el?.getContext('2d'); if (!el || !g) return
    let w = 0, hh = 0, cols = 0, rows = 0, px = 4, py = 7, tick = true, pal: Record<string, string[]> = {}, seen = false, id = 0, last = 0
    const look = () => { const s = getComputedStyle(el); tick = s.getPropertyValue('--cell').trim() !== 'square'; px = tick ? 4 : 6; py = tick ? 7 : 6; pal = Object.fromEntries(HUES.map(k => [k, [1, 2, 3, 4].map(n => s.getPropertyValue(`--${k === 'p' ? 'k' : k}${n}`).trim())])) }
    const size = () => { const b = el.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); w = b.width; hh = b.height; el.width = Math.round(w * d); el.height = Math.round(hh * d); g.setTransform(d, 0, 0, d, 0, 0); cols = Math.floor(w / px); rows = Math.floor(hh / py) }
    const paint = (now: number) => {
      const t = now / 1000, lots = new Map<string, number[]>(), ox = (w - cols * px) / 2, oy = (hh - rows * py) / 2; g.clearRect(0, 0, w, hh)
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = fn.current({ u: (c + 0.5) / cols, v: (r + 0.5) / rows, c, r, cols, rows, t }), n = typeof x === 'number' ? x : x[0]; if (n < 0.06) continue
        const k = typeof x === 'number' ? 'l' : x[1], step = n < 0.3 ? 0 : n < 0.55 ? 1 : n < 0.82 ? 2 : 3, key = pal[k][step]; let l = lots.get(key); if (!l) lots.set(key, (l = []))
        if (tick) l.push(ox + c * px + 1, oy + r * py + 1, 2, 5); else { const s = 1.5 + Math.min(1, n) * 3.5; l.push(ox + c * px + (px - s) / 2, oy + r * py + (py - s) / 2, s, s) }
      }
      for (const [colour, l] of lots) { g.fillStyle = colour; for (let i = 0; i < l.length; i += 4) g.fillRect(l[i], l[i + 1], l[i + 2], l[i + 3]) }
    }
    const calm = !move || still(), REST = 4000
    const loop = (now: number) => { id = requestAnimationFrame(loop); if (now - last < FRAME) return; last = now; paint(now) }
    const run = () => { cancelAnimationFrame(id); if (seen && !calm) id = requestAnimationFrame(loop); else paint(REST) }
    const fresh = () => { look(); size(); paint(calm ? REST : performance.now()) }
    again.current = () => { if (calm) paint(REST) }
    fresh(); const ro = new ResizeObserver(fresh), io = new IntersectionObserver(e => { seen = e[0].isIntersecting; run() }); ro.observe(el); io.observe(el); window.addEventListener('aurora:theme', fresh)
    return () => { cancelAnimationFrame(id); ro.disconnect(); io.disconnect(); window.removeEventListener('aurora:theme', fresh) }
  }, [move])
  return <div className={'lt ' + className} style={h ? { height: h } : undefined}><canvas ref={box} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />{children}</div>
}

/** How far something is, as a lane of light. Amber when it waits for a person. */
export function Lane({ at, tone = 'l', label, move = true, h = 21 }: { at: number; tone?: Hue; label?: string; move?: boolean; h?: number }) {
  return <Light h={h} label={label} move={move} className="lane" draw={({ u, c, r, cols, t }) => {
    const lit = u <= at, head = Math.abs(u - at) * cols
    if (!lit) return 0.12
    if (head < 1.6 && at < 1) return [1, tone]
    const wave = Math.sin(c * 0.35 - t * 3 + r) * 0.5 + 0.5; return [0.36 + 0.34 * wave * (0.4 + 0.6 * u) + 0.12 * grain(c, r), tone]
  }} />
}

/** A stream that gets thinner by as many as leave after each step. The step that loses most sheds amber. */
export function Funnel({ steps, h = 154 }: { steps: Array<{ label: string; n: number }>; h?: number }) {
  const max = Math.max(1, steps[0]?.n ?? 1), k = steps.length, keep = steps.slice(1).map((s, i) => (steps[i].n ? s.n / steps[i].n : 1)), worst = keep.length ? keep.indexOf(Math.min(...keep)) : -1, loses = worst >= 0 && keep[worst] < 1
  return <div className="fun"><Light h={h} label={steps.map(s => `${s.label}: ${s.n}`).join(', ')} draw={({ u, v, c, r, cols, t }) => {
    const x = u * k, i = Math.min(k - 1, Math.floor(x)), f = x - i, a = steps[i].n / max, b = (steps[i + 1]?.n ?? steps[i].n) / max, half = 0.47 * (a + (b - a) * soft((f - 0.4) / 0.6)), d = Math.abs(v - 0.5)
    if (half < 0.012) return 0
    if (d <= half) { if (f * (cols / k) < 1) return 1; const flow = grain(c - Math.floor(t * 9), r); return 0.24 + 0.42 * flow + (flow > 0.94 ? 0.3 : 0) }
    if (loses && i === worst && f > 0.42 && d < half + 0.1) { const s = grain(c - Math.floor(t * 5), r + 7); return s > 0.62 ? [0.35 + 0.6 * (s - 0.62), 'a'] : 0 }
    return 0
  }} /><ol style={{ '--n': k } as CSSProperties}>{steps.map((s, i) => <li key={s.label} className={loses && i === worst + 1 ? 'low' : ''}><span>{s.label}</span><b className="num">{s.n}</b><small className="num">{i ? `${Math.round((steps[i - 1].n ? s.n / steps[i - 1].n : 0) * 100)}% go on` : 'all of them'}</small></li>)}</ol></div>
}

/** What Hardy can read, flowing into the box where the person writes. The stream of the source that is pointed at grows. */
export function Sources({ n, on, h = 150 }: { n: number[]; on: number | null; h?: number }) {
  const top = Math.max(1, ...n.map(x => Math.sqrt(x)))
  return <Light h={h} draw={({ u, v, c, r, t }) => {
    let best = 0
    for (let i = 0; i < n.length; i++) { const from = (i + 0.5) / n.length, x = from + (0.5 - from) * soft(v * 1.05), full = 0.012 + 0.03 * (Math.sqrt(n[i]) / top), w = full * (on === i ? 2.1 : 1) * (1 - v * 0.35), d = Math.abs(u - x) / w; if (d > 1.5 || !n[i]) continue
      const wave = Math.sin((v - t * 0.34 + i * 0.23) * 15) * 0.5 + 0.5; best = Math.max(best, soft(1.5 - d) * ((on === null || on === i ? 0.34 : 0.16) + 0.6 * wave * (on === null ? 0.75 : on === i ? 1 : 0.3)) * (0.7 + 0.3 * grain(c, r))) }
    return best
  }} />
}

/** The aurora itself, with its colours at the heights they really have: blue lowest, then violet, green, and red on top. */
export function Curtain({ h, className, low = 0.86 }: { h?: number; className?: string; low?: number }) {
  return <Light h={h} className={className} draw={({ u, v, c, r, t }) => {
    const s = t * 0.16, edge = low + 0.07 * Math.sin(u * 5.2 + s) + 0.035 * Math.sin(u * 12 - s * 1.7), tall = 0.66 + 0.16 * Math.sin(u * 3.1 - s * 0.8 + 1), lift = (edge - v) / tall
    if (lift < 0 || lift > 1) return 0
    const mix = lift + (grain(c + 5, r) - 0.5) * 0.09, fold = 0.5 + 0.5 * Math.sin(u * 46 + 7 * Math.sin(u * 4 + s) + s * 2), ray = 0.3 + 0.7 * fold * (0.65 + 0.35 * grain(c, 3)), hue: Hue = mix < 0.11 ? 'b' : mix < 0.21 ? 'v' : mix < 0.64 ? 'g' : 'p'
    return [Math.pow(1 - lift, 0.75) * ray * (0.72 + 0.4 * grain(c, r + Math.floor(t * 2))), hue]
  }} />
}

/** Six pins of a lock. Each digit drops one; when all six are down the lock is open. */
export function CodeInput({ id, value, set, bad }: { id: string; value: string; set: (v: string) => void; bad?: boolean }) {
  const [on, setOn] = useState(false), n = value.length
  return <div className={'otp' + (bad ? ' bad' : '')}><Light h={49} move={false} draw={({ u, v, c }) => { const i = Math.min(5, Math.floor(u * 6)), f = u * 6 - i; if (Math.abs(f - 0.5) > 0.2) return v > 0.86 ? 0.2 : 0; const down = i < n, top = down ? 0.42 : 0; if (v < top || v > top + 0.5) return v > 0.86 ? 0.2 : 0; return [down ? 0.75 + 0.25 * grain(c, 1) : 0.3, bad ? 'r' : 'l'] }} />
    <div className="otp-b"><input id={id} autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={value} onFocus={() => setOn(true)} onBlur={() => setOn(false)} onChange={e => set(e.target.value.replace(/\D/g, '').slice(0, 6))} />{Array.from({ length: 6 }, (_, i) => <span key={i} aria-hidden="true" className={(on && i === Math.min(n, 5) ? 'at ' : '') + (i < n ? 'in' : '')}>{value[i] ?? ''}</span>)}</div></div>
}

/** A pattern that belongs to one key and to no other, so two keys can be told apart at a glance. It is made from the id, never from the key. */
export function KeyMark({ id, off }: { id: string; off?: boolean }) {
  const seed = [...id].reduce((n, x) => (n * 31 + x.charCodeAt(0)) % 99991, 7)
  return <Light h={35} move={false} className="keymark" draw={({ c, r, cols }) => { const m = Math.min(c, cols - 1 - c); return off ? 0.14 : grain(m + seed, r + seed % 13) > 0.46 ? 0.35 + 0.6 * grain(m + 3, seed % 17) : 0.1 }} />
}

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** Finished steps as towers: one row for each person, one tile for each of the last seven days. */
export function Towers({ rows }: { rows: Array<{ id: string; name: string; days: number[] }> }) {
  const [at, setAt] = useState<[number, number] | null>(null), W = 30, H = 15, max = Math.max(1, ...rows.flatMap(r => r.days)), today = new Date().getDay(), left = rows.length * W + 74, wide = left + 7 * W + 40, tall = (rows.length + 7) * H + 128
  const pos = (d: number, p: number) => [left + (d - p) * W, 92 + (d + p) * H] as const, day = (d: number) => (d === 6 ? 'Today' : DAY[(today + d + 1) % 7]), pick = at && { who: rows[at[1]].name, n: rows[at[1]].days[at[0]], day: day(at[0]) }
  return <div className="tow"><svg viewBox={`0 0 ${wide} ${tall}`} role="img" aria-label={rows.map(r => `${r.name}: ${r.days.reduce((a, b) => a + b, 0)} steps in seven days`).join(', ')}>
    {rows.flatMap((r, p) => r.days.map((n, d) => { const [x, y] = pos(d, p), z = n ? 8 + (n / max) * 62 : 2, a = W - 3, b = H - 1.5, on = at?.[0] === d && at[1] === p; return (
      <g key={r.id + d} className={'t' + (n ? '' : ' none') + (on ? ' on' : '')} onPointerEnter={() => setAt([d, p])} onPointerLeave={() => setAt(null)}><path className="lf" d={`M${x - a} ${y - z}L${x} ${y + b - z}V${y + b}L${x - a} ${y}Z`} /><path className="rt" d={`M${x + a} ${y - z}L${x} ${y + b - z}V${y + b}L${x + a} ${y}Z`} /><path className="tp" d={`M${x} ${y - b - z}L${x + a} ${y - z}L${x} ${y + b - z}L${x - a} ${y - z}Z`} /></g>) }))}
    {rows.map((r, p) => { const [x, y] = pos(0, p); return <text key={r.id} x={x - W - 4} y={y - 4} textAnchor="end">{r.name}</text> })}{rows.length > 0 && Array.from({ length: 7 }, (_, d) => { const [x, y] = pos(d, rows.length - 1); return <text key={d} x={x - 12} y={y + H + 16} textAnchor="end" className="d">{day(d)}</text> })}</svg>
    <p className="cap" aria-live="polite">{pick ? `${pick.who}, ${pick.day}: ${pick.n} ${pick.n === 1 ? 'step' : 'steps'}` : 'Point at a tower to read it.'}</p></div>
}

/** A dial of ticks. The marker on the rim is the person's own line: drag it, or use the arrow keys. */
export function Dial({ part, alert, setAlert, children, label }: { part: number; alert: number; setAlert: (n: number) => void; children: ReactNode; label: string }) {
  const svg = useRef<SVGSVGElement>(null), N = 72, FROM = -210, SPAN = 240, ang = (p: number) => ((FROM + p * SPAN) * Math.PI) / 180, C = 120, over = part * 100 >= alert, put = (n: number) => setAlert(Math.max(5, Math.min(100, Math.round(n / 5) * 5)))
  const drag = (e: React.PointerEvent) => { const b = svg.current!.getBoundingClientRect(), a = (Math.atan2(e.clientY - b.top - (b.width * C) / 240, e.clientX - b.left - b.width / 2) * 180) / Math.PI, x = ((a - FROM + 720) % 360) / SPAN; put((x > 1.25 ? 0 : Math.min(1, x)) * 100) }
  const [mx, my] = [C + 108 * Math.cos(ang(alert / 100)), C + 108 * Math.sin(ang(alert / 100))]
  return <div className={'dial' + (over ? ' over' : '')}><svg ref={svg} viewBox="0 0 240 196"><title>{label}</title>{Array.from({ length: N }, (_, i) => { const p = i / (N - 1), a = ang(p), on = p <= part && part > 0, c = Math.cos(a), s = Math.sin(a); return <line key={i} x1={C + 78 * c} y1={C + 78 * s} x2={C + 96 * c} y2={C + 96 * s} className={on ? (p * 100 >= alert ? 'a' : 'on') : ''} style={on ? { opacity: 0.45 + 0.55 * (p / part) } : undefined} /> })}
    <g className="knob" tabIndex={0} role="slider" aria-label="Warn me at" aria-valuemin={5} aria-valuemax={100} aria-valuenow={alert} aria-valuetext={`${alert}% used`} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag(e) }} onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e) }} onKeyDown={e => { const d = ['ArrowRight', 'ArrowUp'].includes(e.key) ? 5 : ['ArrowLeft', 'ArrowDown'].includes(e.key) ? -5 : 0; if (d) { e.preventDefault(); put(alert + d) } }}><circle cx={mx} cy={my} r="17" fill="transparent" /><circle cx={mx} cy={my} r="6.500" className="dot" /></g></svg><div className="dial-in">{children}</div></div>
}

/** Every finished job as a column of light. What stands above the line would have been stopped. */
export function CapBars({ jobs, cap, h = 168 }: { jobs: Array<{ id: string; spent: number }>; cap: number; h?: number }) {
  const max = Math.max(cap * 1.15, ...jobs.map(j => j.spent * 1.1), 10), k = jobs.length, line = 1 - cap / max
  return <Light h={h} move={false} label={`${jobs.filter(j => j.spent > cap).length} of ${k} jobs used more than ${cap} credits`} draw={({ u, v, c, r, rows, cols }) => {
    if (Math.abs(v - line) * rows < 0.55) return c % 3 ? [0.9, 'a'] : 0
    const x = u * k, i = Math.min(k - 1, Math.floor(x)), f = x - i, gap = Math.max(0.12, 1.6 / (cols / Math.max(1, k))); if (!k || f < gap / 2 || f > 1 - gap / 2) return 0
    const top = 1 - jobs[i].spent / max; if (v < top) return 0.08
    return [0.42 + 0.4 * (1 - (v - top)) * (0.6 + 0.4 * grain(c, r)), v < line ? 'a' : 'l']
  }} />
}

/** A row of checks, oldest left. Only what was really checked is drawn. */
export const Strip = ({ got, room = 60, label }: { got: Array<'ok' | 'bad'>; room?: number; label: string }) => <Light h={28} move={false} label={label} draw={({ u }) => { const i = Math.floor(u * room) - (room - got.length); return i < 0 ? 0.1 : got[i] === 'ok' ? 0.7 : [0.95, 'a'] }} />
