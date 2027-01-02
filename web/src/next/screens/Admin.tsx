import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { AdminView } from '../../../api/_lib/admin'
import { api } from '../../api'
import { KeyMark } from '../light'
import { when } from '../plan'
import { explain } from '../server'
import { go } from '../store'
import { Copy, Do, Field, Form, Head, I, Panel, Pick, Switch, Tabs, Tag, Toast, type Say } from '../ui'
import { Secret } from './Keys'
import { Lost } from './Lost'
import Updates from './AdminUpdates'

const TAB = [['overview', 'Overview'], ['people', 'People'], ['signins', 'Sign-ins'], ['teams', 'Teams'], ['updates', 'Updates'], ['keys', 'Keys'], ['refunds', 'Refunds'], ['waiting', 'Waiting list'], ['log', 'Admin log']] as const
type T = (typeof TAB)[number][0]
type Act = (action: string, body: Record<string, unknown>, done: string) => Promise<boolean>
type P = { v: AdminView; act: Act }
const HOW = { password: 'Password', signup: 'New account', invite: 'Invite', reset: 'New password' } as const
const has = (q: string, ...x: Array<string | null | undefined>) => !q || x.join(' ').toLowerCase().includes(q.trim().toLowerCase())
const Find = ({ id, q, set, what }: { id: string; q: string; set: (s: string) => void; what: string }) => <div className="ad-find"><label className="vh" htmlFor={id}>{what}</label><input id={id} className="n-in" type="search" placeholder={what} value={q} onChange={e => set(e.target.value)} /></div>
const None = ({ cols, children }: { cols: number; children: ReactNode }) => <tr><td colSpan={cols} className="n-empty">{children}</td></tr>

function Overview({ v, act }: P) {
  const n = v.numbers, [text, setText] = useState(v.notice ?? '')
  const big: Array<[string, number, string]> = [['People', n.people, `${n.newPeople} new this week`], ['Signed in today', n.signedInToday, `${n.signedInWeek} in 7 days`], ['Jobs working now', n.working, `${n.agentsNow} agents awake`], ['Jobs finished', n.finishedWeek, `in 7 days, ${n.stuck} stuck`]]
  const care: Array<[string, string, string] | false> = [n.failedToday > 4 && ['signins', `${n.failedToday} wrong passwords today`, 'Look'], n.refundsOpen > 0 && ['refunds', `${n.refundsOpen} refund ${n.refundsOpen === 1 ? 'request waits' : 'requests wait'} for you`, 'Answer'], !v.parts.model && ['keys', 'Hardy has no model key, so he cannot plan', 'Add a key'], n.stuck > 0 && ['teams', `${n.stuck} ${n.stuck === 1 ? 'job is' : 'jobs are'} stuck`, 'See teams']]
  const todo = care.filter((x): x is [string, string, string] => !!x), part: Array<[string, boolean, string, string]> = [["Hardy's model", v.parts.model, v.keys.first ?? '', 'Add a key under Keys'], ['Email', v.parts.email, 'Codes, invites and reports go out', 'Not set up. Nobody can get a code or an invite by email'], ['GitHub', v.parts.github, 'Aurora can merge after a yes', 'Not set up. People merge the branch themselves'], ['Payments', v.parts.stripe, 'Stripe is connected', 'Not set up']]
  return (<>
    <dl className="hd-n">{big.map(([t, x, s]) => <div key={t}><dt>{t}</dt><dd className="num">{x}</dd><span className="cap">{s}</span></div>)}</dl>
    {todo.length > 0 && <Panel title="Needs you" icon={I.pulse} flush><ul className="n-rows">{todo.map(([to, t, b]) => <li key={to}><span className="grow"><b>{t}</b></span><button className="n-btn sm" onClick={() => go('admin-' + to)}>{b}</button></li>)}</ul></Panel>}
    <div className="n-grid g-2">
      <Panel title="Parts" icon={I.shield} sub="What this server can do" side={<a className="n-btn sm" href="#health">Health</a>} flush><ul className="n-rows">{part.map(([t, ok, good, bad]) => <li key={t}><span className="grow"><b>{t}</b><span className="cap">{ok ? good : bad}</span></span><Tag s={ok ? 'done' : 'you'}>{ok ? 'Works' : 'Not set up'}</Tag></li>)}</ul></Panel>
      <Panel title="Pilot controls" icon={I.prefs} sub="They work at once, for everyone"><div className="ad-row"><span className="grow"><b>Only invited people can join</b><span className="cap">{v.door === 'invited' ? 'New accounts are closed. Invite links still work.' : 'Anybody can create an account.'}</span></span><Switch on={v.door === 'invited'} label="Only invited people can join" set={on => void act('door', { who: on ? 'invited' : 'open' }, on ? 'Only invited people can join now.' : 'Anybody can join now.')} /></div>
        <Form button={v.notice ? 'Change the message' : 'Show it'} disabled={!text.trim() || text.trim() === v.notice} extra={v.notice ? <Do className="n-btn quiet" run={async () => { if (await act('notice', { text: '' }, 'The message is gone.')) setText('') }}>Take it away</Do> : undefined} run={() => act('notice', { text: text.trim() }, 'Everyone sees it now.')}><Field id="an" label="A message to everyone" hint="One line at the top of every page, for example before an update."><input id="an" className="n-in" maxLength={200} value={text} onChange={e => setText(e.target.value)} placeholder="Aurora restarts at 18:00 for five minutes" /></Field></Form></Panel></div>
  </>)
}
function People({ v, act }: P) {
  const [q, setQ] = useState(''), rows = v.people.filter(p => has(q, p.name, p.email, ...p.teams.map(t => t.name)))
  return <Panel title="People" icon={I.team} sub={`${v.people.length} ${v.people.length === 1 ? 'account' : 'accounts'}`} side={<Copy text={v.people.map(p => p.email).filter(Boolean).join(', ')} label="Copy all emails" />} flush><Find id="ap" q={q} set={setQ} what="Find a person, email or team" />
    <table className="n-table"><thead><tr><th>Person</th><th>Teams</th><th>Last signed in</th><th>Joined</th><th>State</th><th><span className="vh">Actions</span></th></tr></thead><tbody>{rows.map(p => <tr key={p.id}><td><b>{p.name}</b><br /><span className="cap">{p.email ?? 'No email'}{p.email && !p.checked ? ', not checked' : ''}</span></td><td>{p.teams.map(t => `${t.name}${t.role === 'admin' && t.name !== 'On their own' ? ' (admin)' : ''}`).join(', ')}<br /><span className="cap">{p.agents} {p.agents === 1 ? 'agent' : 'agents'}</span></td><td className="num">{p.last ? <>{when(p.last.at)}<br /><span className="cap">{p.last.device ?? ''}</span></> : 'Not yet'}</td><td className="num">{when(p.joined)}</td>
      <td><Tag s={p.paused ? 'stuck' : p.locked ? 'you' : p.staff ? 'working' : 'done'}>{p.paused ? 'Paused' : p.locked ? 'Locked 10 min' : p.staff ? 'Aurora admin' : 'Active'}</Tag></td><td className="ad-act">{p.staff ? null : p.paused ? <Do className="n-btn sm" run={() => act('person', { id: p.id, paused: false }, `${p.name} can sign in again.`)}>Let in again</Do> : <Do className="n-btn sm quiet" ask="Press again to pause" run={() => act('person', { id: p.id, paused: true }, `${p.name} is signed out and paused. Their work stays.`)}>Pause</Do>}</td></tr>)}{!rows.length && <None cols={6}>Nobody matches.</None>}</tbody></table></Panel>
}
function SignIns({ v }: P) {
  const [q, setQ] = useState(''), [f, setF] = useState<'all' | 'ok' | 'bad'>('all'), rows = v.signIns.filter(s => (f === 'all' || (f === 'ok') === s.ok) && has(q, s.name, s.email, s.team, s.device))
  return <Panel title="Who signed in" icon={I.key} sub="The newest 300. Kept for 90 days, without IP addresses" side={<Pick label="Which ones" value={f} set={setF} items={[['all', 'All'], ['ok', 'Signed in'], ['bad', 'Wrong password']]} />} flush><Find id="as" q={q} set={setQ} what="Find a person, email or device" />
    <table className="n-table"><thead><tr><th>When</th><th>Who</th><th>Team</th><th>How</th><th>Device</th><th>Result</th></tr></thead><tbody>{rows.map(s => <tr key={s.id}><td className="num" style={{ whiteSpace: 'nowrap' }}>{when(s.at)}</td><td><b>{s.name}</b><br /><span className="cap">{s.email ?? 'No email'}</span></td><td>{s.team}</td><td>{HOW[s.how]}</td><td>{s.device ?? 'Not known'}</td><td><Tag s={s.ok ? 'done' : 'stuck'}>{s.ok ? 'Signed in' : 'Wrong password'}</Tag></td></tr>)}{!rows.length && <None cols={6}>{v.signIns.length ? 'Nothing matches.' : 'Nobody has signed in since this list was switched on.'}</None>}</tbody></table></Panel>
}
function Credits({ id, act }: { id: string; act: Act }) {
  const [n, setN] = useState('200'), [open, setOpen] = useState(false)
  return open ? <Form className="ad-give" button="Give" disabled={!/^\d+$/.test(n) || +n < 1 || +n > 20000} run={async () => { if (await act('credits', { team: id, add: +n }, `${n} credits added.`)) setOpen(false) }}><label className="vh" htmlFor={'cr' + id}>Credits to add</label><input id={'cr' + id} className="n-in num" inputMode="numeric" value={n} onChange={e => setN(e.target.value)} /></Form> : <button className="n-btn sm quiet" onClick={() => setOpen(true)}>Add credits</button>
}
function Teams({ v, act }: P) {
  const [q, setQ] = useState(''), rows = v.teams.filter(t => has(q, t.name, t.owner))
  return <Panel title="Teams and spaces" icon={I.space} sub={`${v.numbers.teams} ${v.numbers.teams === 1 ? 'team' : 'teams'}. What is inside their jobs is never shown here`} flush><Find id="at" q={q} set={setQ} what="Find a team or its admin" />
    <table className="n-table"><thead><tr><th>Team</th><th>People</th><th>Jobs</th><th>Project</th><th>Credits left</th><th>Made</th><th><span className="vh">Actions</span></th></tr></thead><tbody>{rows.map(t => <tr key={t.id}><td><b>{t.name ?? `${t.owner ?? 'Somebody'}, on their own`}</b><br /><span className="cap">{t.name ? `Admin: ${t.owner ?? 'nobody'}` : 'No team yet'}</span></td><td className="num">{t.people}</td><td className="num">{t.jobs}<br /><span className="cap">{t.done} finished</span></td><td>{t.repo ? 'Linked' : 'Not linked'}</td><td className="num">{t.credits}</td><td className="num">{when(t.made)}</td><td className="ad-act"><Credits id={t.id} act={act} /></td></tr>)}{!rows.length && <None cols={7}>No team matches.</None>}</tbody></table></Panel>
}
const KEY = { sarvam: ['Sarvam', 'Goes first. Get it in your Sarvam dashboard, under API keys.'], gemini: ['Gemini', 'The spare, for when Sarvam does not answer. Get it in Google AI Studio.'] } as const
function KeyCard({ v, act, maker }: P & { maker: 'sarvam' | 'gemini' }) {
  const k = v.keys[maker], [name, hint] = KEY[maker], env = maker === 'sarvam' ? v.keys.fromServer.sarvam : v.keys.fromServer.gemini > 0, [open, setOpen] = useState<null | 'save' | 'remove'>(null), [key, setKey] = useState(''), [model, setModel] = useState(k?.model ?? 'sarvam-105b'), [pin, setPin] = useState('')
  const shut = () => { setOpen(null); setKey(''); setPin('') }
  return <Panel title={name} icon={I.chip} sub={hint} side={<Tag s={k || env ? 'done' : 'plain'}>{k ? 'Saved here' : env ? 'From the server' : 'No key'}</Tag>}>
    {k && <div className="keyrow"><KeyMark id={maker + k.at} /><span className="grow"><b>{k.model ?? name}</b><span className="cap">Ends in <code>{k.last4}</code>. Saved by {k.by}, {when(k.at)}.</span></span></div>}
    {!k && <p className="cap">{env ? 'Aurora uses the key from the server settings. A key you save here wins over it.' : 'There is no key yet.'}</p>}
    {!open ? <div style={{ display: 'flex', gap: 10, marginTop: 16 }}><button className="n-btn go sm" onClick={() => setOpen('save')}>{k ? 'Change the key' : 'Add a key'}</button>{k && <button className="n-btn sm quiet" onClick={() => setOpen('remove')}>Remove</button>}</div>
      : <Form button={open === 'save' ? 'Check and save' : 'Remove the key'} wait={open === 'save' ? 'Trying the key' : undefined} disabled={!pin || (open === 'save' && key.trim().length < 16)} extra={<button type="button" className="n-btn quiet" onClick={shut}>Cancel</button>}
          run={async () => { if (await act('key', open === 'save' ? { maker, key: key.trim(), model: model.trim(), pin } : { maker, remove: true, pin }, open === 'save' ? 'The key works and is locked away.' : 'The key is removed.')) shut() }}>
          {open === 'save' && <Field id={'k' + maker} label={`${name} key`} hint="Aurora tries it once. If it works, it is encrypted and nobody can read it again, you included."><Secret id={'k' + maker} value={key} set={setKey} placeholder="Paste it here, never in a chat" /></Field>}
          {open === 'save' && maker === 'sarvam' && <Field id="ksm" label="Model"><input id="ksm" className="n-in n-mono" value={model} onChange={e => setModel(e.target.value)} /></Field>}
          <Field id={'p' + maker} label="Your Aurora password" hint="So an open laptop is not enough to change a key."><input id={'p' + maker} className="n-in" type="password" autoComplete="current-password" value={pin} onChange={e => setPin(e.target.value)} /></Field></Form>}</Panel>
}
function Keys({ v, act }: P) {
  return <><p className="n-say">{v.keys.first ? <>Hardy asks <b>{v.keys.first}</b> first. Plans and chat only: everyone's own Claude Code or Codex writes the code.</> : 'Hardy has no model yet, so he can only repeat what people write.'}</p><div className="n-grid g-2"><KeyCard v={v} act={act} maker="sarvam" /><KeyCard v={v} act={act} maker="gemini" /></div></>
}
const STEP = [['looking', 'Looking at it'], ['agreed', 'Agreed'], ['paid', 'Paid back'], ['declined', 'Not agreed']] as const, IS = { sent: 'New', looking: 'Looking at it', agreed: 'Agreed', paid: 'Paid back', declined: 'Not agreed' } as const
function RefundRow({ r, act }: { r: AdminView['refunds'][number]; act: Act }) {
  const over = r.state === 'paid' || r.state === 'declined', [open, setOpen] = useState(false), [s, setS] = useState<(typeof STEP)[number][0]>(r.state === 'sent' ? 'looking' : r.state === 'looking' ? 'agreed' : 'paid'), [words, setWords] = useState(r.answer ?? '')
  return <li className="ad-ref"><div className="ad-row"><span className="grow"><b>{r.id}, {r.name}</b><span className="cap">{r.email ?? 'No email'}, asked {when(r.at)}</span></span><Tag s={r.state === 'paid' ? 'done' : r.state === 'declined' ? 'stuck' : r.state === 'sent' ? 'you' : 'working'}>{IS[r.state]}</Tag><button className="n-btn sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Open'}</button></div>
    {open && <><dl className="sum">{r.lines.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>{over ? r.answer && <p className="n-say">{r.answer}</p> : <Form button="Save and tell them" disabled={s === 'declined' && !words.trim()} run={async () => { if (await act('refund', { id: r.id, state: s, answer: words.trim() }, 'Saved. They get an email when email is on.')) setOpen(false) }}><Pick label="Where it stands" value={s} set={setS} items={STEP.map(([a, b]) => [a, b])} /><Field id={'w' + r.id} label="A line for the customer" hint="Aurora never pays money back by itself. Do that in Stripe first, then pick Paid back."><textarea id={'w' + r.id} className="n-in" rows={3} maxLength={600} value={words} onChange={e => setWords(e.target.value)} /></Field></Form>}</>}</li>
}
const Refunds = ({ v, act }: P) => <Panel title="Refund requests" icon={I.credits} sub={`${v.numbers.refundsOpen} waiting`} flush>{v.refunds.length ? <ul className="n-rows">{v.refunds.map(r => <RefundRow key={r.id + r.state} r={r} act={act} />)}</ul> : <div className="n-empty"><b>No requests.</b>When somebody asks for their money back, it lands here.</div>}</Panel>
function Waiting({ v }: P) {
  return <Panel title="Waiting list" icon={I.sun} sub={`${v.waitlist.length} from the front page`} side={v.waitlist.length > 0 && <Copy text={v.waitlist.map(w => w.email).join(', ')} label="Copy all emails" />} flush><table className="n-table"><thead><tr><th>Email</th><th>Team size</th><th>What they wrote</th><th>When</th></tr></thead><tbody>{v.waitlist.map(w => <tr key={w.email}><td><b>{w.email}</b></td><td>{w.size}</td><td>{w.answer ?? ''}</td><td className="num">{w.at ? when(w.at) : ''}</td></tr>)}{!v.waitlist.length && <None cols={4}>Nobody is on the list yet.</None>}</tbody></table></Panel>
}
const Log = ({ v }: P) => <Panel title="What Aurora's admins did" icon={I.ledger} sub="The newest 200. Nobody can edit it from Aurora" flush><table className="n-table"><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead><tbody>{v.log.map(l => <tr key={l.id}><td className="num" style={{ whiteSpace: 'nowrap' }}>{when(l.at)}</td><td>{l.who}</td><td>{l.what}</td></tr>)}{!v.log.length && <None cols={3}>Nothing yet.</None>}</tbody></table></Panel>
const PAGE: Record<T, (p: P) => ReactNode> = { overview: p => <Overview {...p} />, people: p => <People {...p} />, signins: p => <SignIns {...p} />, teams: p => <Teams {...p} />, updates: p => <Updates {...p} />, keys: p => <Keys {...p} />, refunds: p => <Refunds {...p} />, waiting: p => <Waiting {...p} />, log: p => <Log {...p} /> }

/** For the people who run Aurora. The server decides who that is; everybody else gets "page not found". */
export default function Admin({ tab }: { tab: string }) {
  const at: T = TAB.find(t => t[0] === tab)?.[0] ?? 'overview', [v, setV] = useState<AdminView | null>(null), [no, setNo] = useState<string | null>(null), [say, setSay] = useState<Say>(null)
  const load = useCallback(async () => { const r = await api<{ admin: AdminView }>('/team?action=admin-all', undefined, 30_000); if (r.ok) { setV(r.data.admin); setNo(null) } else setNo(r.code === 'not_found' ? 'lost' : explain(r)) }, [])
  useEffect(() => { void load(); const t = setInterval(() => { if (!document.hidden) void load() }, 30_000); return () => clearInterval(t) }, [load])
  useEffect(() => { if (v) void load() }, [at]) // eslint-disable-line react-hooks/exhaustive-deps
  // On a phone the tabs are wider than the screen: the open one is brought into view.
  useEffect(() => { const t = document.querySelector<HTMLElement>('.n-main [role=tablist] .on'); if (t?.parentElement) t.parentElement.scrollLeft = t.offsetLeft - t.parentElement.offsetLeft - 16 }, [at, !!v]) // eslint-disable-line react-hooks/exhaustive-deps
  const act: Act = async (action, body, done) => { const r = await api<{ admin: AdminView }>('/team?action=admin-' + action, { method: 'POST', body }, 45_000); if (!r.ok) { setSay({ kind: 'bad', text: explain(r) }); return false } setV(r.data.admin); setSay({ kind: 'ok', text: done }); return true }
  if (no === 'lost') return <Lost />
  const count: Partial<Record<T, number>> = v ? { people: v.people.length, refunds: v.numbers.refundsOpen, waiting: v.waitlist.length } : {}
  return (<>
    <Head title="Aurora admin" sub="Only you and the people you name on the server see this page."><Do className="n-btn sm" run={load} wait="Looking">Look again</Do></Head>
    <Tabs<T> label="Admin" value={at} onPick={t => go(t === 'overview' ? 'admin' : 'admin-' + t)} items={TAB.map(([id, label]) => ({ id, label, count: count[id] || undefined }))} />
    {no && <p className="n-say bad" role="alert">{no}</p>}{v ? <div key={at} className="n-col" style={{ gap: 18 }}>{PAGE[at]({ v, act })}</div> : !no && <p role="status" className="cap">Looking</p>}
    <Toast say={say} close={() => setSay(null)} />
  </>)
}
