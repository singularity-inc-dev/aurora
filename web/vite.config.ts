import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** Dev only: serves web/api/*.ts at /api so `pnpm dev` runs the UI and the API together. On Vercel the functions run natively. */
function devApi(): Plugin {
  return {
    name: 'aurora-dev-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api', async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const name = url.pathname.replace(/^\/+/, '')
        if (!/^[a-z]+(\/[a-z]+)?$/.test(name)) return next()
        try {
          const [fn, sub] = name.split('/')
          const mod = await server.ssrLoadModule(sub ? `/api/${fn}/[action].ts` : `/api/${name}.ts`)
          if (sub) url.searchParams.set('action', sub)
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
export default defineConfig({ plugins: [react(), devApi()], preview: { allowedHosts: true } })
