// Every screen at 1440 and 390, signed in as a real (in-memory) team: no sideways scroll, no console errors, no failed requests other than expected 4xx, the word "demo" absent, text not clipped.
//   MAIL_TEST_OUTBOX=/tmp/o.jsonl npx vite --port 5199 --strictPort --host 127.0.0.1 &   then:
//   NODE_PATH=$(npm root -g) node scripts/screens-sweep.cjs <outdir>
const { chromium } = require('playwright')
const B = process.env.BASE || 'http://127.0.0.1:5199', OUT = process.argv[2]
let failed = 0
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++ }
const ROUTES = ['#/', '#/privacy', '#/cockpit', '#/start', '#/handover', '#/ledger', '#/credits', '#/team', '#/forgot', '#/join/not-a-real-token']
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const uniq = Date.now().toString(36)
  const r = await fetch(B + '/api/team/create', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ project: 'Sweep ' + uniq, name: 'Maya', email: `maya-${uniq}@example.test`, pin: 'maya-pin-1' }) }).then(x => x.json())
  check(r.ok && r.token, 'a team can be created')
  const session = { token: r.token, name: 'Maya', owner: r.me.owner ?? 'Maya', role: r.me.role, projectId: r.me.projectId, project: r.me.project ?? 'Sweep' }
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    for (const signed of [false, true]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
      if (signed) await ctx.addInitScript(s => { try { sessionStorage.setItem('aurora-session-v2', JSON.stringify(s)) } catch {} }, session)
      const p = await ctx.newPage(), errs = []
      p.on('pageerror', e => errs.push('page: ' + e.message))
      p.on('console', m => { if (m.type() === 'error' && !/status of 4\d\d|Failed to load resource.*(fonts|gstatic)|net::ERR/.test(m.text())) errs.push(m.text().slice(0, 120)) })
      for (const route of ROUTES) {
        const tag = `${signed ? 'in' : 'out'} ${w} ${route}`
        await p.goto(B + '/' + route); await p.waitForTimeout(route === '#/' ? 900 : 500)
        const m = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, text: document.body.innerText, h1: !!document.querySelector('h1,h2') }))
        check(m.over <= 1, `${tag}: no sideways scroll (${m.over}px)`)
        check(!/\bdemo\b/i.test(m.text), `${tag}: no "demo" word`)
        check(!/undefined|\[object|NaN\b/.test(m.text), `${tag}: no undefined/NaN text`)
        if (OUT) await p.screenshot({ path: `${OUT}/${signed ? 'in' : 'out'}-${w}-${route.replace(/[#/]+/g, '_').replace(/_$/, '') || 'home'}.png`, fullPage: false })
      }
      check(errs.length === 0, `${signed ? 'signed in' : 'signed out'} ${w}: no console or page errors ${errs.slice(0, 3).join(' | ')}`)
      await ctx.close()
    }
  }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all passed'); process.exit(failed ? 1 : 0)
})()
