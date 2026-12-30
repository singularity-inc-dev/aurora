import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { where } from '../src/next/AppNext'

const root = join(__dirname, '..')
describe('the new screens', () => {
  it('the helper people download is the one in tools', () => expect(readFileSync(join(root, 'public/aurora-agent.mjs'), 'utf8')).toBe(readFileSync(join(root, '../tools/aurora-agent/aurora-agent.mjs'), 'utf8')))
  it('older addresses still open the right page', () => { expect(where('cockpit')).toEqual({ name: 'home', arg: '' }); expect(where('join/ab-c_d')).toEqual({ name: 'join', arg: 'ab-c_d' }); expect(where('review-t-1-2')).toEqual({ name: 'review', arg: 't-1-2' }); expect(where('start').name).toBe('setup') })
  it('says Home, never Cockpit', () => { for (const f of [...readdirSync(join(root, 'src/next')), ...readdirSync(join(root, 'src/next/screens')).map(f => 'screens/' + f)].filter(f => f.endsWith('.tsx'))) expect(readFileSync(join(root, 'src/next', f), 'utf8'), f).not.toMatch(/Cockpit/) })
})
