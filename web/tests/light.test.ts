import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { HEIGHTS } from '../src/components/Logo'
import { creditLine, usedPart } from '../src/next/alert'
import { where } from '../src/next/AppNext'
import { grain, soft } from '../src/next/light'

it('the mark goes from the lowest light at the peak to the highest at the feet, and the icon file has the same colours', () => {
  expect(HEIGHTS).toHaveLength(10); for (let i = 1; i < 10; i++) expect(HEIGHTS[i][1]).toBeGreaterThan(HEIGHTS[i - 1][1])
  const svg = readFileSync(new URL('../public/assets/aurora-mark.svg', import.meta.url), 'utf8'); for (const [c] of HEIGHTS) expect(svg).toContain(c)
})
it('a cell has the same number every time', () => { expect(grain(3, 4)).toBe(grain(3, 4)); expect(soft(-1)).toBe(0); expect(soft(2)).toBe(1) })
it('counts only what Hardy used against the credits', () => { expect(usedPart({ left: 80, used: [{ who: 'hardy', credits: 20 }, { who: 'tom', credits: 900 }] })).toEqual({ used: 20, all: 100, part: 0.2 }); expect(usedPart({ left: 0, used: [] }).part).toBe(0); expect(creditLine()).toBe(80) })
it('older settings addresses open the new pages', () => { expect(where('preferences').name).toBe('connections'); expect(where('preferences-account').name).toBe('account'); expect(where('preferences-reports').name).toBe('connections'); expect(where('preferences/limits').name).toBe('limits') })
