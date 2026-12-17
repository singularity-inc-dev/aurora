import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? (f === 'core' && p.includes('_lib') ? [] : walk(p)) : [p] })
const root = join(__dirname, '..')

describe('no demo left in the product', () => {
  it('nothing in the app source, API code, landing page or config says "demo"', () => {
    const files = [...walk(join(root, 'src')), ...walk(join(root, 'api')), join(root, 'vercel.json'), join(root, 'vite.config.ts'), join(root, 'index.html')]
    const hits = files.filter(f => /\.(tsx?|css|json|html)$/.test(f)).filter(f => /demo/i.test(readFileSync(f, 'utf8')))
    expect(hits).toEqual([])
  })
  it('no sample people, projects or repos remain in source', () => {
    const files = walk(join(root, 'src')).concat(walk(join(root, 'api'))).filter(f => /\.(tsx?)$/.test(f))
    const bad = /operon-ai-procurement|checkout-service|Example data|example project - read-only|\bAsha\b|\bRui\b/
    expect(files.filter(f => bad.test(readFileSync(f, 'utf8')))).toEqual([])
  })
})
