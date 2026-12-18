// Browser checks that need real layout (the unit tests run without one). Not part of `pnpm test`.
//   cd web && npx vite --port 5199 --host 127.0.0.1 &      then:      NODE_PATH=$(npm root -g) node scripts/check-ui.cjs [outdir]
// Checks: (1) the brand lockup's icon, wordmark and pill share one centre line (within 2px) at 1440 and 390 on every screen that has it;
//         (2) setup step 2: grey info note always there, nothing green before linking, red errors, green only after the save, value kept, button state.
const { chromium } = require('playwright')
const B = process.env.BASE || 'http://127.0.0.1:5199', out = process.argv[2]
let failed = 0
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++ }
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const centres = (p, sel) => p.evaluate(sel => [...document.querySelectorAll(sel)].filter(r => r.getClientRects().length).map(root => {
    const c = e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2 }
    const icon = root.querySelector('[data-brand-icon]'), word = root.querySelector('.brand-word'), pill = root.querySelector('.brand-pill')
    return { icon: icon && c(icon), word: word && c(word), pill: pill && c(pill) } }), sel)
  // a dropdown: opened, it is fully inside the window, above everything, and does not cover its own trigger
  const dropdownOk = async (p, label, triggerSel) => {
    await p.locator(triggerSel).scrollIntoViewIfNeeded(); await p.click(triggerSel); await p.waitForTimeout(250)
    const r = await p.evaluate(sel => { const t = document.querySelector(sel).getBoundingClientRect(), l = document.querySelector('[role=listbox]'); if (!l) return null
      const b = l.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight
      const cx = b.left + b.width / 2, cy = b.top + Math.min(b.height / 2, 20), top = document.elementFromPoint(cx, cy)
      return { inside: b.left >= 0 && b.top >= 0 && b.right <= vw + 0.5 && b.bottom <= vh + 0.5, above: !!top && l.contains(top), clearOfTrigger: b.bottom <= t.top + 0.5 || b.top >= t.bottom - 0.5 } }, triggerSel)
    check(!!r, `${label}: opens`); if (r) { check(r.inside, `${label}: fully inside the window`); check(r.above, `${label}: drawn above other content`); check(r.clearOfTrigger, `${label}: does not cover its own trigger`) }
    await p.keyboard.press('Escape'); await p.waitForTimeout(200)
    check(await p.evaluate(sel => document.activeElement === document.querySelector(sel), triggerSel), `${label}: Esc returns focus to the trigger`)
  }
  const aligned = (label, list, needWord = true) => {
    check(list.length > 0, `${label}: a lockup is visible`)
    for (const c of list) { const v = [c.icon, c.pill, needWord ? c.word : c.icon].filter(x => x != null); check(Math.max(...v) - Math.min(...v) <= 2, `${label}: icon/wordmark/pill centres within 2px (${v.map(x => x.toFixed(1)).join(' / ')})`) }
  }
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage()
    await p.goto(B + '/'); await p.waitForTimeout(2200)
    aligned(`landing ${w}`, await centres(p, 'header [data-brand]'))
    await p.goto(B + '/#/cockpit'); await p.waitForTimeout(500)
    aligned(`sign-in ${w}`, await centres(p, '[data-brand]'))
    const name = 'ck-' + w + '-' + (Date.now() % 100000)
    const r = await p.evaluate(async n => (await fetch('/api/team/create', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ project: n, name: 'Owner', email: 'owner@example.test', pin: '123456' }) })).json(), name)
    await p.evaluate(s => sessionStorage.setItem('aurora-session-v2', JSON.stringify(s)), { token: r.token, ...r.me })
    await p.goto(B + '/#/start'); await p.reload(); await p.waitForTimeout(800)
    // signed in: the page top has only the Beta pill; the one lockup is the sidebar's (none on phones)
    const signed = await p.evaluate(() => ({ brands: [...document.querySelectorAll('main [data-brand], .mtop [data-brand]')].length, topPill: [...document.querySelectorAll('.topline .pill.beta, .mtop .pill.beta')].some(e => e.getClientRects().length) }))
    check(signed.brands === 0 && signed.topPill, `setup ${w}: no brand lockup in the header, only the Beta pill`)
    if (w > 1000) {
      const wd = await p.evaluate(() => Math.round(document.querySelector('aside.side').getBoundingClientRect().width))
      check(wd === 48, `collapsed sidebar is 48px wide (${wd})`)
      const collapsed = await p.evaluate(() => { const a = document.querySelector('aside [data-brand]'); return { word: !!a.querySelector('.brand-word'), pill: !!a.querySelector('.brand-pill'), icon: !!a.querySelector('[data-brand-icon]') } })
      check(collapsed.icon && !collapsed.word && !collapsed.pill, 'collapsed sidebar shows the icon only')
      await p.click('aside .side-toggle'); await p.waitForTimeout(400)
      const wd2 = await p.evaluate(() => Math.round(document.querySelector('aside.side').getBoundingClientRect().width))
      check(wd2 === 208, `expanded sidebar is 208px wide (${wd2})`)
      aligned(`expanded sidebar ${w}`, await centres(p, 'aside [data-brand]'), true)
      await p.click('aside .side-toggle')
    }
    await ctx.close()
  }
  // ---- dropdowns on the Team page, at both widths ----
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const c2 = await b.newContext({ viewport: { width: w, height: h } }), q = await c2.newPage()
    await q.goto(B + '/'); const tn = 'dd-' + w + '-' + (Date.now() % 100000)
    const rr = await q.evaluate(async n => (await fetch('/api/team/create', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ project: n, name: 'Owner', email: 'owner@example.test', pin: '123456' }) })).json(), tn)
    await q.evaluate(s => sessionStorage.setItem('aurora-session-v2', JSON.stringify(s)), { token: rr.token, ...rr.me })
    await q.goto(B + '/#/team'); await q.reload(); await q.waitForTimeout(900)
    await dropdownOk(q, `Role dropdown ${w}`, '#pf-r')
    await dropdownOk(q, `Agent tool dropdown ${w}`, '#pf-a')
    await c2.close()
  }
  // ---- setup step 2 ----
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await ctx.newPage()
  await p.goto(B + '/'); const name = 'st2-' + (Date.now() % 100000)
  const r = await p.evaluate(async n => (await fetch('/api/team/create', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ project: n, name: 'Owner', email: 'owner@example.test', pin: '123456' }) })).json(), name)
  await p.evaluate(s => sessionStorage.setItem('aurora-session-v2', JSON.stringify(s)), { token: r.token, ...r.me })
  await p.goto(B + '/#/start'); await p.reload(); await p.waitForTimeout(800)
  const kinds = () => p.$$eval('.note', n => n.map(x => x.getAttribute('data-kind')))
  check((await kinds()).length === 0, 'step 2 before anything is typed: no notes at all (nothing green)')
  check(!(await p.textContent('main')).includes('Repo linked'), 'nothing says "Repo linked"')
  check(await p.isDisabled('button:has-text("Link repo")'), 'the Link button is off while the box is empty')
  if (out) await p.screenshot({ path: out + '/step2-before-1440.png' })
  await p.fill('#rf-url', 'https://gitlab.com/a/b'); await p.click('button:has-text("Link repo")')
  check((await kinds()).includes('err') && !(await kinds()).includes('ok'), 'a wrong address shows a red error and no green')
  check((await p.inputValue('#rf-url')) === 'https://gitlab.com/a/b', 'the box keeps what was typed after an error')
  if (out) await p.screenshot({ path: out + '/step2-error-1440.png' })
  const resp = []
  p.on('response', x => { if (x.url().includes('/team/repo')) resp.push(x.status()) })
  await p.fill('#rf-url', 'git@github.com:Acme-Co/app.git'); await p.click('button:has-text("Link repo")')
  await p.waitForSelector('.note.ok')
  check(resp[0] === 200, 'the save request answered 200')
  check((await p.textContent('.note.ok')).includes('Linked: Acme-Co/app'), 'green "Linked: owner/repo" after the save')
  check((await p.inputValue('#rf-url')) === 'Acme-Co/app', 'the box keeps the saved repo')
  check(await p.isVisible('button:has-text("Continue")'), 'a clear Continue button is shown')
  check((await p.textContent('h1 + p')).includes('Step 2 of 6'), 'still on step 2 until Continue, so the result can be read')
  if (out) await p.screenshot({ path: out + '/step2-linked-1440.png' })
  await p.click('button:has-text("Continue")'); await p.waitForTimeout(500)
  check((await p.textContent('h1 + p')).includes('Step 3 of 6'), 'Continue moves to step 3')
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all passed'); process.exit(failed ? 1 : 0)
})()
