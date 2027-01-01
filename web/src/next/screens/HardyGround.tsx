import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import Mind, { drawMind, palOf, type Pal } from '../Hardy'
import { grain, soft } from '../light'
import { still } from '../motion'
import { HALF, along, centre, layout, project, settle, wayOf, type Ground, type P, type Site } from '../site'
import { Face } from '../ui'
import type { Did } from '../hardy'

/** Where Hardy has to be. A new `key` sends him there, also when it is the same place again. */
export interface Order { key: string; to: string | null; what?: Did; fast?: boolean }
const WORD: Record<Site['kind'], string> = { build: 'Being built', test: 'Tests running', sleep: 'Computer asleep', wait: 'Kept back', ready: 'Waits for a yes', stuck: 'Needs a person' }
const WALK = 2300, WALK_FAST = 850

/** How big he is on this ground, in pixels. */
const manOf = (g: Ground) => (g.a > 11 ? 122 : g.a > 9 ? 104 : 88)
/** The drawing itself: one canvas for the ground, real buttons on top of it for the names. */
export default function HardyGround({ sites: open, merged, order, onArrive, onPick, picked, children }: { children?: ReactNode; sites: Site[]; merged: number; order: Order; onArrive: (key: string) => void; onPick: (id: string | null) => void; picked: string | null | undefined }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), man = useRef<HTMLDivElement>(null), [w, setW] = useState(0), sites = settle(open, w < 640), g = useMemo(() => (w ? layout(open.length, w) : null), [w, open.length])
  const now = useRef({ sites, merged, order, onArrive, g }); now.current = { sites, merged, order, onArrive, g }
  // He is somewhere (from), on the way to somewhere (to) since t0. Effects are the rings that a check or a no leaves behind.
  const me = useRef({ from: null as string | null, to: null as string | null, key: '', t0: 0, long: WALK, there: true, fx: [] as Array<{ at: string | null; what: Did; t: number }> }), poke = useRef(() => {})
  useEffect(() => { const el = box.current!, ro = new ResizeObserver(() => setW(Math.round(el.clientWidth))); ro.observe(el); setW(Math.round(el.clientWidth)); return () => ro.disconnect() }, [])
  useEffect(() => { poke.current() })
  useEffect(() => {
    const el = cv.current, c = el?.getContext('2d'); if (!el || !c || !g) return
    const d = Math.min(2, devicePixelRatio || 1); el.width = g.w * d; el.height = g.h * d; c.setTransform(d, 0, 0, d, 0, 0)
    let col: Record<string, string> = {}, pal: Pal, day = false, id = 0, last = 0, seen = true; const calm = still()
    const look = () => { const s = getComputedStyle(el); col = Object.fromEntries(['l1', 'l2', 'l3', 'l4', 'a1', 'a2', 'a3', 'a4', 'r1', 'r2', 'r3', 'r4', 'mute', 'line', 'line2', 'panel', 'frame', 'raise', 'dot', 'dot2', 'bg'].map(k => [k, s.getPropertyValue('--' + k).trim()])); Object.assign(col, { n1: col.line, n2: col.line, n3: col.line2, n4: col.dot2 }); pal = palOf(el); day = document.documentElement.dataset.theme === 'light' }
    const G = centre(g), at = (x: number, y: number, z = 0) => project(G, x, y, z), H = 1.55
    const poly = (p: P[], fill?: string, line?: string, dash?: number[]) => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); if (fill) { c.fillStyle = fill; c.fill() } if (line) { c.setLineDash(dash ?? []); c.lineWidth = 1; c.strokeStyle = line; c.stroke(); c.setLineDash([]) } }
    const flat = (x: number, y: number, r: number, z = 0): P[] => [at(x - r, y - r, z), at(x + r, y - r, z), at(x + r, y + r, z), at(x - r, y + r, z)]
    /** A block with its corner at x, y: `sx` by `sy` tiles, `h` high. */
    const block = (x: number, y: number, z: number, sx: number, sy: number, h: number, hue: 'l' | 'a' | 'r' | 'n', dim = false) => { const [t, l, r] = dim ? ['2', '1', '1'] : hue === 'a' && day ? ['2', '3', '4'] : ['4', '2', '3']; poly([at(x, y + sy, z), at(x + sx, y + sy, z), at(x + sx, y + sy, z + h), at(x, y + sy, z + h)], col[hue + l]); poly([at(x + sx, y, z), at(x + sx, y + sy, z), at(x + sx, y + sy, z + h), at(x + sx, y, z + h)], col[hue + r]); poly([at(x, y, z + h), at(x + sx, y, z + h), at(x + sx, y + sy, z + h), at(x, y + sy, z + h)], col[hue + t]) }
    const spot = (id: string | null) => (id === null ? -1 : now.current.sites.findIndex(s => s.id === id)), tileOf = (i: number): P => (i < 0 ? [0, 0] : g.at[i] ?? [0, 0])

    let after: Array<() => void> = []
    const site = (s: Site, [x, y]: P, t: number, i: number) => {
      const halt = s.kind === 'sleep' || s.kind === 'stuck', alive = s.kind === 'build' || s.kind === 'test'
      poly(flat(x, y, HALF), col.panel, alive ? col.a3 : s.kind === 'stuck' ? col.r3 : s.kind === 'wait' ? col.mute : col.line2, s.kind === 'wait' ? [4, 4] : undefined)
      if (s.kind !== 'wait') poly(flat(x, y, HALF - 0.45), undefined, col.line)
      const B = 2, all = Math.min(6, s.floors), f = s.floors > 6 ? 6 / s.floors : 1, done = Math.min(all, Math.round(s.done * f)), ready = s.kind === 'ready'
      for (let k = 0; k < (ready ? all : done); k++) { block(x - B, y - B, k * H, 2 * B, 2 * B, H * 0.86, 'l'); c.strokeStyle = col.l1; c.lineWidth = 1; for (let n = 1; n < 4; n++) { const p = at(x - B + n, y + B, k * H), q = at(x - B + n, y + B, k * H + H * 0.86), u = at(x + B, y - B + n, k * H), v = at(x + B, y - B + n, k * H + H * 0.86); c.beginPath(); c.moveTo(...p); c.lineTo(...q); c.moveTo(...u); c.lineTo(...v); c.stroke() } }
      if (!ready && done < all) {
        const z = done * H
        if (alive || halt) { // the floor in work: blocks land one after the other, from the back to the front
          const cyc = calm || halt ? 9 : s.kind === 'test' ? 16 : ((t * 1.5 + i * 4.3) % 21)
          for (let n = 0; n < 16; n++) { if (n >= cyc) break; const cx = n % 4, cy = Math.floor(n / 4), age = cyc - n, drop = s.kind === 'build' && !calm && age < 1 ? (1 - soft(age)) * 1.7 : 0, on = s.kind === 'test' && !calm ? Math.sin(t * 5 - cx - cy) > 0.2 : true; block(x - B + cx + 0.05, y - B + cy + 0.05, z + drop, 0.88, 0.88, H * 0.8, s.kind === 'stuck' ? 'r' : s.kind === 'sleep' ? 'n' : 'a', !on) }
        }
        // the agent: a small amber mind that circles over its floor and sends a line down to where it works
        if (alive) { const a = calm ? 0.8 : t * 1.15 + i * 1.7, up = Math.max(z + 3.3, all * H + 1.5) + (calm ? 0 : Math.sin(t * 2 + i) * 0.22), [ax, ay] = at(x + Math.cos(a) * 1.5, y + Math.sin(a) * 1.5, up), n = Math.max(0, Math.min(15, Math.floor(calm ? 9 : s.kind === 'test' ? (t * 7) % 16 : ((t * 1.5 + i * 4.3) % 21)))), [wx, wy] = at(x - B + (n % 4) + 0.5, y - B + Math.floor(n / 4) + 0.5, z + H * 0.8); after.push(() => { c.strokeStyle = col.a3; c.lineWidth = 1.2; c.globalAlpha = calm ? 0.7 : 0.45 + 0.45 * Math.abs(Math.sin(t * 6 + i)); c.beginPath(); c.moveTo(ax, ay); c.lineTo(wx, wy); c.stroke(); c.globalAlpha = 1; drawMind(c, ax, ay, g.a > 9 ? 14 : 11, t + i * 3, pal, { hue: 'a', live: calm ? 0 : 1 }) }) }
        // what is still to come, as thin lines
        const top = all * H, k: P[] = flat(x, y, B, top); poly(k, undefined, s.kind === 'wait' ? col.mute : col.line2, [2, 3]); c.setLineDash([2, 3]); c.strokeStyle = s.kind === 'wait' ? col.mute : col.line2; for (const [ex, ey] of [[-B, B], [B, B], [B, -B]]) { c.beginPath(); c.moveTo(...at(x + ex, y + ey, z)); c.lineTo(...at(x + ex, y + ey, top)); c.stroke() } c.setLineDash([])
        if (s.kind === 'wait') poly(flat(x, y, B), undefined, col.mute, [2, 3])
      }
      if (ready) { const [bx, by] = at(x, y, all * H); for (let r = 0; r < 9; r++) for (let q = -2; q <= 2; q++) { const n = (1 - r / 9) * (0.55 + 0.45 * Math.sin(r * 0.9 - (calm ? 0 : t * 4))) * (1 - Math.abs(q) * 0.28); if (n < 0.16) continue; c.fillStyle = col[n > 0.6 ? 'l4' : n > 0.36 ? 'l3' : 'l2']; c.fillRect(bx + q * 4 - 1, by - 8 - r * 7, 2, 5) } }
    }
    const main = (n: number) => { // merged work: one block for each job, from the middle outwards
      poly(flat(0, 0, HALF), col.panel, col.line2); poly(flat(0, 0, HALF - 0.45), undefined, col.line)
      const spots = Array.from({ length: 16 }, (_, k) => [k % 4, Math.floor(k / 4)] as const).sort((p, q) => Math.hypot(p[0] - 1.5, p[1] - 1.5) - Math.hypot(q[0] - 1.5, q[1] - 1.5)), high = new Map<string, number>(); for (let k = 0; k < Math.min(n, 64); k++) { const s = spots[k % 16].join(); high.set(s, (high.get(s) ?? 0) + 1) }
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const h = high.get(`${x},${y}`) ?? 0; if (h) block(-2 + x + 0.05, -2 + y + 0.05, 0, 0.88, 0.88, h * 0.75 + 0.35 * grain(x, y), 'l') }
    }
    const paint = (ms: number) => {
      const { sites: list, merged: m, order: o, onArrive: tell } = now.current, t = ms / 1000, v = me.current
      if (o.key !== v.key) { if (!v.there) v.from = v.to; v.from = v.there ? v.to : v.from; v.key = o.key; v.to = o.to; v.t0 = ms; v.long = o.fast ? WALK_FAST : WALK; v.there = false; if (calm || spot(v.from) === spot(v.to)) v.long = v.key && v.from === v.to ? 200 : v.long; if (calm) v.long = 0 }
      const k = v.long ? Math.min(1, (ms - v.t0) / v.long) : 1, way = wayOf(g, spot(v.from), spot(v.to)), [hx, hy] = along(way, soft(k))
      if (k >= 1 && !v.there) { v.there = true; if (o.what) v.fx.push({ at: v.to, what: o.what, t: ms }); setTimeout(() => tell(o.key), 0) }
      v.fx = v.fx.filter(f => ms - f.t < 1700)
      c.clearRect(0, 0, g.w, g.h); const [px, py] = at(hx, hy)
      // the ground: a point on every second tile, lit where Hardy is
      const R = 12, rows = Math.ceil(g.h / g.a) + 2; for (let r = -rows; r <= rows; r++) for (let q = -Math.ceil(g.w / g.a / 2); q <= g.w / g.a / 2; q++) { if ((r + q) & 1 || q & 1) continue; const X = g.w / 2 + q * g.a, Y = G.cy + (r * g.a) / 2; if (Y < 4 || Y > g.h - 4) continue; const far = Math.hypot((X - px) / g.a, ((Y - py) * 2) / g.a) / R, lit = far < 1 ? (1 - far) * (0.6 + 0.4 * Math.sin(far * 9 - (calm ? 0 : t * 3))) : 0; c.fillStyle = lit > 0.5 ? col.l3 : lit > 0.2 ? col.l2 : col.dot2; const s = lit > 0.2 ? 2.4 : 1.6; c.fillRect(X - s / 2, Y - s / 2, s, s) }
      // roads: Hardy's orders go out in teal, the agent's work comes back in amber, and nothing moves on a road that is closed
      g.roads.forEach((r, i) => { const s = list[i]; if (!s) return; const go = s.kind === 'build' || s.kind === 'test', no = s.kind === 'wait' || s.kind === 'sleep' || s.kind === 'stuck'; r.forEach(([x, y], n) => { if (Math.max(Math.abs(x), Math.abs(y)) < HALF + 0.4 || Math.max(Math.abs(x - g.at[i][0]), Math.abs(y - g.at[i][1])) < HALF + 0.4) return; const f = go && !calm ? Math.sin(n * 0.62 - t * 4 + i) * 0.5 + 0.5 : 0; const back = go && !calm && Math.sin(n * 0.31 + t * 3 + i * 2) > 0.9; poly(flat(x, y, back ? 0.36 : f > 0.75 ? 0.3 : 0.24), no ? col.line2 : back ? col.a3 : f > 0.75 ? col.l4 : f > 0.4 ? col.l3 : col.l2) }) })
      // kept apart: a line from the job in line to the one it waits for
      list.forEach((s, i) => { const j = s.from === null ? -1 : list.findIndex(x => x.id === s.from); if (j < 0) return; const [ax, ay] = at(...g.at[i]), [bx, by] = at(...g.at[j]); c.strokeStyle = col.mute; c.lineWidth = 1.5; c.setLineDash([3, 5]); c.lineDashOffset = calm ? 0 : -t * 9; c.beginPath(); c.moveTo(ax, ay); c.quadraticCurveTo((ax + bx) / 2, Math.min(ay, by) - (Math.abs(ay - by) < 40 ? 74 : 20), bx, by); c.stroke(); c.setLineDash([]); c.lineDashOffset = 0 })
      const draw = [{ y: 0, f: () => main(m) }, ...list.map((s, i) => ({ y: g.at[i][0] + g.at[i][1], f: () => site(s, g.at[i], t, i) }))].sort((p, q) => p.y - q.y); after = []; for (const x of draw) x.f(); for (const f of after) f()
      for (const f of v.fx) { const p = tileOf(spot(f.at)), q = (ms - f.t) / 1700, no = f.what === 'back' || f.what === 'stop'; for (const o2 of [0, 0.18, 0.36]) { const z = q - o2; if (z <= 0 || z >= 0.75) continue; c.globalAlpha = 1 - z / 0.75; poly(flat(p[0], p[1], HALF + z * 6), undefined, no ? col.r3 : col.l4) } c.globalAlpha = 1 }
      // while he stands at a site, his light goes up and down the building
      const i = spot(v.to), s = list[i]; if (v.there && s && s.kind !== 'wait') { const top = Math.min(6, s.floors) * H, z = calm ? top / 2 : (Math.sin(t * 1.9) * 0.5 + 0.5) * top, no = s.kind === 'stuck'; poly(flat(g.at[i][0], g.at[i][1], 2.35, z), undefined, no ? col.r4 : col.l4); c.globalAlpha = 0.16; poly(flat(g.at[i][0], g.at[i][1], 2.35, z), no ? col.r3 : col.l3); c.globalAlpha = 1 }
      const goal = list[i]; if (!v.there && k > 0.5 && v.from !== v.to && goal && (goal.kind === 'build' || goal.kind === 'test')) { const [bx, by] = along(way, Math.min(1, soft(k) + 0.035)); block(bx - 0.6, by - 0.6, 0.4, 1.2, 1.2, 1.1, 'l') }
      // Hardy hovers over the canvas; here is the light on the ground that carries him, and his place
      const rise = manOf(g) * 0.24, half = manOf(g) * 0.2; c.globalAlpha = calm ? 0.2 : 0.17 + 0.05 * Math.sin(t * 9); poly([[px, py], [px - half, py - rise], [px + half, py - rise]], col.l3); c.globalAlpha = 1; poly(flat(hx, hy, 1.5), undefined, col.l3); poly(flat(hx, hy, 0.95), col.l2); poly(flat(hx, hy, 0.45), col.l4)
      const m1 = man.current; if (m1) m1.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px)`
    }
    const loop = (ms: number) => { id = requestAnimationFrame(loop); if (ms - last < 1000 / 31) return; last = ms; paint(ms) }, run = () => { cancelAnimationFrame(id); if (seen && !calm) id = requestAnimationFrame(loop); else paint(performance.now()) }, theme = () => { look(); paint(performance.now()) }
    poke.current = () => { if (calm) paint(performance.now()) }
    look(); const io = new IntersectionObserver(e => { seen = e[0].isIntersecting; run() }); io.observe(el); run(); window.addEventListener('aurora:theme', theme)
    return () => { cancelAnimationFrame(id); io.disconnect(); window.removeEventListener('aurora:theme', theme) }
  }, [g])
  const name = (p: P, gr: Ground) => { const [x, y] = project(centre(gr), p[0], p[1]); return { left: x, top: y + HALF * gr.a + 5 } }
  return <div ref={box} className="hs" style={{ height: g?.h ?? 580 }}><canvas ref={cv} aria-hidden="true" onClick={e => { if (!g) return; const b = e.currentTarget.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, hit = (p: P) => { const [cx, cy] = project(centre(g), p[0], p[1]); return Math.abs(x - cx) < HALF * 2 * g.a && y > cy - 110 && y < cy + HALF * g.a }, i = g.at.findIndex(hit); if (i >= 0) onPick(sites[i].id); else if (hit([0, 0])) onPick(null) }} />
    {g && <><button type="button" className={'hs-l' + (picked === null ? ' on' : '')} style={name([0, 0], g)} onClick={() => onPick(null)}><b>main</b><small className="num">{merged === 1 ? '1 job merged' : `${merged} jobs merged`}</small></button>
      {sites.map((s, i) => <button type="button" key={s.id} className={`hs-l ${s.kind}` + (picked === s.id ? ' on' : '')} style={name(g.at[i], g)} aria-label={`${s.job.title}. ${WORD[s.kind]}`} onClick={() => onPick(s.id)}><b><Face who={s.job.owner} size={18} /><span>{s.job.title}</span></b><small className="num">{WORD[s.kind]}, {s.done} of {s.job.steps.length}</small></button>)}</>}<div ref={man} className="hs-o" aria-hidden="true">{g && <Mind size={manOf(g)} live />}</div>{children}</div>
}
