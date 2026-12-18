// Journey: create team -> verify email with a code -> invite -> join -> hand over the admin role -> accept -> remove.
// Needs the dev server started with MAIL_TEST_OUTBOX=<file> (mail goes to that file, never anywhere else).
//   MAIL_TEST_OUTBOX=/tmp/outbox.jsonl npx vite --port 5199 --host 127.0.0.1
//   NODE_PATH=$(npm root -g) node scripts/e2e-accounts.cjs /tmp/outbox.jsonl [screenshot-dir]
const { chromium } = require('playwright'); const fs = require('fs')
const B = process.env.BASE || 'http://127.0.0.1:5199', OUTBOX = process.argv[2], SHOTS = process.argv[3]
let failed = 0
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++ }
const mails = () => fs.readFileSync(OUTBOX, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
const lastTo = (to, re) => { const m = mails().filter(x => x.to === to && re.test(x.subject + x.text)).pop(); return m }
const code = m => /code is (\d{6})/.exec(m.text)[1]
const pick = async (p, id, label) => { await p.click('#' + id); await p.click(`[role=option]:has-text("${label}")`) }
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }) }
;(async () => {
  const b = await chromium.launch(), team = 'E2E' + (Date.now() % 100000)
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const tag = w === 1440 ? '' : '-390'
    const A = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(), Bn = await (await b.newContext({ viewport: { width: w, height: h } })).newPage()
    const T = team + (w === 1440 ? 'a' : 'b'), run = Date.now() % 1000000, emA = `owner${w}-${run}@example.test`, emB = `ben${w}-${run}@example.test`
    // 1. create team (alone or with others)
    await A.goto(B + '/#/cockpit'); await shot(A, 'gate' + tag)
    await A.fill('#cr-p', T); await A.fill('#cr-n', 'Owner'); await A.fill('#cr-e', emA); await A.fill('#cr-k', 'owner-pin-1')
    await A.click('button:has-text("Create team")'); await A.waitForURL('**/#/start'); check(!(await A.isVisible('text=Verify your email')), `${w}: the verify banner is not shown on the setup page`)
    await A.evaluate(() => { location.hash = '#/cockpit' }); await A.waitForSelector('#ve-code')
    check(await A.isVisible('text=Verify your email'), `${w}: after creating, the code box is open`)
    const m1 = lastTo(emA, /Your Aurora code/); check(!!m1 && /^\d{6}$/.test(code(m1)), `${w}: a 6-digit code was emailed to the creator`)
    await A.fill('#ve-code', '000000'); await A.click('button:has-text("Verify")'); await A.waitForSelector('text=That code is not right or has expired.')
    check(true, `${w}: a wrong code gives the one generic message`)
    await A.fill('#ve-code', code(m1)); await A.click('button:has-text("Verify")'); await A.waitForSelector('text=Email verified')
    check(true, `${w}: the right code verifies the address`)
    await shot(A, 'start-verified' + tag)
    // 2. invite
    await A.goto(B + '/#/team'); await A.waitForSelector('#pf-n')
    await A.fill('#pf-n', 'Ben'); await A.fill('#pf-e', emB); await A.click('button:has-text("Send invite")')
    await A.waitForSelector('text=Invite sent to'); check(true, `${w}: invite sent`)
    check((await A.inputValue('input[aria-label="Invite link"]')).includes('#/join/') && await A.$eval('input[aria-label="Invite link"]', e => e.readOnly), `${w}: the invite link is shown in a read-only box under the form`)
    await shot(A, 'team-admin' + tag)
    const inv = lastTo(emB, /invited you/); const link = /(http\S+#\/join\/\S+)/.exec(inv.text)[1]
    // 3. join
    await Bn.goto(link); await Bn.waitForSelector('#j-n'); await shot(Bn, 'join' + tag)
    check((await Bn.inputValue('#j-e')) === emB && await Bn.$eval('#j-e', e => e.readOnly), `${w}: invite page shows the locked email`)
    check(await Bn.isVisible(`text=Join ${T}`), `${w}: invite page names the team`)
    await Bn.fill('#j-k', 'ben-pin-123'); await Bn.click('button:has-text("Join the team")'); await Bn.waitForSelector('text=Welcome to')
    check(!(await Bn.isVisible('text=agent tool')), `${w}: no agent-tool question while joining`)
    await Bn.click('button:has-text("Next")'); await Bn.waitForSelector('text=Your first handover'); await shot(Bn, 'join-first' + tag)
    await Bn.click('button:has-text("Go to Handover")'); await Bn.waitForURL('**/#/handover')
    check(true, `${w}: the member finished two short screens and landed on Handover`)
    check(!(await Bn.isVisible('text=Verify your email')) , `${w}: the joined member's address is already verified (the mailed link proved it)`)
    // the same link cannot be used twice
    const C = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(); await C.goto(link); await C.waitForSelector('text=This invite link is not valid or has expired')
    check(true, `${w}: a used link is refused`); await C.context().close()
    // 4. hand over the admin role
    await A.goto(B + '/#/team'); await A.reload(); await A.waitForSelector('#tp-to')
    check(await A.isVisible('text=✓ verified'), `${w}: members list shows the verified badge`)
    await pick(A, 'tp-to', 'Ben'); await A.click('button:has-text("Send me a code")'); await A.waitForSelector('#ca-pin')
    const m2 = lastTo(emA, /Confirm handing over/); check(!!m2, `${w}: the code went to the admin's own address`)
    await A.fill('#ca-code', code(m2)); await A.fill('#ca-pin', 'owner-pin-1'); await A.click('button:has-text("Confirm")'); await A.waitForSelector('text=Offer sent to Ben')
    check(true, `${w}: offer sent after code + PIN`)
    // 5. Ben accepts
    await Bn.reload(); await Bn.waitForSelector('text=wants to make you admin'); await shot(Bn, 'banner' + tag)
    await Bn.click('button:has-text("Accept")'); await Bn.waitForSelector('text=wants to make you admin', { state: 'detached' })
    await Bn.goto(B + '/#/team'); await Bn.reload(); await Bn.waitForSelector('text=Members')
    check(await Bn.isVisible('text=Invite a person'), `${w}: Ben is now admin (Team page opens)`)
    await A.goto(B + '/#/team'); await A.reload(); await A.waitForSelector('text=Only a team admin can open this page')
    check(true, `${w}: the old admin is now a member`)
    // 6. new admin removes the old one: that session ends at once
    await Bn.waitForSelector('.member-row'); await shot(Bn, 'team-new-admin' + tag); await Bn.click('button[aria-label^="Actions for"], button:has-text("⋯")'); await Bn.click('[role=menuitem]:has-text("Remove from team")')
    await Bn.waitForSelector('[role=alertdialog]'); await shot(Bn, 'remove-confirm' + tag)
    await Bn.click('button:has-text("Remove Owner")'); await Bn.waitForSelector('text=was removed')
    await A.goto(B + '/#/cockpit'); await A.reload(); await A.waitForSelector('text=Create a team')
    check(true, `${w}: the removed person is signed out and sees the sign-in page`)
    await A.context().close(); await Bn.context().close()
  }
  await b.close(); if (failed) { console.log(failed + ' failed'); process.exit(1) } console.log('all passed')
})().catch(e => { console.error(e.message.split('\n').slice(0, 6).join('\n')); process.exit(1) })
