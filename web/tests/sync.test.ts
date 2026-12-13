import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
const src = new URL('../../packages/hardy-core/src/', import.meta.url), dst = new URL('../api/_lib/core/', import.meta.url)
describe('hardy-core copy', () => {
  it('web/api/_lib/core matches packages/hardy-core/src (run `pnpm sync-core` if this fails)', () => {
    const files = readdirSync(src).filter(f => f.endsWith('.ts'))
    expect(readdirSync(dst).filter(f => f.endsWith('.ts')).sort()).toEqual(files.sort())
    for (const f of files) expect(readFileSync(new URL(f, dst), 'utf8').split('\n').slice(1).join('\n')).toBe(readFileSync(new URL(f, src), 'utf8'))
  })
})
