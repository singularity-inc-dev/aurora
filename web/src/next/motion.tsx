import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import gsap from 'gsap'

/**
 * Aurora's moving parts. The timings and curves come from Motionboard's open recipes (MIT, github.com/krisyangdev/motionboard): Confetti Success,
 * Dot Matrix, Focus Hop, Process, Workflow, Chat and Multiplayer Cursors. The drawings are Aurora's own. Everything here only plays when
 * something real happened, and with "reduce motion" switched on it shows the end state at once.
 */
export const still = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches

// ---- success: six pieces leave the button, then a sealed check. Called on a real approve, payment or handover. ----
const SHOTS = [[-26, 0], [-78, 1], [-156, 2], [-128, 3], [-52, 4], [-104, 5]] as const
/** Give it the button, or the place the button had when its card is about to close. */
export function burst(from: Element | DOMRect | null | undefined, big = false) {
  if (!from || still()) return
  const r = from instanceof Element ? from.getBoundingClientRect() : from, layer = document.createElement('div'); layer.className = 'mo-burst'; layer.setAttribute('aria-hidden', 'true')
  layer.style.left = r.left + r.width / 2 + 'px'; layer.style.top = r.top + r.height / 2 + 'px'
  ;((from instanceof Element && from.closest('dialog')) || document.body).appendChild(layer)
  const t = gsap.timeline({ onComplete: () => layer.remove() })
  const far = big ? 1.9 : 1, sets = big ? 3 : 1
  for (let k = 0; k < sets; k++) for (const [deg, kind] of SHOTS) {
    const p = document.createElement('i'), a = ((deg + k * 13 - sets * 4) * Math.PI) / 180, d = (96 + ((kind * 7 + k * 11) % 25)) * far * (1 - k * 0.18); p.className = 'k' + ((kind + k) % 6); layer.appendChild(p)
    const at = k * 0.05, x = Math.cos(a) * d, y = Math.sin(a) * d
    t.set(p, { rotation: deg + 90, opacity: 1 }, at).fromTo(p, { x: 0, y: 0, scale: 0.4 }, { x, y, scale: 1, duration: 0.3, ease: 'expo.out' }, at).to(p, { x: x * 1.1, y: y * 1.1 + (big ? 40 : 0), rotation: `+=${big ? 140 : 45}`, duration: big ? 0.9 : 0.5, ease: big ? 'power1.in' : 'none' }, at + 0.3).to(p, { opacity: 0, duration: 0.16, ease: 'power1.in' }, at + (big ? 1 : 0.64))
  }
}
const SEAL = (() => { const n = 12, p: string[] = []; for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2, r = i % 2 ? 27 : 31; p.push(`${(32 + r * Math.cos(a)).toFixed(2)} ${(32 + r * Math.sin(a)).toFixed(2)}`) } return `M${p.map((q, i) => { const m = p[(i + 1) % p.length].split(' ').map(Number), c = q.split(' ').map(Number); return `${i ? 'Q' + q + ' ' : ''}${((c[0] + m[0]) / 2).toFixed(2)} ${((c[1] + m[1]) / 2).toFixed(2)}` }).join(' ')}Q${p[0]} ${((Number(p[0].split(' ')[0]) + Number(p[1].split(' ')[0])) / 2).toFixed(2)} ${((Number(p[0].split(' ')[1]) + Number(p[1].split(' ')[1])) / 2).toFixed(2)}Z` })()
/** A sealed check that pops in, with its outline growing away behind it. */
export function Seal({ size = 88, label }: { size?: number; label: string }) {
  const box = useRef<SVGSVGElement>(null)
  useLayoutEffect(() => {
    if (!box.current || still()) return
    const q = gsap.utils.selector(box), t = gsap.timeline({ delay: 0.15, onStart: () => burst(box.current, true) })
    t.fromTo(q('.s-in'), { scale: 0.6, opacity: 0, transformOrigin: '50% 50%' }, { scale: 1.1, opacity: 1, duration: 0.28, ease: 'power3.out' }).to(q('.s-in'), { scale: 1, duration: 0.24, ease: 'power2.inOut' })
      .fromTo(q('.s-check'), { strokeDashoffset: 40 }, { strokeDashoffset: 0, duration: 0.24, ease: 'power2.out' }, 0.12).fromTo(q('.s-out'), { scale: 1, transformOrigin: '50% 50%' }, { scale: 3, duration: 0.6, ease: 'power2.out' }, 0).fromTo(q('.s-out'), { opacity: 0.6 }, { opacity: 0, duration: 0.6, ease: 'power2.in' }, 0)
    return () => { t.kill() }
  }, [])
  return <svg ref={box} className="mo-seal" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={label}><path className="s-out" d={SEAL} fill="none" stroke="var(--accent)" strokeWidth="1.5" opacity="0" /><g className="s-in"><path d={SEAL} fill="var(--accent)" /><path className="s-check" d="M21 33l8 8 15-17" fill="none" stroke="var(--btnt)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="40" /></g></svg>
}

// ---- dot matrix: a small sign made of dots that are either on or off ----
export type Glyph = 'arrow' | 'glass' | 'check' | 'bang' | 'moon' | 'people' | 'link'
const inBox = (x: number, y: number, a: number, b: number, c: number, d: number) => x >= a && x <= c && y >= b && y <= d
const bar = (x: number, y: number, ax: number, ay: number, bx: number, by: number, w: number) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - ax - t * dx, y - ay - t * dy) <= w }
const GLYPH: Record<Glyph, (x: number, y: number) => boolean> = {
  arrow: (x, y) => bar(x, y, -6.5, 0, 6, 0, 1.3) || bar(x, y, 6.2, 0, 1.4, -4.8, 1.3) || bar(x, y, 6.2, 0, 1.4, 4.8, 1.3),
  glass: (x, y) => (Math.abs(y) <= 7.4 && Math.abs(y) >= 6) ? Math.abs(x) <= 5.2 : Math.abs(y) < 6 && Math.abs(x) <= Math.abs(y) * 0.72 + 0.6 && (y > 1.6 || y < -0.6 || Math.abs(x) < 0.7) && !(y < -3.4 && Math.abs(x) < Math.abs(y) * 0.72 - 0.9 && y > -6),
  check: (x, y) => bar(x, y, -5.8, 0.6, -1.8, 4.6, 1.35) || bar(x, y, -1.8, 4.6, 6, -4.4, 1.35), bang: (x, y) => inBox(x, y, -1.2, -7, 1.2, 2.2) || Math.hypot(x, y - 5.6) <= 1.6,
  moon: (x, y) => Math.hypot(x, y) <= 7 && Math.hypot(x - 3.4, y + 2.2) > 6, link: (x, y) => { const f = (cx: number) => { const r = Math.hypot(Math.max(0, Math.abs(x - cx) - 1.8), y); return r <= 3.5 && r >= 1.6 }; return f(-3.4) || f(3.4) },
  people: (x, y) => Math.hypot(x + 3.8, y + 3.2) <= 2.3 || Math.hypot(x - 3.8, y + 3.2) <= 2.3 || (y > 0.6 && y < 5.4 && (Math.hypot((x + 3.8) / 3.5, (y - 5.4) / 4.6) <= 1 || Math.hypot((x - 3.8) / 3.5, (y - 5.4) / 4.6) <= 1)),
}
const N = 25, C = 12, TURNS = [0.8, 1.15, 1.6, 2]
const curve = (p: number) => 1 - Math.pow(1 - p, 4) // close to cubic-bezier(.16,1,.3,1)
/** `turn` keeps it going, slower each time, while something is being worked on. Without it the sign turns in once and stands still. */
export function DotMatrix({ glyph, size = 120, turn, label }: { glyph: Glyph; size?: number; turn?: boolean; label?: string }) {
  const box = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = box.current, g = c?.getContext('2d'); if (!c || !g) return
    const k = Math.min(3, devicePixelRatio || 1), px = size * k, pitch = px / N; c.width = c.height = px
    const css = getComputedStyle(c), on = css.getPropertyValue('--mo-on').trim() || css.color, off = css.getPropertyValue('--mo-off').trim() || '#333', inside = GLYPH[glyph]; let last = ''
    const draw = (deg: number) => {
      const a = (-deg * Math.PI) / 180, s = Math.sin(a), q = Math.cos(a), lit: boolean[] = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x - C, v = y - C; lit.push(inside(u * q - v * s, u * s + v * q)) }
      const key = lit.map(Number).join(''); if (key === last) return; last = key; g.clearRect(0, 0, px, px)
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { if (Math.hypot(x - C, y - C) > 12.3) continue; g.fillStyle = lit[y * N + x] ? on : off; g.beginPath(); g.arc((x + 0.5) * pitch, (y + 0.5) * pitch, pitch * 0.3, 0, 7); g.fill() }
    }
    if (still()) { draw(0); return }
    let id = 0, from = performance.now(), n = 0
    const step = (t: number) => { const len = TURNS[n % 4] * 1000, p = Math.min(1, (t - from) / len); draw((curve(p) - 1) * 120); if (p === 1 && t - from > len + 550) { if (!turn) return; n++; from = t } id = requestAnimationFrame(step) }
    id = requestAnimationFrame(step); return () => cancelAnimationFrame(id)
  }, [glyph, size, turn])
  return <canvas ref={box} className="mo-dots" style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
}

// ---- work sign: one small field of dots that shows where a piece of work stands. The dots flow in while it is read, climb like Aurora's own mark
// while it is done, and settle into a check. The same dots change from one picture into the next. ----
export type Work = 'in' | 'work' | 'done' | 'stuck' | 'rest'
const M = 13, HALF = 6, WORDS: Record<Work, string> = { in: 'Taking it in', work: 'Working', done: 'Done', stuck: 'Needs you', rest: 'Waiting' }
/** How bright a dot is, from 0 to 1, after `t` seconds. */
export function brightness(state: Work, x: number, y: number, t: number, fill = 0): number {
  const u = x - HALF, v = y - HALF, r = Math.hypot(u, v), roof = v - Math.abs(u) * 0.85
  if (state === 'in') { const p = (r + t * 5.2) % 4.4; return Math.max(p < 1.3 ? 1 - p * 0.35 : 0, r < 1.5 ? 0.9 : 0) }
  if (state === 'work') { const p = (((roof + t * 4.6) % 5) + 5) % 5, tail = p < 1.2 ? 1 : p < 2.6 ? 0.42 : 0.08; return Math.max(tail, fill > 0 && (HALF - v) / (M - 1) < fill ? 0.5 : 0) }
  if (state === 'done') return bar(u, v, -3.6, 0.5, -1.1, 3, 0.85) || bar(u, v, -1.1, 3, 3.8, -2.6, 0.85) ? 1 : 0.05
  if (state === 'stuck') return (inBox(u, v, -0.6, -4, 0.6, 1.2) || Math.hypot(u, v - 3.6) <= 0.9) ? 0.72 + 0.28 * Math.sin(t * 3) : 0.05
  return ((roof % 5) + 5) % 5 < 1.2 ? 0.34 : 0.05
}
export function WorkDots({ state, fill = 0, size = 44, label }: { state: Work; /** how much is finished, 0 to 1 */ fill?: number; size?: number; label?: string }) {
  const box = useRef<HTMLCanvasElement>(null), now = useRef({ state, fill }), wake = useRef(() => {}); now.current = { state, fill }
  useEffect(() => {
    const c = box.current, g = c?.getContext('2d'); if (!c || !g) return
    const k = Math.min(3, devicePixelRatio || 1), px = size * k, pitch = px / M, lit = new Float32Array(M * M), calm = still(); c.width = c.height = px
    let id = 0, last = performance.now(), from = last
    const paint = (t: number, dt: number): boolean => {
      const { state: s, fill: f } = now.current, light = document.documentElement.dataset.theme === 'light', col = s === 'stuck' ? (light ? ['#B25E00', '#B25E00', '#B25E00'] : ['#FFB13D', '#FFB13D', '#FFB13D']) : light ? ['#0B7A36', '#1F8A78', '#3D74B8'] : ['#2BE05E', '#27C9B0', '#5B96F0']; let move = false; g.clearRect(0, 0, px, px)
      for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
        if (Math.hypot(x - HALF, y - HALF) > 6.5) continue; const i = y * M + x, to = brightness(s, x, y, t, f), d = to - lit[i]; lit[i] = calm ? to : lit[i] + d * (1 - Math.exp(-dt * 13)); if (Math.abs(d) > 0.01) move = true
        const a = lit[i]; g.globalAlpha = 0.13 + 0.87 * a; g.fillStyle = a < 0.1 ? (light ? '#6E746F' : '#8C9490') : col[y > 7 ? 0 : y > 4 ? 1 : 2]; g.beginPath(); g.arc((x + 0.5) * pitch, (y + 0.5) * pitch, pitch * (0.2 + 0.2 * a), 0, 7); g.fill()
      }
      g.globalAlpha = 1; return move || s === 'in' || s === 'work' || s === 'stuck'
    }
    const step = (t: number) => { id = 0; const dt = Math.max(0, Math.min(0.05, (t - last) / 1000)); last = t; if (paint(Math.max(0, t - from) / 1000, dt) && !calm) id = requestAnimationFrame(step) }
    wake.current = () => { if (calm) paint(0.3, 1); else if (!id) { last = performance.now(); id = requestAnimationFrame(step) } }; wake.current()
    const theme = () => wake.current(); addEventListener('aurora:theme', theme); return () => { cancelAnimationFrame(id); id = -1; removeEventListener('aurora:theme', theme); wake.current = () => {} }
  }, [size])
  useEffect(() => { wake.current() }, [state, fill])
  return <canvas ref={box} className={'wd ' + state} style={{ width: size, height: size }} role="img" aria-label={label ?? WORDS[state]} />
}

// ---- focus hop: one frame that jumps to whatever is pointed at or reached with the keyboard, in that thing's own colour ----
/** Children marked with data-hop="a colour" are the stops. The jump is hard on purpose; a press squeezes the frame. */
export function Hop({ children, className = '', at, ...rest }: { children: ReactNode; className?: string; /** the marked child to stand on when nothing is pointed at */ at?: string } & Omit<React.HTMLAttributes<HTMLDivElement>, 'children'>) {
  const box = useRef<HTMLDivElement>(null), frame = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const b = box.current, f = frame.current; if (!b || !f) return
    const stand = (el: HTMLElement | null) => { if (!el || !b.contains(el)) { f.style.opacity = '0'; return } const r = el.getBoundingClientRect(), o = b.getBoundingClientRect(); Object.assign(f.style, { opacity: '1', left: r.left - o.left + b.scrollLeft + 'px', top: r.top - o.top + b.scrollTop + 'px', width: r.width + 'px', height: r.height + 'px' }); f.style.setProperty('--hop', el.dataset.hop || 'var(--accent)') }
    const home = () => stand(at ? b.querySelector<HTMLElement>(`[data-id="${CSS.escape(at)}"]`) : null)
    const over = (e: Event) => { const el = (e.target as HTMLElement).closest<HTMLElement>('[data-hop]'); if (el) stand(el) }
    const press = (e: Event) => { if ((e.target as HTMLElement).closest('[data-hop]') && !still()) gsap.fromTo(f, { scale: 0.975 }, { scale: 1, duration: 0.35, ease: 'back.out(2.4)' }) }
    home(); b.addEventListener('pointerover', over); b.addEventListener('focusin', over); b.addEventListener('pointerleave', home); b.addEventListener('pointerdown', press); window.addEventListener('resize', home)
    return () => { b.removeEventListener('pointerover', over); b.removeEventListener('focusin', over); b.removeEventListener('pointerleave', home); b.removeEventListener('pointerdown', press); window.removeEventListener('resize', home) }
  })
  return <div {...rest} ref={box} className={'mo-hop ' + className}>{children}<span ref={frame} className="mo-frame" aria-hidden="true" /></div>
}

// ---- process ring: one dot, a few stops, clockwise. It stands where the work stands. ----
export interface Stop { id: string; label: string; state: 'done' | 'now' | 'wait' | 'bad' }
export function Ring({ stops, size = 260, children }: { stops: Stop[]; size?: number; children?: ReactNode }) {
  const now = stops.findIndex(s => s.state === 'now' || s.state === 'bad'), at = now < 0 ? (stops.every(s => s.state === 'done') ? stops.length : 0) : now, box = useRef<SVGSVGElement>(null), was = useRef(0), R = 78, L = 2 * Math.PI * R, full = at === stops.length
  const point = (a: number) => [100 + R * Math.sin(a), 100 - R * Math.cos(a)]
  useEffect(() => {
    const el = box.current; if (!el) return
    const arc = el.querySelector<SVGElement>('.r-arc')!, dot = el.querySelector<SVGElement>('.r-dot')!, tail = el.querySelector<SVGElement>('.r-tail')!, wave = el.querySelector<SVGElement>('.r-wave')!, o = { p: was.current }
    const paint = (p: number, lag = 0) => { const f = p / stops.length, [x, y] = point(f * 2 * Math.PI); arc.style.strokeDasharray = `${f * L} ${L}`; tail.style.strokeDasharray = `${lag * L} ${L}`; tail.style.strokeDashoffset = String(-(f - lag) * L); dot.setAttribute('transform', `translate(${x} ${y})`) }
    if (still()) { paint(at); was.current = at; return }
    let before = o.p; const t = gsap.timeline()
    // Every stop on the way is visited: 0.45 s a leg, as long as it takes to read its name.
    for (let k = Math.floor(o.p) + (at >= o.p ? 1 : 0); at >= o.p ? k <= at : false; k++) t.to(o, { p: k, duration: 0.45, ease: 'power1.inOut', onUpdate: () => { paint(o.p, Math.min(0.1, Math.max(0, (o.p - before) / stops.length) * 7)); before = o.p }, onComplete: () => { const [x, y] = point((k / stops.length) * 2 * Math.PI); gsap.fromTo(wave, { attr: { r: 5, cx: x, cy: y }, opacity: 0.5 }, { attr: { r: 22 }, opacity: 0, duration: 0.7, ease: 'power3.out' }) } }, k === Math.floor(o.p) + 1 ? 0.25 : '+=0.12')
    if (at < o.p) { o.p = at; paint(at) } else paint(o.p)
    was.current = at; return () => { t.kill(); paint(at) }
  }, [at, stops.length]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={'mo-ring' + (full ? ' full' : '')} style={{ '--ring': size + 'px' } as CSSProperties}><svg ref={box} viewBox="0 0 200 200" role="img" aria-label={stops.map(s => `${s.label}: ${{ done: 'done', now: 'now', wait: 'to come', bad: 'needs you' }[s.state]}`).join(', ')}>
      <circle className="r-base" cx="100" cy="100" r={R} /><g transform="rotate(-90 100 100)"><circle className="r-arc" cx="100" cy="100" r={R} /><circle className="r-tail" cx="100" cy="100" r={R} /></g>
      {stops.map((s, i) => { const [x, y] = point((i / stops.length) * 2 * Math.PI); return <g key={s.id} className={'r-stop ' + s.state}><circle cx={x} cy={y} r="5.5" />{s.state === 'done' && <circle className="r-core" cx={x} cy={y} r="2" />}</g> })}
      <circle className="r-wave" cx="100" cy="100" r="5" opacity="0" /><g className="r-dot"><circle className="r-glow" r="11" /><circle r="6.5" /><circle className="r-core" r="2.6" /></g></svg>
      {stops.map((s, i) => { const a = (i / stops.length) * 2 * Math.PI; return <span key={s.id} className={'mo-stop ' + s.state} style={{ left: 50 + 50 * Math.sin(a) + '%', top: 50 - 50 * Math.cos(a) + '%', transform: `translate(${-50 + 50 * Math.sin(a)}%, ${-50 - 50 * Math.cos(a)}%)` }}><i>{String(i + 1).padStart(2, '0')}</i>{s.label}</span> })}
      <div className="mo-mid">{children}</div></div>)
}

// ---- words that arrive one after another, green first and then the colour of the text ----
export function Stream({ text, play = true }: { text: string; play?: boolean }) {
  const go = play && !still(), words = text.split(/(\s+)/); let n = 0
  return <>{words.map((w, i) => (/^\s*$/.test(w) ? w : <span key={i} className={go ? 'mo-word' : ''} style={go ? { animationDelay: Math.min(3.4, n++ * 0.05) + 's' } : undefined}>{w}</span>))}</>
}

// ---- a named cursor. It glides to where it is told, with a small arc, and keeps its size. ----
export function Pointer({ name, colour, x, y, mark }: { name: string; colour: string; x: number; y: number; mark?: ReactNode }) {
  const el = useRef<HTMLDivElement>(null), first = useRef(true)
  useLayoutEffect(() => {
    const e = el.current; if (!e) return
    if (first.current || still()) { gsap.set(e, { x, y }); if (first.current && !still()) gsap.fromTo(e.children, { scale: 0.3, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.25, ease: 'back.out(2.2)' }); first.current = false; return }
    const y0 = Number(gsap.getProperty(e, 'y')), x0 = Number(gsap.getProperty(e, 'x')), o = { p: 0 }, lift = Math.min(12, Math.hypot(x - x0, y - y0) / 12)
    const t = gsap.to(o, { p: 1, duration: 0.8, ease: 'power2.inOut', onUpdate: () => { gsap.set(e, { x: x0 + (x - x0) * o.p, y: y0 + (y - y0) * o.p - Math.sin(o.p * Math.PI) * lift }) } }); return () => { t.kill() }
  }, [x, y])
  return <div ref={el} className="mo-cursor" style={{ '--who': colour } as CSSProperties} aria-hidden="true"><svg width="20" height="24" viewBox="0 0 20 24"><path d="M2 2l15.500 9.300-7 1.600-3.700 6.600z" fill="var(--who)" stroke="var(--panel)" strokeWidth="1.600" strokeLinejoin="round" /></svg><span>{mark}{name}</span></div>
}
