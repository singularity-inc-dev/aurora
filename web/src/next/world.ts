import type { Chart } from './dots'

/**
 * The code as a small world of dots. One column is one file; every part of the code stands on its own ground.
 * It is drawn in real 3D by hand on a flat canvas: no library, and a few thousand dots stay smooth.
 */
export interface Paint { colour: string; /** 0 to 1 */ strong: number }
export interface Aim { yaw: number; tilt: number; zoom: number; /** 0 = together, 1 = far apart */ split: number }
export interface Look { text: string; ground: string; accent: string; light: boolean }
export const HOME: Aim = { yaw: -0.62, tilt: 0.86, zoom: 1, split: 0.16 }
const LEVEL = 0.84, TAU = Math.PI * 2, clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))

/** A shiny dot, painted once for each colour and copied from then on. */
const made = new Map<string, HTMLCanvasElement>()
function ball(colour: string, kind: 'top' | 'low' | 'glow'): HTMLCanvasElement {
  const key = colour + kind, old = made.get(key); if (old) return old
  const S = kind === 'glow' ? 64 : 48, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!, m = S / 2
  if (kind === 'glow') { const f = g.createRadialGradient(m, m, 0, m, m, m); f.addColorStop(0, 'rgba(255,255,255,.55)'); f.addColorStop(0.4, 'rgba(255,255,255,.16)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'source-in'; g.fillStyle = colour; g.fillRect(0, 0, S, S) }
  else {
    g.beginPath(); g.arc(m, m, m - 1, 0, TAU); g.fillStyle = colour; g.fill(); g.globalCompositeOperation = 'source-atop'
    const shade = g.createRadialGradient(m * 0.72, m * 0.62, m * 0.2, m, m, m); shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(0.62, 'rgba(0,0,0,0)'); shade.addColorStop(1, kind === 'low' ? 'rgba(0,0,0,.42)' : 'rgba(0,0,0,.2)'); g.fillStyle = shade; g.fillRect(0, 0, S, S)
    if (kind === 'low') { g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(0, 0, S, S) }
    const shine = g.createRadialGradient(m * 0.68, m * 0.58, 0, m * 0.68, m * 0.58, m * 0.62); shine.addColorStop(0, `rgba(255,255,255,${kind === 'low' ? 0.18 : 0.5})`); shine.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = shine; g.fillRect(0, 0, S, S)
  }
  if (made.size > 160) made.clear(); made.set(key, c); return c
}

export interface Folder { name: string; x: number; y: number; n: number; /** half its width, and its highest column */ r: number; tall: number; /** where it goes when its part is open */ ox: number; oy: number }
export class World {
  /** where the view is, and where it is going */
  now: Aim = { ...HOME }; to: Aim = { ...HOME }
  look: Look = { text: '#fff', ground: '#333', accent: '#2BFF6A', light: false }
  w = 0; h = 0; /** room kept free at the sides, and above and below */ margin = 40; pad = 90; /** how far the middle stands above the middle of the window */ up = 0
  /** the part that is open, the land under a pointer, the file under a pointer and the chosen file */
  part = -1; over = -1; hover = -1; file = -1
  live = new Set<number>(); alive = true; /** for people who asked for less motion */ calm = false
  /** where every land's callout should point, filled in by each drawing */
  spots: Array<{ x: number; y: number }> = []; folders: Folder[] = []
  private n: number; private X: Float32Array; private Y: Float32Array; private high: Float32Array; private want: Float32Array
  private is: Array<Paint | undefined>; private next: Array<Paint | undefined>; private from: Float32Array; private on: Uint8Array
  private sx: Float32Array; private top: Float32Array; private low: Float32Array; private r: Float32Array; private key: Float32Array; private line: number[]
  private sub: Int16Array; private subs: Folder[][]; private mid: { x: number; y: number }[]; private wide: number[]; private span: number[]; private c: { x: number; y: number }; private eye: { x: number; y: number; s: number; open: number }; private t = 0; private born = 0
  constructor(public chart: Chart, paths: string[], private heights: ArrayLike<number>) {
    const n = (this.n = chart.of.length), f = () => new Float32Array(n); this.X = f(); this.Y = f(); this.high = f(); this.want = f(); this.is = new Array(n); this.next = new Array(n); this.from = f(); this.on = new Uint8Array(n).fill(1); this.sx = f(); this.top = f(); this.low = f(); this.r = f(); this.key = f(); this.sub = new Int16Array(n); this.line = Array.from({ length: n }, (_, i) => i)
    for (let i = 0; i < n; i++) { this.X[i] = (chart.of[i] % chart.w) + 0.5; this.Y[i] = Math.floor(chart.of[i] / chart.w) + 0.5; this.want[i] = heights[i] }
    this.c = { x: chart.w / 2, y: chart.h / 2 }; this.eye = { ...this.c, s: 0, open: 0 }
    this.mid = chart.lands.map(l => middle(l.part.files, this.X, this.Y))
    this.wide = chart.lands.map((l, k) => l.part.files.reduce((m, i) => Math.max(m, Math.hypot(this.X[i] - this.mid[k].x, this.Y[i] - this.mid[k].y)), 0) + 0.6)
    // Inside a part, every folder can be pulled apart again.
    this.subs = chart.lands.map(l => { const id = l.part.id, d = id.length > 1 ? id.split('/').length : id === '*' ? 0 : 1, m = new Map<string, number[]>(); for (const i of l.part.files) { const s = paths[i]?.split('/') ?? [], k = s.length > d + 1 || (id === '*' && s.length > 1) ? s[d] : ''; const a = m.get(k); if (a) a.push(i); else m.set(k, [i]) } return [...m].map(([name, list], k) => { for (const i of list) this.sub[i] = k; const c = middle(list, this.X, this.Y); return { name, n: list.length, ...c, r: Math.max(...list.map(i => Math.hypot(this.X[i] - c.x, this.Y[i] - c.y))) + 0.6, tall: Math.max(...list.map(i => heights[i])), ox: 0, oy: 0 } }) })
    // Open, the largest folder stays in the middle and the others stand around it, each on the side it came from.
    this.span = this.subs.map((fs, k) => { const big = fs.reduce((a, f) => (f.n > a.n ? f : a), fs[0]), rest = fs.filter(f => f !== big).sort((a, b) => Math.atan2(a.y - big.y, a.x - big.x) - Math.atan2(b.y - big.y, b.x - big.x)); if (!big || !rest.length) return this.wide[k]; const m = this.mid[k], all = rest.reduce((n, f) => n + f.r * 2 + 1.6, 0), R = Math.max(big.r + Math.max(...rest.map(f => f.r)) + 1.4, all / TAU); big.ox = m.x - big.x; big.oy = m.y - big.y; let a = Math.atan2(rest[0].y - big.y, rest[0].x - big.x) - ((rest[0].r * 2 + 1.6) / all) * Math.PI; for (const f of rest) { const part = ((f.r * 2 + 1.6) / all) * TAU; a += part / 2; f.ox = m.x + Math.cos(a) * R - f.x; f.oy = m.y + Math.sin(a) * R - f.y; a += part / 2 } return R + Math.max(...rest.map(f => f.r)) })
  }
  foldersOf(part: number): Folder[] { return this.subs[part] ?? [] }
  /** Which folder of its part a file is in. */
  folderOf(i: number) { return this.sub[i] }
  /** Which colour every file has, and which ones are lit. A change runs through the map as a ripple. */
  paint(of: (i: number) => Paint, on: (i: number) => boolean) {
    for (let i = 0; i < this.n; i++) { this.next[i] = of(i); this.is[i] ??= this.next[i]; this.from[i] = this.t + Math.hypot(this.X[i] - this.c.x, this.Y[i] - this.c.y) * 0.016; this.on[i] = on(i) ? 1 : 0; this.want[i] = this.on[i] ? this.heights[i] : 0.35 }
  }
  /** Moves the view on by dt seconds. Says whether something is still on its way. */
  step(dt: number, calm: boolean): boolean {
    this.t += dt; const k = (speed: number) => (calm ? 1 : 1 - Math.exp(-dt * speed)), a = this.now, b = this.to, e = this.eye, P = this.part, l = P >= 0 ? this.chart.lands[P] : null
    const goal = l ? this.mid[P] : this.c, grow = 1 + a.split * 0.95, half = l ? (this.wide[P] + (Math.max(this.wide[P], this.span[P]) - this.wide[P]) * e.open) * 1.04 : this.mid.reduce((m, p, i) => Math.max(m, Math.hypot(p.x - this.c.x, p.y - this.c.y) * grow + this.wide[i]), 1)
    const wide = Math.max(40, this.w - this.margin * 2), tall = Math.max(40, this.h - this.pad), s = Math.min(l ? 44 : 34, wide / (half * 2), tall / (half * 2 * Math.sin(a.tilt) + 5 * Math.cos(a.tilt)))
    let left = 0; const near = (v: number, w: number, sp: number) => { left = Math.max(left, Math.abs(w - v)); return v + (w - v) * k(sp) }
    a.yaw = near(a.yaw, b.yaw, 11); a.tilt = near(a.tilt, b.tilt, 9); a.zoom = near(a.zoom, b.zoom, 9); a.split = near(a.split, b.split, 7); e.open = near(e.open, l ? clamp(b.split * 1.6 + 0.35, 0, 1) : 0, 6); if (!e.s) { e.s = s; e.x = goal.x; e.y = goal.y } e.s = near(e.s, s, 6); e.x = near(e.x, goal.x, 6); e.y = near(e.y, goal.y, 6)
    this.born += dt; const R = Math.hypot(this.c.x, this.c.y) || 1
    for (let i = 0; i < this.n; i++) { const wait = calm ? 0 : (Math.hypot(this.X[i] - this.c.x, this.Y[i] - this.c.y) / R) * 0.7; if (this.born < wait) { left = 1; continue } const w = this.want[i], d = w - this.high[i]; if (Math.abs(d) > 0.01) { this.high[i] += d * k(7); left = Math.max(left, Math.abs(d)) } else this.high[i] = w; if (this.is[i] !== this.next[i]) { if (this.t >= this.from[i] || calm) this.is[i] = this.next[i]; else left = 1 } }
    return left > 0.004
  }
  /** Any point of the ground, and a height above it, on the canvas. */
  at(x: number, y: number, z: number) { const e = this.eye, a = this.now, s = e.s * a.zoom, dx = x - e.x, dy = y - e.y, c = Math.cos(a.yaw), q = Math.sin(a.yaw), rx = dx * c - dy * q, ry = dx * q + dy * c, deep = ry * Math.cos(a.tilt) + z * Math.sin(a.tilt), f = 92 / (92 - deep); return { x: this.w / 2 + rx * s * f, y: this.h / 2 + 8 - this.up + (ry * Math.sin(a.tilt) - z * Math.cos(a.tilt)) * s * f, s: s * f, ry } }
  private shift(l: number, k: number) { const m = this.mid[l], a = this.now.split * 0.95; let x = (m.x - this.c.x) * a, y = (m.y - this.c.y) * a; if (this.part >= 0) { const p = this.mid[this.part]; x -= (p.x - this.c.x) * a; y -= (p.y - this.c.y) * a } if (l === this.part) { const f = this.subs[l][k]; x += f.ox * this.eye.open; y += f.oy * this.eye.open } return { x, y } }
  draw(g: CanvasRenderingContext2D) {
    const { chart, look, w, h, n } = this, a = this.now, sm = this.eye.s * a.zoom, R = Math.hypot(this.c.x, this.c.y) * (1.15 + a.split); g.clearRect(0, 0, w, h)
    // The ground: a dot board that runs out into the dark.
    const gap = chart.w * chart.h > 5000 ? 2 : 1, G = Math.ceil(R / gap) * gap; g.fillStyle = look.ground
    for (let y = -G; y <= G; y += gap) for (let x = -G; x <= G; x += gap) { const d = Math.hypot(x, y) / G; if (d > 1) continue; const p = this.at(this.c.x + x + 0.5, this.c.y + y + 0.5, -0.55); if (p.x < -4 || p.y < -4 || p.x > w + 4 || p.y > h + 4) continue; g.globalAlpha = (1 - d) * (look.light ? 0.75 : 0.62); const z = Math.max(0.6, p.s * 0.075); g.fillRect(p.x - z, p.y - z, z * 2, z * 2) }
    // The files, the far ones first.
    const wave = this.alive ? (this.t * 7) % (R * 1.25 + 16) : -99, moves = chart.lands.map((_, l) => this.subs[l].map((_, k) => this.shift(l, k)))
    const cy = Math.cos(a.yaw), sy = Math.sin(a.yaw), st = Math.sin(a.tilt), ct = Math.cos(a.tilt), e = this.eye
    for (let i = 0; i < n; i++) { const m = moves[chart.land[i]][this.sub[i]], dx = this.X[i] + m.x - e.x, dy = this.Y[i] + m.y - e.y; this.key[i] = dx * sy + dy * cy; this.sx[i] = dx * cy - dy * sy }
    this.line.sort((p, q) => this.key[p] - this.key[q])
    for (const i of this.line) {
      const p = this.is[i]; if (!p) continue; const l = chart.land[i], out = this.part >= 0 && l !== this.part, high = this.high[i], ry = this.key[i], far = Math.hypot(this.X[i] - this.c.x, this.Y[i] - this.c.y), crest = this.on[i] && !out ? Math.exp(-((far - wave) ** 2) / 5) : 0
      const lift = crest * 0.55 + (i === this.hover ? 0.7 : 0) + (l === this.over && this.part < 0 ? 1.1 : 0) + (this.live.has(i) ? this.calm ? 0.8 : 0.45 + Math.abs(Math.sin(this.t * 3.2 + i)) * 0.7 : 0), levels = Math.max(1, Math.ceil(high)), quiet = !this.on[i] || out
      let x = 0, y = 0, r = 0
      for (let k = 0; k < levels; k++) {
        const last = k === levels - 1, z = (last ? Math.max(0, high - 1) : k) * LEVEL + lift, f = 92 / (92 - ry * ct - z * st), s = sm * f; x = w / 2 + this.sx[i] * s; y = h / 2 + 8 - this.up + (ry * st - z * ct) * s; r = s * 0.43 * Math.min(1, 0.45 + high)
        if (k === 0) this.low[i] = y; if (x < -r || y < -r * 3 || x > w + r || y > h + r) continue
        if (quiet) { r *= 0.62; g.globalAlpha = look.light ? 0.42 : 0.5; g.fillStyle = look.ground; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); continue }
        if (last && !look.light && r > 2.2) { g.globalAlpha = p.strong * (0.42 + crest * 0.55); g.drawImage(ball(p.colour, 'glow'), x - r * 2.5, y - r * 2.5, r * 5, r * 5) }
        g.globalAlpha = p.strong; g.drawImage(ball(p.colour, last ? 'top' : 'low'), x - r, y - r, r * 2, r * 2)
      }
      this.top[i] = y; this.r[i] = r; this.sx[i] = x
    }
    g.globalAlpha = 1
    // What an agent changes right now sends out rings; the chosen file has a beam above it.
    for (const i of this.live) { if (this.part >= 0 && chart.land[i] !== this.part) continue; const s = this.calm ? 0.4 : (this.t * 0.8 + (i % 7) / 7) % 1; g.strokeStyle = look.accent; g.lineWidth = 1.6; g.globalAlpha = this.calm ? 0.9 : 1 - s; g.beginPath(); g.ellipse(this.sx[i], this.low[i], this.r[i] * (1.3 + s * 3.4), this.r[i] * (1.3 + s * 3.4) * st, 0, 0, TAU); g.stroke() }
    if (this.file >= 0 && this.file < n) { const i = this.file, r = this.r[i]; g.fillStyle = look.text; for (let k = 1; k <= 9; k++) { g.globalAlpha = 1 - k / 10; g.beginPath(); g.arc(this.sx[i], this.top[i] - r - k * r * 0.95, Math.max(1, r * 0.2), 0, TAU); g.fill() } g.globalAlpha = 1; g.strokeStyle = look.text; g.lineWidth = 2; g.beginPath(); g.arc(this.sx[i], this.top[i], r + 3, 0, TAU); g.stroke() }
    g.globalAlpha = 1
    this.spots = chart.lands.map(l => { const i = chart.at[l.y * chart.w + l.x]; return i >= 0 ? { x: this.sx[i], y: this.top[i] } : { x: w / 2, y: h / 2 } })
    this.folders = this.part < 0 ? [] : this.subs[this.part].map((f, k) => { const m = moves[this.part][k], q = this.at(f.x + m.x, f.y + m.y, f.tall * LEVEL + 0.6); return { ...f, x: q.x, y: q.y } })
  }
  /** The file under a point, the nearest one if several lie behind each other. */
  hit(x: number, y: number): number { let best = -1, near = -Infinity; for (let i = 0; i < this.n; i++) { if (this.part >= 0 && this.chart.land[i] !== this.part) continue; const r = this.r[i] * 1.12; if (Math.abs(x - this.sx[i]) > r || y < this.top[i] - r || y > this.low[i] + r) continue; if (this.key[i] > near) { near = this.key[i]; best = i } } return best }
}
function middle(list: number[], X: Float32Array, Y: Float32Array) { let x = 0, y = 0; for (const i of list) { x += X[i]; y += Y[i] } const n = Math.max(1, list.length); return { x: x / n, y: y / n } }
