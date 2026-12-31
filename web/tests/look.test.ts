import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const css = ['next.css', 'look.css', 'sky.css'].map(f => readFileSync(new URL('../src/next/' + f, import.meta.url), 'utf8')).join('\n')
/** The value each theme ends up with, in the order the browser applies the rules. */
const theme = (name: 'dark' | 'light') => {
  const t: Record<string, string> = {}
  for (const [, sel, body] of css.matchAll(/^((?::root,)?\[data-theme="(?:dark|light)"\])\{([^}]*)\}/gm)) if (sel.startsWith(':root') || sel.includes(name)) for (const [, k, v] of body.matchAll(/(--[\w-]+):([^;]+)/g)) t[k] = v
  return t
}
const light = (hex: string) => { const h = hex.length === 4 ? [...hex.slice(1)].map(c => c + c).join('') : hex.slice(1); const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }

it.each(['dark', 'light'] as const)('words can be read on every surface in the %s theme', name => {
  const t = theme(name)
  for (const word of ['--text', '--mute', '--atext', '--warn', '--bad', '--ag']) for (const on of ['--bg', '--frame', '--panel', '--raise']) expect(contrast(t[word], t[on]), `${word} on ${on}`).toBeGreaterThanOrEqual(4.5)
  expect(contrast(t['--btnt'], t['--btn'])).toBeGreaterThanOrEqual(4.5)
})
