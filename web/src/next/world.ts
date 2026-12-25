import type { Chart } from './dots'

/**
 * The code as a small model of dots. One dot is one file; every part of the code stands on a tray of its own.
 * It is drawn in real 3D by hand on a flat canvas: no library, and a few thousand dots stay smooth.
 */
export interface Paint { colour: string; /** 0 to 1 */ strong: number }
export interface Aim { yaw: number; tilt: number; zoom: number; /** 0 = together, 1 = far apart */ split: number }
export interface Look { text: string; ground: string; mute: string; light: boolean }
export const HOME: Aim = { yaw: -0.62, tilt: 0.92, zoom: 1, split: 0.42 }
const TAU = Math.PI * 2, clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))

/** A shiny dot, painted once for each colour and copied from then on. */
const made = new Map<string, HTMLCanvasElement>()
function ball(colour: string, kind: 'top' | 'glow'): HTMLCanvasElement {
  const key = colour + kind, old = made.get(key); if (old) return old
  const S = kind === 'glow' ? 64 : 48, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!, m = S / 2
  if (kind === 'glow') { const f = g.createRadialGradient(m, m, 0, m, m, m); f.addColorStop(0, 'rgba(255,255,255,.55)'); f.addColorStop(0.4, 'rgba(255,255,255,.16)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'source-in'; g.fillStyle = colour; g.fillRect(0, 0, S, S) }
  else {
    g.beginPath(); g.arc(m, m, m - 1, 0, TAU); g.fillStyle = colour; g.fill(); g.globalCompositeOperation = 'source-atop'
    const shade = g.createRadialGradient(m * 0.72, m * 0.62, m * 0.2, m, m, m); shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(0.62, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,.26)'); g.fillStyle = shade; g.fillRect(0, 0, S, S)
    const shine = g.createRadialGradient(m * 0.68, m * 0.58, 0, m * 0.68, m * 0.58, m * 0.62); shine.addColorStop(0, 'rgba(255,255,255,.34)'); shine.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = shine; g.fillRect(0, 0, S, S)
  }
  if (made.size > 160) made.clear(); made.set(key, c); return c
}

export interface Folder { name: string; x: number; y: number; n: number; /** half its width, and its highest column */ r: number; tall: number; /** where it goes when its part is open */ ox: number; oy: number }
export class World {
  /** where the view is, and where it is going */
  now: Aim = { ...HOME }; to: Aim = { ...HOME }
  look: Look = { text: '#fff', ground: '#333', mute: '#555', light: false }
  w = 0; h = 0; /** room kept free at the sides, and above and below */ margin = 40; pad = 90; /** how far the middle stands above the middle of the window */ up = 0; /** the middle from left to right, or 0 for the middle of the window; and the room beside a panel */ mx = 0; room = 0
  /** the part that is open, the land under a pointer, the file under a pointer and the chosen file */
  part = -1; over = -1; hover = -1; file = -1
  live = new Set<number>(); slow = false; /** for people who asked for less motion */ calm = false
  /** where every land's callout should point, filled in by each drawing */
  /** the top and the edge colour of every tray */ trays: Array<[string, string]> = []
  /** While the history plays, only files that were touched so far are lit. */ story = false; hot: Float32Array
  spots: Array<{ x: number; y: number; wide: number; top: number; left: number; right: number }> = []; folders: Folder[] = []
  private come: Float32Array; private n: number; private X: Float32Array; private Y: Float32Array; private high: Float32Array; private want: Float32Array
  private is: Array<Paint | undefined>; private next: Array<Paint | undefined>; private from: Float32Array; private on: Uint8Array
  private sx: Float32Array; private top: Float32Array; private low: Float32Array; private r: Float32Array; private key: Float32Array; private line: number[]
  private sub: Int16Array; private subs: Folder[][]; private mid: { x: number; y: number }[]; private wide: number[]; private span: number[]; private c: { x: number; y: number }; private eye: { x: number; y: number; s: number; open: number }; private t = 0; private born = 0
  constructor(public chart: Chart, paths: string[], private heights: ArrayLike<number>) {
    const n = (this.n = chart.of.length), f = () => new Float32Array(n); this.X = f(); this.Y = f(); this.high = f(); this.want = f(); this.come = f(); this.hot = f().fill(-999); this.is = new Array(n); this.next = new Array(n); this.from = f(); this.on = new Uint8Array(n).fill(1); this.sx = f(); this.top = f(); this.low = f(); this.r = f(); this.key = f(); this.sub = new Int16Array(n); this.line = Array.from({ length: n }, (_, i) => i)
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
  /** The history touches these files now. */
  touch(files: number[]) { for (const i of files) this.hot[i] = this.t }
  /** Starts the history again, or ends it. */
  tell(on: boolean) { this.story = on; this.hot.fill(-999) }
  /** Which colour every file has, and which ones are lit. A change runs through the map as a ripple. */
  paint(of: (i: number) => Paint, on: (i: number) => boolean) {
    for (let i = 0; i < this.n; i++) { this.next[i] = of(i); this.is[i] ??= this.next[i]; this.from[i] = this.t + Math.hypot(this.X[i] - this.c.x, this.Y[i] - this.c.y) * 0.016; this.on[i] = on(i) ? 1 : 0; this.want[i] = this.on[i] ? this.heights[i] : 0 }
  }
  /** Moves the view on by dt seconds. Says whether something is still on its way. */
  step(dt: number, calm: boolean): boolean {
    this.t += dt; const k = (speed: number) => (calm ? 1 : 1 - Math.exp(-dt * speed)), a = this.now, b = this.to, e = this.eye, P = this.part, l = P >= 0 ? this.chart.lands[P] : null
    const goal = l ? this.mid[P] : this.c, grow = 1 + a.split * 0.95, half = l ? (this.wide[P] + (Math.max(this.wide[P], this.span[P]) - this.wide[P]) * e.open) * 1.04 : this.mid.reduce((m, p, i) => Math.max(m, Math.hypot(p.x - this.c.x, p.y - this.c.y) * grow + this.wide[i]), 1)
    const wide = Math.max(40, (this.room || this.w) - this.margin * 2), tall = Math.max(40, this.h - this.pad), s = Math.min(l ? 30 : 34, wide / (half * 2), tall / (half * 2 * Math.sin(a.tilt) + 2.5 * Math.cos(a.tilt)))
    let left = 0; const near = (v: number, w: number, sp: number) => { left = Math.max(left, Math.abs(w - v)); return v + (w - v) * k(sp) }
    a.yaw = near(a.yaw, b.yaw, this.slow ? 2.2 : 11); if (this.slow && Math.abs(a.yaw - b.yaw) < 0.02) this.slow = false; a.tilt = near(a.tilt, b.tilt, 9); a.zoom = near(a.zoom, b.zoom, 9); a.split = near(a.split, b.split, 7); e.open = near(e.open, l ? clamp(b.split * 1.6 + 0.35, 0, 1) : 0, 6); if (!e.s) { e.s = s; e.x = goal.x; e.y = goal.y } e.s = near(e.s, s, 6); e.x = near(e.x, goal.x, 6); e.y = near(e.y, goal.y, 6)
    this.born += dt; const R = Math.hypot(this.c.x, this.c.y) || 1
    for (let i = 0; i < this.n; i++) { const wait = calm ? 0 : (Math.hypot(this.X[i] - this.c.x, this.Y[i] - this.c.y) / R) * 0.55; if (this.born < wait) { left = 1; continue } if (this.come[i] < 1) { this.come[i] = calm ? 1 : Math.min(1, this.come[i] + (1.004 - this.come[i]) * k(6)); left = 1 } const w = this.want[i], d = w - this.high[i]; if (Math.abs(d) > 0.01) { this.high[i] += d * k(7); left = Math.max(left, Math.abs(d)) } else this.high[i] = w; if (this.is[i] !== this.next[i]) { if (this.t >= this.from[i] || calm) this.is[i] = this.next[i]; else left = 1 } }
    return left > 0.004
  }
  /** Any point of the ground, and a height above it, on the canvas. */
  at(x: number, y: number, z: number) { const e = this.eye, a = this.now, s = e.s * a.zoom, dx = x - e.x, dy = y - e.y, c = Math.cos(a.yaw), q = Math.sin(a.yaw), rx = dx * c - dy * q, ry = dx * q + dy * c, deep = ry * Math.cos(a.tilt) + z * Math.sin(a.tilt), f = 92 / (92 - deep); return { x: (this.mx || this.w / 2) + rx * s * f, y: this.h / 2 + 8 - this.up + (ry * Math.sin(a.tilt) - z * Math.cos(a.tilt)) * s * f, s: s * f, ry } }
  private shift(l: number, k: number) { const m = this.mid[l], a = this.now.split * 0.95; let x = (m.x - this.c.x) * a, y = (m.y - this.c.y) * a; if (this.part >= 0) { const p = this.mid[this.part]; x -= (p.x - this.c.x) * a; y -= (p.y - this.c.y) * a } if (l === this.part) { const f = this.subs[l][k]; x += f.ox * this.eye.open; y += f.oy * this.eye.open } return { x, y } }
  draw(g: CanvasRenderingContext2D) {
    const { chart, look, w, h, n } = this, a = this.now, sm = this.eye.s * a.zoom, R = Math.hypot(this.c.x, this.c.y) * (1.2 + a.split); g.clearRect(0, 0, w, h)
    // The floor: a quiet dot board that runs out into the dark.
    const gap = chart.w * chart.h > 5000 ? 2 : 1, G = Math.ceil(R / gap) * gap; g.fillStyle = look.ground
    for (let y = -G; y <= G; y += gap) for (let x = -G; x <= G; x += gap) { const d = Math.hypot(x, y) / G; if (d > 1) continue; const p = this.at(this.c.x + x + 0.5, this.c.y + y + 0.5, -0.95); if (p.x < -4 || p.y < -4 || p.x > w + 4 || p.y > h + 4) continue; g.globalAlpha = (1 - d) * (look.light ? 0.5 : 0.34); const z = Math.max(0.5, p.s * 0.05); g.fillRect(p.x - z, p.y - z, z * 2, z * 2) }
    const moves = chart.lands.map((_, l) => this.subs[l].map((_, k) => this.shift(l, k))), cy = Math.cos(a.yaw), sy = Math.sin(a.yaw), st = Math.sin(a.tilt), ct = Math.cos(a.tilt), e = this.eye, mid = this.mx || w / 2, top = h / 2 + 8 - this.up
    for (let i = 0; i < n; i++) { const m = moves[chart.land[i]][this.sub[i]], dx = this.X[i] + m.x - e.x, dy = this.Y[i] + m.y - e.y; this.key[i] = dx * sy + dy * cy; this.sx[i] = dx * cy - dy * sy }
    // Every part stands on a tray of its own, with a soft edge below it.
    const front = chart.lands.map(() => ({ x: 0, y: -Infinity, m: 0, top: Infinity, left: Infinity, right: -Infinity }))
    chart.lands.forEach((l, k) => {
      const away = this.part >= 0 && k !== this.part, raise = k === this.over && this.part < 0 ? 0.55 : 0, tray = (z: number) => { g.beginPath(); for (const i of l.part.files) { const f = 92 / (92 - this.key[i] * ct - z * st), s = sm * f, x = mid + this.sx[i] * s, y = top + (this.key[i] * st - z * ct) * s, r = s * 0.98; g.moveTo(x + r, y); g.ellipse(x, y, r, r * st, 0, 0, TAU); if (z > -0.6) { const q = front[k]; q.x += x; q.m++; q.y = Math.max(q.y, y + r * st); q.top = Math.min(q.top, y - r * st - s * 0.9 * ct); q.left = Math.min(q.left, x - r); q.right = Math.max(q.right, x + r) } } }
      g.globalAlpha = away ? 0.3 : 1; g.fillStyle = this.trays[k]?.[1] ?? look.ground; tray(-0.95 + raise); g.fill(); g.fillStyle = this.trays[k]?.[0] ?? look.ground; tray(-0.5 + raise); g.fill()
    })
    this.line.sort((p, q) => this.key[p] - this.key[q])
    // The files, the far ones first. A file that changed often floats a little higher, never on a column.
    for (const i of this.line) {
      const p = this.is[i]; if (!p) continue; const l = chart.land[i], away = this.part >= 0 && l !== this.part, ry = this.key[i], come = this.come[i], hot = this.story ? Math.exp(-(this.t - this.hot[i]) * 1.7) : 0, seen = !this.story || this.hot[i] > -99, quiet = !this.on[i] || away || !seen, raise = l === this.over && this.part < 0 ? 0.55 : 0
      const z = this.high[i] + raise + (1 - come) * 3.2 + hot * 1.5 + (i === this.hover || i === this.file ? 0.5 : 0) + (this.live.has(i) ? this.calm ? 0.4 : 0.35 + Math.sin(this.t * 2.4 + i) * 0.22 : 0), f = 92 / (92 - ry * ct - z * st), s = sm * f, x = mid + this.sx[i] * s, y = top + (ry * st - z * ct) * s, r = s * (quiet ? 0.26 : 0.415)
      this.sx[i] = x; this.top[i] = this.low[i] = y; this.r[i] = s * 0.415; if (come < 0.02 || x < -r || y < -r * 3 || x > w + r || y > h + r * 4) continue
      if (quiet) { g.globalAlpha = come * (away ? 0.22 : look.light ? 0.5 : 0.55); g.fillStyle = look.mute; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); continue }
      if (r > 1.6) { const sh = sm * (92 / (92 - ry * ct)), Y = top + (ry * st + (0.5 - raise) * ct) * sh; g.globalAlpha = come * (look.light ? 0.16 : 0.34); g.fillStyle = '#000'; g.beginPath(); g.ellipse(x, Y, r * 0.92, r * 0.92 * st, 0, 0, TAU); g.fill() }
      if (hot > 0.04) { g.globalAlpha = hot * 0.8; g.drawImage(ball(p.colour, 'glow'), x - r * 3.2, y - r * 3.2, r * 6.4, r * 6.4) }
      g.globalAlpha = p.strong * come; g.drawImage(ball(p.colour, 'top'), x - r, y - r, r * 2, r * 2)
    }
    g.globalAlpha = 1
    // One thin ring says: an agent changes this right now. The chosen file wears a ring too.
    for (const i of this.live) { if (this.part >= 0 && chart.land[i] !== this.part) continue; const s = this.calm ? 0.3 : (this.t * 0.55 + (i % 7) / 7) % 1; g.strokeStyle = look.text; g.lineWidth = 1.4; g.globalAlpha = this.calm ? 0.9 : (1 - s) * 0.9; g.beginPath(); g.arc(this.sx[i], this.top[i], this.r[i] * (1.25 + s * 1.5), 0, TAU); g.stroke() }
    if (this.file >= 0 && this.file < n) { g.globalAlpha = 1; g.strokeStyle = look.text; g.lineWidth = 2; g.beginPath(); g.arc(this.sx[this.file], this.top[this.file], this.r[this.file] + 3.5, 0, TAU); g.stroke() }
    g.globalAlpha = 1
    this.spots = front.map((q, l) => ({ x: q.m ? q.x / q.m : mid, y: q.m ? q.y : top, wide: this.wide[l] * 2 * sm, top: q.top, left: q.left, right: q.right }))
    this.folders = this.part < 0 ? [] : this.subs[this.part].map((f, k) => { const m = moves[this.part][k], q = this.at(f.x + m.x, f.y + m.y, -0.5); return { ...f, x: q.x, y: q.y + (f.r + 0.4) * q.s * st } })
  }
  /** How many dots of other parts a name would cover there. */
  covers(land: number, x: number, y: number, w: number, h: number): number { const by = Math.max(1, Math.floor(this.n / 700)); let c = 0; for (let i = 0; i < this.n; i += by) { if (this.chart.land[i] === land) continue; const r = this.r[i] * 0.6; if (this.sx[i] > x - r && this.sx[i] < x + w + r && this.top[i] > y - r && this.top[i] < y + h + r) c += by } return c }
  /** The file under a point, the nearest one if several lie behind each other. */
  hit(x: number, y: number): number { let best = -1, near = -Infinity; for (let i = 0; i < this.n; i++) { if (this.part >= 0 && this.chart.land[i] !== this.part) continue; const r = Math.max(6, this.r[i] * 1.15); if (Math.abs(x - this.sx[i]) > r || y < this.top[i] - r || y > this.low[i] + r) continue; if (this.key[i] > near) { near = this.key[i]; best = i } } return best }
}
function middle(list: number[], X: Float32Array, Y: Float32Array) { let x = 0, y = 0; for (const i of list) { x += X[i]; y += Y[i] } const n = Math.max(1, list.length); return { x: x / n, y: y / n } }
