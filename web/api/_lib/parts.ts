/** Splits a project into the parts a person thinks in: its folders, and the folders inside one that holds most of the files. Pure: the server uses it for the small picture, the screen for the map. */
export interface Part { id: string; name: string; files: number[] }
export const ROOT = 'Top level', REST = 'Everything else'
const MAX = 12
export function partsOf(paths: string[]): Part[] {
  let list: Array<{ dir: string; at: number[] }> = []
  const split = (at: number[], dir: string) => { const m = new Map<string, number[]>(), n = dir ? dir.length + 1 : 0; for (const i of at) { const cut = paths[i].indexOf('/', n), k = cut < 0 ? dir : paths[i].slice(0, cut), l = m.get(k); if (l) l.push(i); else m.set(k, [i]) } return [...m].map(([d, l]) => ({ dir: d, at: l })) }
  list = split(paths.map((_, i) => i), '')
  const whole = new Set<string>() // cannot be split any further
  while (list.length < MAX) {
    const big = list.filter(g => g.dir && !whole.has(g.dir) && g.at.length > Math.max(6, paths.length * 0.22)).sort((a, b) => b.at.length - a.at.length)[0]; if (!big) break
    const kids = split(big.at, big.dir), more = kids.filter(k => k.dir !== big.dir)
    if (!more.length) { whole.add(big.dir); continue }
    if (kids.some(k => k.dir === big.dir)) whole.add(big.dir)
    list = [...list.filter(g => g !== big), ...kids]
  }
  list.sort((a, b) => b.at.length - a.at.length)
  // A folder that only holds one other folder gets the name of the inner one: db/migrations, not db.
  for (const g of list) while (g.dir) { const n = g.dir.length + 1, cut = paths[g.at[0]].indexOf('/', n), deep = cut < 0 ? '' : paths[g.at[0]].slice(0, cut + 1); if (!deep || !g.at.every(i => paths[i].startsWith(deep))) break; g.dir = deep.slice(0, -1) }
  const small = list.filter((g, i) => i >= MAX - 1 || (list.length > 6 && g.at.length < paths.length * 0.006)), keep = small.length > 1 ? list.filter(g => !small.includes(g)) : list
  const out = keep.map((g): Part => ({ id: g.dir || '.', name: g.dir || ROOT, files: g.at.sort((a, b) => a - b) }))
  if (small.length > 1) out.push({ id: '*', name: REST, files: small.flatMap(g => g.at).sort((a, b) => a - b) })
  return out.sort((a, b) => (paths[a.files[0]] < paths[b.files[0]] ? -1 : 1))
}
