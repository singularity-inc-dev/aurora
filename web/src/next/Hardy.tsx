import { useEffect, useRef } from 'react'
import { WorkDots, still, type Work } from './motion'

/**
 * A mind made of points of light. Hardy is the teal one. The agents of the team are amber.
 * It turns and breathes only while there is work, so one look at it says whether something runs. At rest it stands still.
 */
export type Hue = 'l' | 'a' | 'n'
export type Pal = Record<Hue, readonly [string, string, string, string]>
export const palOf = (el: Element): Pal => { const s = getComputedStyle(el), v = (n: string) => s.getPropertyValue(n).trim(), four = (k: string) => [v(k + '1'), v(k + '2'), v(k + '3'), v(k + '4')] as const; return { l: four('--l'), a: el.closest('[data-theme]')?.getAttribute('data-theme') === 'light' ? [v('--a1'), v('--a2'), v('--a3'), v('--a3')] : four('--a'), n: [v('--line'), v('--line2'), v('--line2'), v('--mute')] } }

type Vec = readonly [number, number, number]
const GOLD = Math.PI * (3 - Math.sqrt(5)), balls = new Map<number, { p: Vec[]; links: Array<readonly [number, number]> }>()
/** `n` points spread evenly over a ball, and the threads between neighbours. Worked out once for each size. */
export function ball(n: number) {
  let b = balls.get(n); if (b) return b
  const p = Array.from({ length: n }, (_, i): Vec => { const y = 1 - ((i + 0.5) / n) * 2, r = Math.sqrt(1 - y * y), a = i * GOLD; return [Math.cos(a) * r, y, Math.sin(a) * r] }), links: Array<readonly [number, number]> = [], near = 7.4 / n
  if (n > 60) for (let i = 0; i < n; i++) for (let k = i + 1; k < n; k++) if ((p[i][0] - p[k][0]) ** 2 + (p[i][1] - p[k][1]) ** 2 + (p[i][2] - p[k][2]) ** 2 < near * 2.1) links.push([i, k])
  b = { p, links }; balls.set(n, b); return b
}
export interface Look { hue?: Hue; /** 0 stands still, 1 works */ live?: number; /** agents at work, circling around */ agents?: number; /** how much is done, 0 to 1, as a ring */ fill?: number }
/** The same mind at the size of an icon, where points would only be noise: a core, an inner ring that is Hardy, and an outer ring with one amber arc for each agent at work. */
function small(c: CanvasRenderingContext2D, x: number, y: number, R: number, t: number, pal: Pal, { hue = 'l', live = 1, agents = 0, fill = 0 }: Look) {
  const [, c2, c3, c4] = pal[hue], T = live ? t : 0.35, w = Math.max(1.5, R * 0.17), beat = live ? 0.5 + 0.5 * Math.sin(t * 4.2) : 0.5, arc = (r: number, a: number, len: number, col: string) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, a, a + len); c.stroke() }
  c.lineCap = 'round'; const n = 3, part = (Math.PI * 2) / n
  if (fill > 0) { arc(R * 0.98, 0, Math.PI * 2, c2); arc(R * 0.98, -Math.PI / 2, Math.PI * 2 * Math.min(1, fill), c3) } else for (let i = 0; i < n; i++) { const on = i < agents, breath = live ? 0.16 * Math.sin(t * 2.3 + i * 2) : 0; arc(R * 0.98, T * 1.5 + i * part, part * (0.62 + breath), on ? pal.a[2] : c3) }
  for (const k of [0, 1]) arc(R * 0.6, -T * 2.6 + k * Math.PI, 2.05, c3)
  c.lineCap = 'butt'; c.fillStyle = c4; c.beginPath(); c.arc(x, y, R * (0.26 + 0.07 * beat), 0, 7); c.fill()
}
/** Draws one mind around x, y with radius R at time t. Also used by the map, which draws many on one canvas. */
export function drawMind(c: CanvasRenderingContext2D, x: number, y: number, R: number, t: number, pal: Pal, { hue = 'l', live = 1, agents = 0, fill = 0 }: Look = {}) {
  if (R < 13) { small(c, x, y, R, t, pal, { hue, live, agents, fill }); return }
  const big = R >= 24, n = big ? Math.min(190, Math.round(R * 3.4)) : R >= 13 ? 44 : 30, { p, links } = ball(n), [c1, c2, c3, c4] = pal[hue], T = live ? t : 0.6
  const ay = T * 0.85, ax = 0.42 + 0.22 * Math.sin(T * 0.5), ca = Math.cos(ay), sa = Math.sin(ay), cb = Math.cos(ax), sb = Math.sin(ax), beat = live ? 0.5 + 0.5 * Math.sin(t * 3.1) : 0.4
  const q = p.map(([px, py, pz]) => { const swell = 1 + live * (0.1 * Math.sin(px * 3.4 + t * 2.3) + 0.08 * Math.sin(py * 4.6 - t * 3.1 + pz * 2)), X = (px * ca + pz * sa) * swell, z1 = (pz * ca - px * sa) * swell, Y = py * swell * cb - z1 * sb, Z = py * swell * sb + z1 * cb, s = 1 / (1 - Z * 0.22), w = live ? Math.max(0, Math.sin(py * 3.2 + px * 1.4 - t * 3.4)) ** 3 : 0; return { X: x + X * R * 0.92 * s, Y: y + Y * R * 0.92 * s, Z, w } })
  const dot = (X: number, Y: number, r: number, col: string) => { c.fillStyle = col; c.beginPath(); c.arc(X, Y, r, 0, 7); c.fill() }
  const shell = (front: boolean) => { for (const o of q) { if (o.Z >= 0 !== front) continue; const d = (o.Z + 1) / 2, lit = d * 0.72 + o.w * 0.5; dot(o.X, o.Y, (big ? 0.55 + R * 0.017 : R * 0.092) * (0.5 + 0.7 * d + 0.4 * o.w), lit > 0.86 ? c4 : lit > 0.42 ? c3 : c2) } }
  // agents: small lights on their own tilted paths, half of the way behind the ball
  const crew = Array.from({ length: Math.min(6, agents) }, (_, i) => { const a = T * (1.7 + (i % 3) * 0.32) + (i * Math.PI * 2) / Math.max(1, agents), tilt = -0.5 + i * 0.62, at = (g: number) => { const u = Math.cos(g) * 1.34, v = Math.sin(g) * 0.42; return [x + R * (u * Math.cos(tilt) - v * Math.sin(tilt)), y + R * (u * Math.sin(tilt) + v * Math.cos(tilt)), Math.sin(g)] as const }; return { a, at } })
  const team = (front: boolean) => { for (const { a, at } of crew) for (let k = big ? 13 : 4; k >= 0; k--) { const [X, Y, Z] = at(a - k * (big ? 0.085 : 0.2)); if (Z >= 0 !== front) continue; c.globalAlpha = k ? 0.75 * (1 - k / (big ? 14 : 5)) : 1; dot(X, Y, (big ? 1 + R * 0.034 : R * 0.15) * (k ? 0.62 : 1), k ? pal.a[2] : pal.a[3]) } c.globalAlpha = 1 }
  team(false); shell(false)
  if (big) { c.lineWidth = 0.8; for (const [i, k] of links) { const a = q[i], b = q[k], d = (a.Z + b.Z) / 2; if (d < -0.15) continue; c.globalAlpha = 0.16 + 0.5 * Math.max(a.w, b.w); c.strokeStyle = a.w + b.w > 0.7 ? c4 : c3; c.beginPath(); c.moveTo(a.X, a.Y); c.lineTo(b.X, b.Y); c.stroke() } c.globalAlpha = 1
    // thoughts: short lines from the middle to the skin, each lit for a moment
    if (live) for (let k = 0; k < 9; k++) { const s = Math.floor(t * 2.6 + k * 0.37), i = Math.floor(Math.abs(Math.sin(s * 12.9 + k * 78.2)) * 9973) % n, f = (t * 2.6 + k * 0.37) % 1, o = q[i]; c.globalAlpha = Math.sin(f * Math.PI) * 0.85; c.strokeStyle = c4; c.lineWidth = 1.1; c.beginPath(); c.moveTo(x + (o.X - x) * Math.max(0, f - 0.35), y + (o.Y - y) * Math.max(0, f - 0.35)); c.lineTo(x + (o.X - x) * f, y + (o.Y - y) * f); c.stroke() } c.globalAlpha = 1 }
  dot(x, y, R * (big ? 0.15 + 0.035 * beat : 0.27 + 0.05 * beat * live), big ? c3 : c4); if (big) dot(x, y, R * (0.075 + 0.03 * beat), c4)
  shell(true); team(true)
  if (big) { // broken rings of ticks, each turning its own way
    c.lineWidth = Math.max(1, R * 0.022)
    for (const [r, from, len, way, col] of [[1.17, 0, 1.5, 0.55, c3], [1.17, 2.6, 0.9, 0.55, c2], [1.17, 4.4, 0.5, 0.55, c4], [1.29, 1, 2.2, -0.38, c2], [1.29, 4.1, 0.7, -0.38, c3]] as const) { const a = from + T * way; c.strokeStyle = col; c.beginPath(); c.arc(x, y, R * r, a, a + len); c.stroke() }
    c.strokeStyle = c2; c.lineWidth = 1; for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2 - T * 0.12, r2 = i % 5 ? 1.42 : 1.47; c.beginPath(); c.moveTo(x + Math.cos(a) * R * 1.385, y + Math.sin(a) * R * 1.385); c.lineTo(x + Math.cos(a) * R * r2, y + Math.sin(a) * R * r2); c.stroke() } }
  if (fill > 0) { c.lineWidth = Math.max(1.4, R * 0.09); c.strokeStyle = c1; c.beginPath(); c.arc(x, y, R * 1.24, 0, 7); c.stroke(); c.strokeStyle = c3; c.beginPath(); c.arc(x, y, R * 1.24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, fill)); c.stroke() }
}

/** One mind on its own small canvas. `live` false = it stands still and costs nothing. */
export default function Mind({ size = 26, live = false, hue = 'l', agents = 0, fill = 0, label }: { size?: number; live?: boolean; hue?: Hue; agents?: number; fill?: number; label?: string }) {
  const box = useRef<HTMLCanvasElement>(null), now = useRef({ live, hue, agents, fill }), wake = useRef(() => {}); now.current = { live, hue, agents, fill }
  useEffect(() => {
    const el = box.current, c = el?.getContext('2d'); if (!el || !c) return
    const d = Math.min(3, devicePixelRatio || 1), calm = still(); el.width = el.height = size * d; let pal = palOf(el), id = 0, last = 0, seen = false
    const paint = (ms: number) => { const o = now.current, room = size >= 60 ? 0.335 : size < 32 ? 0.42 : o.fill ? 0.37 : 0.43; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, size, size); drawMind(c, size / 2, size / 2, size * room, ms / 1000, pal, { ...o, live: o.live && !calm ? 1 : 0 }) }
    const loop = (ms: number) => { id = requestAnimationFrame(loop); if (ms - last < 1000 / 32) return; last = ms; paint(ms) }
    const run = () => { cancelAnimationFrame(id); id = 0; if (seen && now.current.live && !calm) id = requestAnimationFrame(loop); else paint(performance.now()) }, theme = () => { pal = palOf(el); run() }
    wake.current = run; run(); const io = new IntersectionObserver(e => { seen = e[0].isIntersecting; run() }); io.observe(el); window.addEventListener('aurora:theme', theme)
    return () => { cancelAnimationFrame(id); io.disconnect(); window.removeEventListener('aurora:theme', theme); wake.current = () => {} }
  }, [size])
  useEffect(() => { wake.current() }, [live, hue, agents, fill])
  return <canvas ref={box} className="mind" style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
}

/** Where a piece of work stands. Hardy reads and thinks in teal, an agent builds in amber, and what is over is a sign that stands still. */
export function WorkSign({ state, fill = 0, size = 44, label, hardy }: { state: Work; fill?: number; size?: number; label?: string; /** it is Hardy himself who works */ hardy?: boolean }) {
  return state === 'in' || state === 'work' ? <Mind live size={size} hue={state === 'in' || hardy ? 'l' : 'a'} fill={size < 60 ? fill : 0} label={label ?? (state === 'in' ? 'Hardy is reading' : hardy ? 'Hardy is working' : 'An agent is working')} /> : <WorkDots state={state} fill={fill} size={size} label={label} />
}
