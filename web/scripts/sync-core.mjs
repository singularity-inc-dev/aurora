// packages/hardy-core/src is the source of truth. Vercel builds only web/, so a copy lives in api/_lib/core/.
// Run `pnpm sync-core` after changing the package. `pnpm test` fails if the copy is stale.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
const src = fileURLToPath(new URL('../../packages/hardy-core/src/', import.meta.url))
const dst = fileURLToPath(new URL('../api/_lib/core/', import.meta.url))
const HEADER = '// GENERATED COPY of packages/hardy-core/src. Do not edit here; edit the package and run `pnpm sync-core`.\n'
mkdirSync(dst, { recursive: true })
for (const f of readdirSync(src).filter(f => f.endsWith('.ts'))) writeFileSync(join(dst, f), HEADER + readFileSync(join(src, f), 'utf8'))
console.log('synced hardy-core')
