import { describe, expect, it } from 'vitest'
import { ball, drawMind, type Pal } from '../src/next/Hardy'

const pal: Pal = { l: ['l1', 'l2', 'l3', 'l4'], a: ['a1', 'a2', 'a3', 'a4'], n: ['n1', 'n2', 'n3', 'n4'] }
/** A canvas that only writes down what it is told. */
function pen() { const log: string[] = [], c = new Proxy({} as Record<string, unknown>, { get: (o, k: string) => (k in o ? o[k] : (...a: unknown[]) => { log.push(k + ':' + a.map(x => (typeof x === 'number' ? x.toFixed(3) : x)).join()) }), set: (o, k: string, v) => { o[k] = v; log.push(k + '=' + v); return true } }); return { c: c as unknown as CanvasRenderingContext2D, log } }
const shot = (R: number, t: number, look = {}) => { const p = pen(); drawMind(p.c, 50, 50, R, t, pal, look); return p.log }

describe('the living sign', () => {
  it('its points lie on a ball', () => { for (const [x, y, z] of ball(120).p) expect(Math.hypot(x, y, z)).toBeCloseTo(1); expect(ball(120).links.length).toBeGreaterThan(100) })
  it.each([10, 16, 40])('stands still without work and moves with work, at radius %i', R => { expect(shot(R, 1, { live: 0 })).toEqual(shot(R, 9.3, { live: 0 })); expect(shot(R, 1)).not.toEqual(shot(R, 1.4)) })
  it('Hardy is only teal, an agent is only amber, and Hardy shows amber only for agents at work', () => {
    const ink = (l: string[]) => [...new Set(l.filter(x => /^(fill|stroke)Style=/.test(x)).map(x => x.split('=')[1][0]))].sort().join('')
    for (const R of [10, 16, 40]) { expect(ink(shot(R, 2))).toBe('l'); expect(ink(shot(R, 2, { hue: 'a' }))).toBe('a'); expect(ink(shot(R, 2, { agents: 2 }))).toBe('al') }
  })
})
