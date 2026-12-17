/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { randomBytes } from 'node:crypto'

/** Dev only: serves web/api/*.ts at /api so `pnpm dev` runs the UI and the API together. On Vercel the functions run natively. */
function devApi(): Plugin {
  return {
    name: 'aurora-dev-api',
    apply: 'serve',
    configureServer(server) {
      // Local dev only: no AUTH_SECRET set means a random one for this dev server run (tokens die on restart). Deployed servers never do this.
      if (!process.env.AUTH_SECRET?.trim()) process.env.AUTH_SECRET = randomBytes(32).toString('hex')
      server.middlewares.use('/api', async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const name = url.pathname.replace(/^\/+/, '')
        if (!/^[a-z]+(\/[a-z]+)?$/.test(name)) return next()
        try {
          // Same mapping as vercel.json rewrites, plus the agent/[action] function.
          const alias: Record<string, [string, string]> = { 'team/create': ['team', 'create'], 'team/member': ['team', 'member'], 'auth/signin': ['team', 'signin'], 'auth/demo': ['team', 'demo'] }
          let file = `/api/${name}.ts`
          if (alias[name]) { file = `/api/${alias[name][0]}.ts`; url.searchParams.set('action', alias[name][1]) }
          else if (name.startsWith('agent/')) { file = '/api/agent/[action].ts'; url.searchParams.set('action', name.slice(6)) }
          else if (name.startsWith('billing/')) { file = '/api/billing/[action].ts'; url.searchParams.set('action', name.slice(8)) }
          const mod = await server.ssrLoadModule(file)
          let raw = ''
          for await (const c of req) raw += c
          const out: any = { statusCode: 200, headers: {} as Record<string, string> }
          const r: any = {
            setHeader: (k: string, v: string) => res.setHeader(k, v),
            status: (n: number) => { res.statusCode = n; return r },
            json: (b: unknown) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(b)) },
            end: () => res.end(),
          }
          await mod.default({ method: req.method, body: raw || undefined, query: Object.fromEntries(url.searchParams), headers: req.headers }, r)
          void out
        } catch { next() }
      })
    },
  }
}
export default defineConfig({ plugins: [react(), devApi()], preview: { allowedHosts: true }, test: { setupFiles: ['tests/setup.ts'] } })
