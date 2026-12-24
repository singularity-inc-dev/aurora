import { partsOf, type Part } from '../../api/_lib/parts'

/**
 * Turns a project into a dotted map: one dot is one file, and every part of the code is its own land with a strip of water around it.
 * Files that live together lie together, because both the files and the dots are walked in one line that never jumps (a Hilbert curve for any rectangle).
 * The same files always give the same map, so people can learn where things are.
 */
export interface Land { part: Part; /** the dots, in the order of part.files */ cells: number[]; x: number; y: number; x0: number; y0: number; x1: number; y1: number }
export interface Chart { w: number; h: number; lands: Land[]; /** which file lies on a dot, or -1 */ at: Int32Array; /** which dot a file lies on */ of: Int32Array; /** which land a file belongs to */ land: Int16Array }

const sgn = (n: number) => (n > 0 ? 1 : n < 0 ? -1 : 0), half = (n: number) => Math.trunc(n / 2)
/** The generalised Hilbert curve (after Jakub Červený's gilbert, BSD-2): every dot of a w by h field once, neighbour after neighbour. */
export function walk(w: number, h: number): number[] {
  const out: number[] = []
  const go = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => {
    const W = Math.abs(ax + ay), H = Math.abs(bx + by), dax = sgn(ax), day = sgn(ay), dbx = sgn(bx), dby = sgn(by)
    if (H === 1) { for (let i = 0; i < W; i++) { out.push(y * w + x); x += dax; y += day } return }
    if (W === 1) { for (let i = 0; i < H; i++) { out.push(y * w + x); x += dbx; y += dby } return }
    let ax2 = half(ax), ay2 = half(ay), bx2 = half(bx), by2 = half(by); const w2 = Math.abs(ax2 + ay2), h2 = Math.abs(bx2 + by2)
    if (2 * W > 3 * H) { if (w2 % 2 && W > 2) { ax2 += dax; ay2 += day } go(x, y, ax2, ay2, bx, by); go(x + ax2, y + ay2, ax - ax2, ay - ay2, bx, by) }
    else { if (h2 % 2 && H > 2) { bx2 += dbx; by2 += dby } go(x, y, bx2, by2, ax2, ay2); go(x + bx2, y + by2, ax, ay, bx - bx2, by - by2); go(x + (ax - dax) + (bx2 - dbx), y + (ay - day) + (by2 - dby), -bx2, -by2, -(ax - ax2), -(ay - ay2)) }
  }
  if (w >= h) go(0, 0, w, 0, 0, h); else go(0, 0, 0, h, w, 0)
  return out
}
/** Is this dot inside the round-cornered field? */
const inside = (x: number, y: number, w: number, h: number) => Math.pow(Math.abs((x + 0.5) / w - 0.5) * 2, 3.2) + Math.pow(Math.abs((y + 0.5) / h - 0.5) * 2, 3.2) <= 1.04

export function chartOf(paths: string[], ratio = 1.9): Chart {
  if (!paths.length) return { w: 1, h: 1, lands: [], at: new Int32Array(1).fill(-1), of: new Int32Array(0), land: new Int16Array(0) }
  const parts = partsOf(paths), n = paths.length, pad = parts.map(p => 3 + 2.4 * Math.sqrt(p.files.length))
  let w = 1, h = 1, runs: number[][] = []
  for (let round = 0; round < 60; round++) {
    const need = parts.reduce((k, p, i) => k + p.files.length + pad[i], 0) / 0.93; h = Math.max(3, Math.round(Math.sqrt(need / ratio))); w = Math.max(4, Math.ceil(need / h))
    const line = walk(w, h).filter(c => inside(c % w, Math.floor(c / w), w, h)), who = new Int16Array(w * h).fill(-1), all = parts.reduce((k, p, i) => k + p.files.length + pad[i], 0)
    let from = 0, sum = 0; parts.forEach((p, i) => { sum += p.files.length + pad[i]; const to = i === parts.length - 1 ? line.length : Math.round((sum / all) * line.length); for (; from < to; from++) who[line[from]] = i })
    // Water: a dot that touches another land on its right or below stays empty.
    runs = parts.map(() => []); for (const c of line) { const x = c % w, y = Math.floor(c / w), me = who[c], other = (dx: number, dy: number) => { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) return false; const o = who[Y * w + X]; return o >= 0 && o !== me }; if (!other(1, 0) && !other(0, 1) && !other(1, 1)) runs[me].push(c) }
    const short = parts.map((p, i) => p.files.length - runs[i].length); if (short.every(s => s <= 0)) break
    short.forEach((s, i) => { if (s > 0) pad[i] += s + 1 })
  }
  const at = new Int32Array(w * h).fill(-1), of = new Int32Array(n).fill(-1), land = new Int16Array(n)
  const lands = parts.map((part, i): Land => {
    const cells = runs[i].slice(0, part.files.length); let x = 0, y = 0, x0 = w, y0 = h, x1 = 0, y1 = 0
    part.files.forEach((f, k) => { const c = cells[k]; if (c === undefined) return; at[c] = f; of[f] = c; land[f] = i; const X = c % w, Y = Math.floor(c / w); x += X; y += Y; x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y) })
    // The callout points at the dot nearest to the middle, so it never points at water.
    const m = Math.max(1, cells.length), cx = x / m, cy = y / m, near = cells.reduce((b, c) => { const d = (c % w - cx) ** 2 + (Math.floor(c / w) - cy) ** 2; return d < b.d ? { c, d } : b }, { c: cells[0] ?? 0, d: Infinity }).c
    return { part, cells, x: near % w, y: Math.floor(near / w), x0, y0, x1, y1 }
  })
  return { w, h, lands, at, of, land }
}
/** The small picture on a project's box: the same kind of map from nothing but the sizes of its parts. */
export function sketchOf(parts: Array<[string, number]>, dots = 230): Chart {
  const all = parts.reduce((n, p) => n + p[1], 0) || 1, k = Math.min(1, dots / all)
  return chartOf(parts.flatMap(([name, n], i) => Array.from({ length: Math.max(2, Math.round(n * k)) }, (_, j) => `${String.fromCharCode(97 + i)}${name.replace(/\//g, '-')}/${String(j).padStart(4, '0')}`)), 0.8)
}
