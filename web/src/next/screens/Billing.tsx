import { useEffect, useState, type ReactNode } from 'react'
import { Lane } from '../light'
import { Seal } from '../motion'
import { when } from '../plan'
import { go, useStore } from '../store'
import { Do, Head, I, Panel, Tag } from '../ui'

const usd = (cents: number) => '$' + (cents / 100).toFixed(cents % 100 ? 2 : 0)
/** What was there before the person left for Stripe, so the page they come back to can see the payment arrive. */
const BEFORE = 'aurora-before-pay'
type Before = { what: 'seats' | 'credits'; left: number; seats: number; n: number }
const before = (): Before | null => { try { return JSON.parse(sessionStorage.getItem(BEFORE) ?? 'null') } catch { return null } }
const keep = (b: Before | null) => { try { b ? sessionStorage.setItem(BEFORE, JSON.stringify(b)) : sessionStorage.removeItem(BEFORE) } catch { /* storage blocked: the page then only shows the balance */ } }
/** Stripe's words for a subscription whose last bill was not paid. */
export const unpaid = (s: string | null) => !!s && ['past_due', 'unpaid', 'incomplete'].includes(s)

/** Where the person is on the way to a paid order. */
export const Way = ({ at, names = ['Your order', 'Pay on Stripe', 'Done'] }: { at: 1 | 2 | 3; names?: string[] }) => <ol className="way" aria-label="Steps">{names.map((t, i) => <li key={t} className={i + 1 === at ? 'on' : i + 1 < at ? 'done' : ''} aria-current={i + 1 === at ? 'step' : undefined}><Lane at={i + 1 < at ? 1 : i + 1 === at ? 0.5 : 0} move={false} h={14} /><span>{t}</span></li>)}</ol>

export function Plans() {
  const { data } = useStore(), p = data.price, li = (t: string) => <li key={t}>{I.check}<span>{t}</span></li>, paid = data.credits.seats > 0, n = data.people.length
  return (<>
    <Head title="Plans" sub="Test prices. No real money moves while Aurora is in pilot." />
    <div className="price">
      <section className="n-panel"><h2>Pilot</h2><div className="amt">Free</div><p className="cap">For trying Aurora on real work.</p><ul>{['Every screen and every rule', 'Pilot credits for Hardy', 'Your own agents, on your own plan'].map(li)}</ul><button className="n-btn big" disabled>{paid ? 'You have moved on' : 'Your plan now'}</button></section>
      <section className="n-panel pick"><h2>Aurora</h2><div className="amt num">{usd(p.seatCents)}<small>a person, each month</small></div><p className="cap num">{n > 1 ? `${usd(p.seatCents * n)} a month for the ${n} of you.` : 'For one person or a whole team.'}</p><ul>{['As many handovers as you like', 'Claude Code and Codex', 'Checks, reports and the full ledger'].map(li)}</ul><button className="n-btn go big" onClick={() => go('pay-seats')}>{paid ? 'Change seats' : 'Choose Aurora'}</button></section>
      <section className="n-panel"><h2>Credit pack</h2><div className="amt num">{usd(p.packCents)}<small>once</small></div><p className="cap num">{p.packCredits} credits for Hardy.</p><ul>{['Shared by the whole team', 'They do not run out at the end of the month', 'Set a limit for each job'].map(li)}</ul><button className="n-btn big" onClick={() => go('pay-credits')}>Buy a pack</button></section>
    </div></>)
}

/** The order. The card itself is only ever typed on Stripe's own page. */
export function Pay({ what }: { what: 'seats' | 'credits' }) {
  const { data, act } = useStore(), c = data.credits, seats = what === 'seats', has = seats && c.seats > 0, [n, setN] = useState(Math.max(1, c.seats || data.people.length)), unit = seats ? data.price.seatCents : data.price.packCents, count = seats ? n : 1, same = has && n === c.seats, locked = has && !data.admin
  const pay = async () => { keep({ what, left: c.left, seats: c.seats, n: count }); const r = await act.pay(what, n); if (r !== 'gone') keep(null); if (r === 'changed') go('billing') }
  return (<>
    <Head title={has ? 'Change your seats' : seats ? 'Your order' : 'Buy credits'} sub={has ? `You have ${c.seats} ${c.seats === 1 ? 'seat' : 'seats'} now.` : 'Check it here. You pay on the next page.'} />{!has && <Way at={1} />}
    <div className="n-grid g-32">
      <Panel title={seats ? 'Aurora, monthly' : 'Credit pack'} icon={seats ? I.team : I.credits} sub={seats ? `${usd(unit)} a person, each month` : `${data.price.packCredits} credits, paid once`}>
        {seats ? <div className="seat"><div><b>How many people?</b><p className="cap">{data.people.length === 1 ? 'One person is in Aurora now.' : `${data.people.length} people are in your team now.`}</p></div><div className="seat-n"><button type="button" className="n-icon" aria-label="One fewer" disabled={n <= 1 || locked} onClick={() => setN(n - 1)}>{I.minus}</button><b className="num" aria-live="polite">{n}</b><button type="button" className="n-icon" aria-label="One more" disabled={n >= 50 || locked} onClick={() => setN(n + 1)}>{I.plus}</button></div></div> : <p className="cap num">You have {c.left} credits. After this you have {c.left + data.price.packCredits}.</p>}
        {seats && n < data.people.length && <p className="n-say warn" style={{ marginTop: 16 }}>That is fewer seats than people in your team.</p>}
        <ul className="rv-list" style={{ marginTop: 20 }}>{(seats ? ['Billed every month until you cancel', 'Cancel under Billing. You keep Aurora until the end of the month you paid for', 'Your code and your ledger stay yours'] : ['Shared by the whole team', 'They do not run out at the end of the month', 'Hardy never buys more by himself']).map(t => <li key={t}><span className="n-mark pass">{I.check}</span><span>{t}</span></li>)}</ul></Panel>
      <Panel title="Total" icon={I.report} sub="In US dollars"><div className="sum num"><div><span className="cap">{count} x {usd(unit)}</span><span>{usd(count * unit)}</span></div>{has && !same && <div><span className="cap">Now you pay</span><span>{usd(c.seats * unit)}</span></div>}<div className="tot"><span>{seats ? 'Each month' : 'Today'}</span><span>{usd(count * unit)}</span></div></div>
        {has ? <Do className="n-btn go big full" disabled={!data.on.stripe || same || locked} ask={`Yes, ${usd(count * unit)} a month`} wait="Changing" run={pay}>{same ? 'Nothing changed' : `Change to ${n} ${n === 1 ? 'seat' : 'seats'}`}</Do> : <Do className="n-btn go big full" disabled={!data.on.stripe} wait="Opening Stripe" run={pay}>Pay {usd(count * unit)} on Stripe</Do>}
        <p className="cap" style={{ marginTop: 12 }}>{locked ? 'Only the admin can change this.' : !data.on.stripe ? 'You cannot pay yet. Everything is free during the pilot.' : has ? 'Stripe uses the card you already gave it and adjusts your next bill.' : 'Aurora never sees your card. Test mode: use a Stripe test card, no real money moves.'}</p></Panel>
    </div></>)
}

const Card = ({ children }: { children: ReactNode }) => <section className="n-panel fin">{children}</section>
/** Back from Stripe. It waits until Stripe has told Aurora, and says so when that takes long. */
export function Paid() {
  const { data, act } = useStore(), c = data.credits, [was] = useState(before), [late, setLate] = useState(false), here = !was || (was.what === 'credits' ? c.left > was.left : c.seats > 0 && c.seats !== was.seats)
  useEffect(() => { if (here) { keep(null); return } const id = setInterval(() => void act.look(), 3000), t = setTimeout(() => setLate(true), 45_000); return () => { clearInterval(id); clearTimeout(t) } }, [here]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!here) return <><Way at={2} /><Card><Lane at={0.7} h={28} /><h1>{late ? 'This takes longer than usual' : 'Waiting for Stripe'}</h1><p className="cap">{late ? 'Your payment is safe with Stripe. It shows up here as soon as Stripe tells Aurora. You can go on working.' : 'Stripe has your payment and is telling Aurora. This usually takes a few seconds.'}</p><div className="fin-b"><button className="n-btn" onClick={() => go('home')}>Go to Home</button>{late && <button className="n-btn quiet" onClick={() => go('help')}>Get help</button>}</div></Card></>
  return <><Way at={3} /><Card><Seal size={72} label="Paid" /><h1>Payment complete</h1><p className="cap num">{was?.what === 'seats' ? `${c.seats} ${c.seats === 1 ? 'person' : 'people'} can work in Aurora.` : `You have ${c.left} credits now.`} Your receipt is under Billing.</p><div className="fin-b"><button className="n-btn go" onClick={() => go('handover')}>Hand something over</button><button className="n-btn" onClick={() => go('billing')}>Open Billing</button></div></Card></>
}
/** Back from Stripe without paying. */
export function Cancelled() {
  const [was] = useState(before)
  return <><Way at={1} /><Card><h1>You did not pay</h1><p className="cap">You left Stripe before the end, so nothing was charged and nothing changed.</p><div className="fin-b"><button className="n-btn go" onClick={() => go(was?.what === 'credits' ? 'pay-credits' : 'pay-seats')}>Try again</button><button className="n-btn" onClick={() => go('plans')}>See plans</button></div></Card></>
}

/** Plan, card, receipts and what was paid. Cards and receipts live at Stripe; this page is the door to them. */
export function Billing() {
  const { data, all, act } = useStore(), c = data.credits, bad = unpaid(c.seatStatus), rows = all.ledger.filter(r => r.kind === 'billing' && r.who === 'Stripe'), any = rows.length > 0 || c.seats > 0
  return (<>
    <Head title="Billing" sub="Your plan, your card and your receipts." />
    {bad && <section className="tro"><div className="tro-in"><b>Your last payment did not go through</b><Do className="n-btn sm" wait="Opening Stripe" run={() => act.billing()}>Change your card</Do></div></section>}
    <div className="n-grid g-2">
      <Panel title="Plan" icon={I.team} sub={c.seats ? 'Aurora, monthly' : 'Pilot'} side={<Tag s={bad ? 'stuck' : c.seats ? 'done' : 'plain'}>{bad ? 'Not paid' : c.seats ? 'Active' : 'Free'}</Tag>}><dl className="sum num"><div><dt className="cap">Seats</dt><dd>{c.seats || 'None'}</dd></div><div><dt className="cap">People in Aurora</dt><dd>{data.people.length}</dd></div><div className="tot"><dt>Each month</dt><dd>{usd(c.seats * data.price.seatCents)}</dd></div></dl><button className="n-btn full" style={{ marginTop: 18 }} onClick={() => go(c.seats ? 'pay-seats' : 'plans')}>{c.seats ? 'Change seats' : 'See plans'}</button></Panel>
      <Panel title="Card, receipts and cancelling" icon={I.credits} sub="Kept by Stripe, not by Aurora"><p>Change your card, download every receipt, or cancel. If you cancel, you keep Aurora until the end of the month you paid for.</p><div style={{ height: 18 }} /><Do className="n-btn full" disabled={!data.on.stripe || !any} wait="Opening Stripe" run={() => act.billing()}>Open Stripe</Do><p className="cap" style={{ marginTop: 12 }}>{!data.on.stripe ? 'You cannot pay yet. Everything is free during the pilot.' : any ? 'Stripe opens in this tab and brings you back.' : 'It opens after your first payment.'}</p></Panel></div>
    <Panel title="Refunds" icon={I.report} sub="First 14 days, a wrong charge, or something that did not work"><p>Answer a few questions and your request starts. A person answers within 3 working days. <a href="#terms">The refund rules</a></p><div className="fin-b"><button className="n-btn" onClick={() => go('refund')}>Ask for a refund</button><button className="n-btn quiet" onClick={() => go('refund-withdraw')}>EU and UK: withdraw from contract here</button></div></Panel>
    <Panel title="Payments" icon={I.ledger} sub="As Stripe told Aurora" flush>{rows.length === 0 ? <div className="n-empty"><b>No payments yet.</b>They show up here within a minute.</div> : <ul className="n-rows">{rows.map(r => <li key={r.seq}><span className="grow"><b>{r.what.replace(/ \([a-z_.]+\)$/, '')}</b><span className="cap">{when(r.at)}</span></span><code className="cap">{r.proof}</code></li>)}</ul>}</Panel>
  </>)
}
