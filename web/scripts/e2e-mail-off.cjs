// With NO email settings on the server: no banner, no Send code, the Team page says email is off, and an invite still works through its link.
//   npx vite --port 5199 --strictPort --host 127.0.0.1 &      (no MAIL_TEST_OUTBOX)     then:     NODE_PATH=$(npm root -g) node scripts/e2e-mail-off.cjs [shot-dir]
const { chromium } = require('playwright')
const B = process.env.BASE || 'http://127.0.0.1:5199', SHOTS = process.argv[2]
let failed = 0
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++ }
;(async () => {
  const b = await chromium.launch()
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const tag = w === 1440 ? '' : '-390', run = Date.now() % 1000000
    const ctx = await b.newContext({ viewport: { width: w, height: h } }), A = await ctx.newPage(), Bn = await (await b.newContext({ viewport: { width: w, height: h } })).newPage()
    const shot = (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/${n}.png` })
    await A.goto(B + '/#/cockpit')
    await A.fill('#cr-p', `Off${w}x${run}`); await A.fill('#cr-n', 'Owner'); await A.fill('#cr-e', `own${run}@example.test`); await A.fill('#cr-k', 'owner-pin-1')
    await A.click('button:has-text("Create team")'); await A.waitForURL('**/#/start')
    await A.evaluate(() => { location.hash = '#/cockpit' }); await A.waitForSelector('text=Hardy'); await A.waitForTimeout(600)
    check(!(await A.isVisible('text=Verify your email')) && !(await A.isVisible('text=Add and verify your email')), `${w}: no verify banner when email is off`)
    check(!(await A.isVisible('button:has-text("Send code")')) && !(await A.isVisible('text=Ask your admin')), `${w}: no Send code button and no "ask your admin"`)
    check(!(await A.isVisible('text=could not be reached')), `${w}: nothing says the server could not be reached`)
    await shot(A, 'mailoff-cockpit' + tag)
    await A.evaluate(() => { location.hash = '#/team' }); await A.waitForSelector('text=Not set up'); 
    check(await A.isVisible('text=Email is not switched on for this Aurora server yet.'), `${w}: the Team page has the quiet line`)
    check(await A.isDisabled('button:has-text("Send a test email to me")'), `${w}: the test email button is off`)
    await A.fill('#pf-n', 'Ben'); await A.fill('#pf-e', `ben${run}@example.test`); await A.click('button:has-text("Send invite")')
    await A.waitForSelector('input[aria-label="Invite link"]')
    const link = await A.inputValue('input[aria-label="Invite link"]')
    check(link.includes('#/join/') && await A.$eval('input[aria-label="Invite link"]', e => e.readOnly), `${w}: the invite link is in a read-only box`)
    check(await A.isVisible('text=Copy the link and send it to them yourself'), `${w}: the message says email is off and to copy the link`)
    const box = await A.$eval('input[aria-label="Invite link"]', e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight })
    check(box, `${w}: the link box is scrolled into view`)
    check(await A.isVisible('button[aria-label="Copy the invite link for Ben"]'), `${w}: the open-invites list has Copy link for Ben`)
    await shot(A, 'mailoff-team' + tag)
    await Bn.goto(link); await Bn.waitForSelector('#j-n'); await Bn.fill('#j-k', 'ben-pin-123'); await Bn.click('button:has-text("Join the team")'); await Bn.waitForSelector('text=Welcome to')
    check(true, `${w}: Ben joined from the copied link`)
    await Bn.close(); await ctx.close()
  }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all passed'); process.exit(failed ? 1 : 0)
})()
