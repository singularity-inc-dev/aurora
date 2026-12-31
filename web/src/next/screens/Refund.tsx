import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from '../../api'
import { useSession } from '../../auth'
import { CONTACT_EMAIL } from '../../landing/site'
import { ABOUTS, BUYERS, DETAILS, HELPED, PLACES, REASONS, RULES, STATES, WANTS, WHENS, WORDS_MAX, WORDS_MIN, hasRight, linesOf, missing, ruleOf, type About, type Answers, type Need, type Paid } from '../../../api/_lib/refund'
import type { RefundView } from '../../../api/_lib/billing/refunds'
import { Lane } from '../light'
import { when } from '../plan'
import { explain } from '../server'
import { Copy, Do, Head, I, Panel, Tag } from '../ui'
import { Way } from './Billing'

type Got = { payments: Paid[]; requests: RefundView[] }
/** One question with its answers. Real radio buttons, so arrow keys and screen readers work. */
function Ask({ id, title, opts, value, set, small }: { id: string; title: string; opts: ReadonlyArray<readonly [string, ReactNode, ReactNode?]>; value?: string; set: (v: string) => void; small?: boolean }) {
  return <fieldset className={'rq' + (small ? ' two' : '')} id={'q-' + id}><legend>{title}</legend><div>{opts.map(([v, t, more]) => <label key={v} className={v === value ? 'on' : ''}><input type="radio" name={id} checked={v === value} onChange={() => set(v)} /><span><b>{t}</b>{more && <small>{more}</small>}</span></label>)}</div></fieldset>
}
const FIRST: Need[] = ['place', 'buyer', 'payment', 'when'], SECOND: Need[] = ['about', 'reason', 'detail', 'helped', 'want']
const tone = (s: RefundView['state']) => (s === 'paid' || s === 'agreed' ? 'done' : s === 'declined' ? 'stuck' : s === 'looking' ? 'working' : 'plain') as 'done' | 'stuck' | 'working' | 'plain'

/** Asking for money back. A request starts only when every question is answered; the 14-day right in the EU and the UK needs none of the questions about why. */
export default function Refund({ short }: { /** the direct way for private buyers in the EU and the UK */ short?: boolean }) {
  const [got, setGot] = useState<Got | null>(null), [down, setDown] = useState(''), [a, setA] = useState<Answers>(short ? { buyer: 'self' } : {}), [at, setAt] = useState<1 | 2 | 3>(1), [err, setErr] = useState(''), [sent, setSent] = useState<{ r: RefundView; mailed: boolean } | null>(null), top = useRef<HTMLDivElement>(null), me = useSession()
  const load = async () => { setDown(''); const r = await api<Got>('/billing/refund'); if (r.ok) setGot(r.data); else setDown(explain(r)) }
  useEffect(() => { void load() }, [])
  const paid = got?.payments ?? [], put = (p: Answers) => { setErr(''); setA(o => ({ ...o, ...p })) }, left = missing(a, paid), right = !!a.payment && hasRight(a, paid) && !left.length, rule = ruleOf(a, paid)
  const one = left.filter(x => FIRST.includes(x)), two = left.filter(x => SECOND.includes(x)), total = right ? 3 : 9 + (a.payment === 'other' ? 1 : 0), done = right ? 3 : Math.max(0, total - left.length - (one.length && !a.about ? 6 : 0)), g = a.about as About | undefined
  const step = (n: 1 | 2 | 3) => { setAt(n); requestAnimationFrame(() => { top.current?.scrollIntoView({ block: 'start' }); top.current?.focus({ preventScroll: true }) }) }
  const send = async () => {
    const r = await api<{ request: RefundView; mailed: boolean; requests: RefundView[] }>('/billing/refund', { method: 'POST', body: a }, 30_000); if (!r.ok) { setErr(explain(r)); return }
    setGot(o => ({ payments: o?.payments ?? [], requests: r.data.requests })); setSent({ r: r.data.request, mailed: r.data.mailed }); step(1)
  }
  if (down) return <><Head title="Refund" /><div className="n-panel n-empty"><b>This page could not load.</b>{down}<br /><button className="n-btn go" onClick={load}>Try again</button><p className="cap" style={{ marginTop: 14 }}>You can also write to {CONTACT_EMAIL}.</p></div></>
  if (!got) return <><Head title="Refund" /><div className="n-panel n-empty" aria-busy="true"><b>Looking up your payments</b></div></>
  const list = got.requests.length > 0 && <Panel title="Your requests" icon={I.report} sub={`${got.requests.length} sent`} flush><ul className="n-rows">{got.requests.map(r => <li key={r.id}><span className="grow"><b className="num">{r.id}</b><span className="cap">{when(r.at)}. {r.lines.find(l => l[0] === 'Payment')?.[1]}</span>{r.answer && <span className="rf-a">{r.answer}</span>}</span><Tag s={tone(r.state)}>{STATES[r.state]}</Tag></li>)}</ul></Panel>
  if (sent) return <><section className="n-panel fin" ref={top} tabIndex={-1}><Lane at={1} h={28} /><h1>{sent.r.rule === 'right' ? 'We received your withdrawal' : 'We received your request'}</h1><p>Your number is <b className="num">{sent.r.id}</b>. A person reads it and answers within 3 working days.</p><p className="cap">{sent.mailed ? 'We sent you a copy by email, with the date and the time.' : 'We could not send you a copy by email. Copy it here and keep it.'}</p><div className="fin-b">{!sent.mailed && <Copy label="Copy my request" text={[`Refund request ${sent.r.id}, ${sent.r.at}`, ...sent.r.lines.map(l => l.join(': '))].join('\n')} />}<a className="n-btn" href="#billing">Back to Billing</a></div></section>{list}</>
  const pays = [...paid.map(p => [p.id, p.what, `Paid ${when(p.at)}`] as const), ['other', paid.length ? 'It is not in this list' : 'I was charged, but I see no payment here', undefined] as const]
  return (<><div ref={top} tabIndex={-1} style={{ outline: 'none', scrollMarginTop: 90 }}><Head title={short ? 'Withdraw from the contract' : 'Ask for a refund'} sub={short ? 'For people in the EU and the UK who bought Aurora for themselves, in the first 14 days. No reason needed.' : 'Answer every question and your request starts. It takes about two minutes.'} /></div>
    <Way at={at} names={right ? ['Your payment', 'Confirm', 'Sent'] : ['Your payment', 'What went wrong', 'Check and send']} />
    <div className="n-grid g-32 rf"><section className="n-panel"><div className="n-pb">
      {at === 1 && <>
        <Ask id="place" small title="Where do you live?" opts={short ? PLACES.filter(p => p[0] === 'eu' || p[0] === 'uk') : PLACES} value={a.place} set={v => put({ place: v })} />
        {!short && <Ask id="buyer" small title="Who did you buy it for?" opts={BUYERS} value={a.buyer} set={v => put({ buyer: v })} />}
        <Ask id="payment" title="Which payment is it?" opts={pays} value={a.payment} set={v => put({ payment: v, when: undefined })} />
        {a.payment === 'other' && <Ask id="when" small title="When did you pay?" opts={WHENS} value={a.when} set={v => put({ when: v })} />}
        <footer className="rf-f"><button type="button" className="n-btn go" disabled={one.length > 0} onClick={() => step(2)}>{right ? 'Withdraw from contract here' : 'Next'}</button>{one.length > 0 && <span className="cap">{one.length === 1 ? 'One question is still open.' : `${one.length} questions are still open.`}</span>}{short && one.length === 0 && !right && <span className="cap">This payment is older than 14 days, so we ask a few questions.</span>}</footer></>}
      {at === 2 && !right && <>
        <Ask id="about" title="What is it about?" opts={ABOUTS} value={a.about} set={v => put({ about: v, reason: undefined, detail: undefined })} />
        {g && <><Ask id={'reason-' + g} small title="Which one fits best?" opts={REASONS[g]} value={a.reason} set={v => put({ reason: v })} />
          <Ask id={'detail-' + g} small title={DETAILS[g].ask} opts={DETAILS[g].opts} value={a.detail} set={v => put({ detail: v })} />
          <Ask id="helped" small title="Did you ask us for help before?" opts={HELPED} value={a.helped} set={v => put({ helped: v })} />
          <Ask id="want" small title="What would put it right?" opts={WANTS} value={a.want} set={v => put({ want: v })} /></>}
        <footer className="rf-f"><button type="button" className="n-btn go" disabled={two.length > 0} onClick={() => step(3)}>Next</button><button type="button" className="n-btn quiet" onClick={() => step(1)}>Back</button>{two.length > 0 && g && <span className="cap">{two.length === 1 ? 'One question is still open.' : `${two.length} questions are still open.`}</span>}</footer></>}
      {(at === 3 || (at === 2 && right)) && <>
        {!right && <div className="rq"><label className="rq-l" htmlFor="words">Tell us what went wrong</label><textarea id="words" className="n-in" rows={6} maxLength={WORDS_MAX} value={a.words ?? ''} onChange={e => put({ words: e.target.value })} aria-describedby="words-h" placeholder="What did you do, what did you expect, and what happened?" /><p id="words-h" className="cap num">{(a.words ?? '').trim().length < WORDS_MIN ? `A sentence or two. ${WORDS_MIN - (a.words ?? '').trim().length} more letters.` : 'Thank you. Never send card numbers, keys or passwords.'}</p></div>}
        <div className="rq"><b className="rq-l">{right ? 'You withdraw from this contract' : 'This is what we receive'}</b><dl className="rf-l">{[['Name', me?.name ?? ''], ...linesOf({ ...a, words: '' }, paid)].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>
        {err && <p className="n-say bad" role="alert">{err}</p>}
        <footer className="rf-f"><Do className="n-btn go" wait="Sending" disabled={left.length > 0} run={send}>{right ? 'Confirm withdrawal' : 'Send my request'}</Do><button type="button" className="n-btn quiet" onClick={() => step(right ? 1 : 2)}>Back</button></footer></>}
    </div></section>
    <aside className="n-col"><Panel title="What you get back" icon={I.credits} sub={`${done} of ${total} answered`}><Lane at={done / total} label={`${done} of ${total} questions answered`} /><div aria-live="polite" className="rf-r">{rule ? <><b>{RULES[rule].get}</b><p>{RULES[rule].why}</p></> : <p>Answer the questions and the rule for your case shows up here.</p>}</div></Panel>
      <Panel title="What happens then" icon={I.flow}><ol className="rf-s"><li>You get a number and a copy by email.</li><li>A person answers within 3 working days.</li><li>If we agree, the money goes back the way you paid. Banks need 5 to 10 working days.</li></ol><p className="cap" style={{ marginTop: 14 }}>Your legal rights always come first. <a href="#terms">All refund rules</a></p></Panel></aside></div>
    {list}</>)
}
