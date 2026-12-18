/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { randomBytes } from 'node:crypto'
import tailwindcss from '@tailwindcss/postcss'

type Root = any
type Rule = any
type AtRule = any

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
        if (!/^[a-z]+(\/[a-z-]+)?$/.test(name)) return next()
        try {
          // Same mapping as vercel.json rewrites, plus the agent/[action] function.
          const alias: Record<string, [string, string]> = { 'team/create': ['team', 'create'], 'team/member': ['team', 'member'], 'auth/signin': ['team', 'signin'], 'team/repo': ['team', 'repo'], 'team/onboarding': ['team', 'onboarding'], 'team/github-connect': ['team', 'github-connect'], 'team/github-return': ['team', 'github-return'], waitlist: ['team', 'waitlist'] }
          let file = `/api/${name}.ts`
          if (!alias[name] && /^team\/[a-z-]+$/.test(name)) alias[name] = ['team', name.slice(5)]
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
/**
 * The landing page (src/landing/landing.css) is written in Tailwind. This step runs after Tailwind and keeps all of that CSS inside the
 * `.lp` wrapper, so nothing in it can reach the app screens: it drops the @layer wrappers (so the app's plain CSS cannot out-rank it by layer),
 * and prefixes every top-level selector with `.lp`. The page-level rules the landing page needs are written as `html.lp-mode` and are left alone.
 */
export function scopeLanding() {
  const inside = (n: Rule | AtRule): boolean => { for (let p = n.parent as any; p; p = p.parent) if (p.type === 'rule') return true; return false }
  const keyframes = (n: Rule): boolean => { for (let p = n.parent as any; p; p = p.parent) if (p.type === 'atrule' && /keyframes$/i.test(p.name)) return true; return false }
  const scope = (sel: string): string => {
    const s = sel.trim()
    if (s.startsWith('html.lp-mode') || s === '.lp' || s.startsWith('.lp ')) return s
    if (/^(html|:root|:host|body)$/.test(s)) return '.lp'
    return '.lp ' + s
  }
  return {
    postcssPlugin: 'aurora-scope-landing',
    OnceExit(root: Root) {
      if (!/[\\/]src[\\/]landing[\\/]landing\.css$/.test(root.source?.input.file ?? '')) return
      const layers: AtRule[] = []
      root.walkAtRules('layer', (a: AtRule) => { layers.push(a) })
      for (const a of layers.reverse()) { if (a.nodes && a.nodes.length) a.replaceWith(...a.nodes); else a.remove() }
      root.walkRules((r: Rule) => {
        if (inside(r) || keyframes(r)) return
        r.selectors = [...new Set(r.selectors.map(scope))]
      })
    },
  }
}
scopeLanding.postcss = true

export default defineConfig({
  plugins: [react(), devApi()],
  css: { postcss: { plugins: [tailwindcss(), scopeLanding()] } },
  preview: { allowedHosts: true },
  test: { setupFiles: ['tests/setup.ts'] },
})
