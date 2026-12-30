import { useRef, useState, type ReactNode } from 'react'
import { creditLine, setCreditLine, usedPart } from '../alert'
import { CapBars, CodeInput, Dial, Light, grain } from '../light'
import { Dropdown } from '../../components/Dropdown'
import { when } from '../plan'
import { go, usePerson, useStore } from '../store'
import { wantNotice, wantsNotice } from '../notice'
import { Copy, Do, Donut, Face, Field, Form, Head, I, Panel, Pick, Switch, Tabs, Tag, ThemeSwitch } from '../ui'
import { Seal, WorkDots } from '../motion'
import type { Agent, Channel, Data } from '../types'

const usd = (cents: number) => '$' + (cents / 100).toFixed(2)

/** The lines to paste in a terminal. The key is shown once, here, and never again, so they stay until the helper has called in. */
export function Connect({ again: first, done }: { again?: Agent; done?: () => void }) {
  // What it began with stays: making a key adds the agent to the list, and that must not change this page under the person's hands.
  const [again] = useState(first), { data, act } = useStore(), [tool, setTool] = useState<'claude' | 'codex'>(again?.tool === 'Codex' ? 'codex' : 'claude'), [key, setKey] = useState<string | null>(null), [test, setTest] = useState('npm test'), before = useRef(new Map(data.agents.map(a => [a.id, a.seenAt])))
  const win = /win/i.test(navigator.platform), name = tool === 'claude' ? 'Claude Code' : 'Codex', n = again ? 0 : 1
  const up = !!key && data.agents.some(a => a.owner === data.me && a.seenAt && (again ? a.id === again.id && a.seenAt !== before.current.get(a.id) : !before.current.has(a.id)))
  const lines = `${win ? 'curl.exe' : 'curl'} -fsSo aurora-agent.mjs ${location.origin}/aurora-agent.mjs\nnode aurora-agent.mjs run --url ${location.origin} --key ${key ?? 'YOUR_KEY'} --tool ${tool} --test-cmd "${test.replace(/"/g, '\\"')}"`
  return (
    <Panel title={again ? `Connect ${again.tool}` : 'Connect this computer'} side={done && <button className="n-btn sm quiet" onClick={done}>Close</button>}><ol className="n-col cn" style={{ gap: 22 }}>
      <li><b>Before you start</b><ul className="cn-pre"><li>{I.check}<span>Your project is on GitHub, and your latest changes are committed and pushed.</span></li><li>{I.check}<span>You are signed in to {name} on this computer. Aurora never sees that login.</span></li><li>{I.check}<span>Node 18 or newer is installed. <code>node -v</code> shows it. <a href="https://nodejs.org" target="_blank" rel="noopener noreferrer">Get Node</a></span></li></ul></li>
      {!again && <li><b>1. Which one do you use?</b><div style={{ marginTop: 10 }}><Pick label="Tool" value={tool} set={t => { setTool(t); setKey(null) }} items={[['claude', 'Claude Code'], ['codex', 'Codex']]} /></div></li>}
      <li><b>{n + 1}. What runs your tests?</b><div style={{ marginTop: 10, maxWidth: 320 }}><label className="vh" htmlFor="tc">Test command</label><input id="tc" className="n-in n-mono" value={test} onChange={e => setTest(e.target.value)} /></div><p className="cap" style={{ marginTop: 6 }}>Not a Node project? Write yours, for example <code>pytest</code> or <code>go test ./...</code>. Hardy accepts a step only when this passes.</p></li>
      <li><b>{n + 2}. Open a terminal in your project folder and paste these two lines.</b>
        {key ? <><code className="n-cmd" style={{ margin: '10px 0' }}>{lines}</code><div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}><Copy text={lines} label="Copy both lines" /><span className="cap">The first line gets the helper, the second starts it.</span></div>
          <div className={'cn-wait' + (up ? ' up' : '')} role="status"><WorkDots state={up ? 'done' : 'in'} size={48} /><span><b>{up ? `${name} is connected` : 'Waiting for your computer'}</b><span className="cap">{up ? 'Keep that window open and the computer awake while jobs run.' : 'This changes by itself, usually within 20 seconds after you paste the lines.'}</span></span>{up && <button className="n-btn go sm" onClick={() => go('home')}>Go to Home</button>}</div>
          <details className="cn-more"><summary>It does not work</summary><p>Read the last line in the terminal. The helper says what is missing and how to fix it. If the first line fails, <a href="/aurora-agent.mjs" download="aurora-agent.mjs">download the helper</a> into your project folder and run only the second line.</p><p>Do not want the key in your terminal history? Leave out <code>--key</code> and the helper asks for it. The key is shown only now. It works for 90 days, only for taking steps, and can never approve or merge.</p></details></>
          : <div style={{ marginTop: 10 }}><Do className="n-btn go" run={async () => { before.current = new Map(data.agents.map(a => [a.id, a.seenAt])); setKey(await act.connect(tool, again?.id)) }}>Make my key</Do></div>}</li></ol></Panel>)
}

export function Agents() {
  const { data, act, project } = useStore(), person = usePerson(), [open, setOpen] = useState<null | 'new' | string>(data.agents.some(a => a.owner === data.me) ? null : 'new')
  const mine = data.agents.filter(a => a.owner === data.me), rest = data.agents.filter(a => a.owner !== data.me)
  const state = (a: Agent) => <Tag s={a.state === 'working' ? 'working' : a.state === 'ready' ? 'done' : 'plain'}>{{ working: 'Working', ready: 'Ready', offline: 'Offline', new: 'Not started yet' }[a.state]}</Tag>, seen = (a: Agent) => (a.seenAt ? `Last seen ${when(a.seenAt)}` : 'The helper has not called in yet')
  return (<>
    <Head title="Agents" sub={`Your own Claude Code or Codex for ${project.name}, with your own login. Aurora never sees it.`}><button className="n-btn go" aria-expanded={open === 'new'} onClick={() => setOpen(open === 'new' ? null : 'new')}>{I.plus} Connect an agent</button></Head>
    {/* a key belongs to the open project */}{open === 'new' && <Connect done={mine.length ? () => setOpen(null) : undefined} />}
    {mine.length > 0 && <Panel title="Yours" flush><ul className="n-rows">{mine.map(a => <li key={a.id}><Face who={a.owner} /><span className="grow"><b>{a.tool}</b><span className="cap">{seen(a)}</span></span>
      {data.team && <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><span className="cap">Teammates may use it</span><Switch on={a.shared} set={v => act.share(a.id, v)} label={`Share ${a.tool} with the team`} /></span>}<span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><span className="cap">Show code live</span><Switch on={a.live} set={v => act.show(a.id, v)} label={`Show the lines ${a.tool} writes while it writes them`} /></span>{state(a)}
      <button className="n-btn sm" onClick={() => setOpen(open === a.id ? null : a.id)}>New key</button><Do className="n-btn sm quiet" ask="Press again" run={() => act.disconnect(a.id)}>Disconnect</Do></li>)}</ul></Panel>}
    {mine.find(a => a.id === open) && <Connect key={open} again={mine.find(a => a.id === open)} done={() => setOpen(null)} />}
    {mine.some(a => a.tool === 'Claude Code' && a.seenAt) && <Panel title="One chat in both places"><p>Show what you type in Claude Code itself in the chat of your open job. Run this once in your project folder:</p><code className="n-cmd" style={{ margin: '12px 0' }}>node aurora-agent.mjs mirror on</code><div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}><Copy text="node aurora-agent.mjs mirror on" label="Copy the line" /><span className="cap">Off until you run it. Lines that look like passwords or keys are left out. "mirror off" stops it.</span></div></Panel>}
    <Panel title="Any other coding agent"><p>Cursor, Gemini CLI and other tools that speak MCP can join in too. They see whose files are taken, read and write the shared notes, and write drafts. They can never start, approve or merge.</p><p className="cap" style={{ margin: '10px 0' }}>Connect Claude Code or Codex once in the project folder, then add this as an MCP server there:</p><code className="n-cmd" style={{ margin: '0 0 12px' }}>node aurora-agent.mjs mcp</code><Copy text="node aurora-agent.mjs mcp" label="Copy the line" /></Panel>
    {rest.length > 0 && <Panel title="Your team's" flush><ul className="n-rows">{rest.map(a => <li key={a.id}><Face who={a.owner} /><span className="grow"><b>{person(a.owner).name}'s {a.tool}</b><span className="cap">{seen(a)}</span></span><span className="cap">{a.shared ? 'Shared with you' : 'Only for their own jobs'}</span>{state(a)}</li>)}</ul></Panel>}
    {data.team && <p className="cap" style={{ maxWidth: '74ch' }}>An agent works on a teammate's job only while its owner shares it. Claude and Codex plans are made for one person each, so check your plan's terms before you share.</p>}
  </>)
}

/** An emailed 6-digit code, used before anything sensitive. */
function Code({ what, run, pin, cancel }: { what: string; run: (code: string, pin: string) => Promise<unknown>; pin?: boolean; cancel: () => void }) {
  const [code, setCode] = useState(''), [p, setP] = useState('')
  return <Form className="o-form" button="Confirm" disabled={!/^\d{6}$/.test(code) || (pin && p.length < 6)} run={() => run(code, p)} extra={<button type="button" className="n-btn quiet" onClick={cancel}>Cancel</button>}><p>{what}</p><Field id="cc" label="6-digit code"><CodeInput id="cc" value={code} set={setCode} /></Field>{pin && <Field id="cp" label="Your password"><input id="cp" className="n-in" style={{ maxWidth: 260 }} type="password" autoComplete="current-password" value={p} onChange={e => setP(e.target.value)} /></Field>}</Form>
}

type Busy = { kind: 'role' | 'admin'; name: string; role?: string; id: string; to: string }
function People() {
  const { data, act } = useStore(), [busy, setBusy] = useState<Busy | null>(null), out = data.transfers.outgoing[0]
  const role = async (p: Data['people'][number]) => { const next = p.role === 'admin' ? 'member' : 'admin', r = await act.team('role-start', { memberId: p.member, role: next }); if (r) setBusy({ kind: 'role', name: p.name, role: next, id: r.challengeId, to: r.sentTo }) }
  const hand = async (p: Data['people'][number]) => { const r = await act.team('transfer-start', { to: p.member }); if (r) setBusy({ kind: 'admin', name: p.name, id: r.challengeId, to: r.sentTo }) }
  return (
    <Panel title="People" icon={I.team} sub="Everyone in this team" flush><ul className="n-rows">{data.people.map(p => <li key={p.id}><Face who={p.id} /><span className="grow"><b>{p.name}{p.id === data.me && ' (you)'}</b><span className="cap">{p.email ?? ''}{data.admin && p.email && !p.checked ? ', email not checked yet' : ''}</span></span><span style={{ width: 66 }}>{p.role === 'admin' ? 'Admin' : 'Member'}</span>
      {data.admin && p.id !== data.me && <span style={{ display: 'flex', gap: 6 }}><Do className="n-btn sm" run={() => role(p)}>{p.role === 'admin' ? 'Make member' : 'Make admin'}</Do>{p.role !== 'admin' && !out && <Do className="n-btn sm" run={() => hand(p)}>Hand over admin</Do>}<Do className="n-btn sm quiet" ask="Press again to remove" run={() => act.team('member-remove', { memberId: p.member }, `${p.name} was removed.`)}>Remove</Do></span>}</li>)}</ul>
      {out && <div className="n-pb"><p className="n-say">You offered the admin role to {out.to}. It waits for their yes until {when(out.expiresAt)}. <Do className="n-btn sm quiet" run={() => act.team('transfer-cancel', { id: out.id })}>Take it back</Do></p></div>}
      {busy && <div className="n-pb"><Code key={busy.id} pin={busy.kind === 'admin'} cancel={() => setBusy(null)} what={busy.kind === 'role' ? `To make ${busy.name} ${busy.role === 'admin' ? 'an admin' : 'a member'}, type the code we sent to ${busy.to}.` : `To hand the admin role to ${busy.name}, type the code we sent to ${busy.to} and your password.`}
        run={async (code, pin) => { if (await act.team(busy.kind === 'role' ? 'role-confirm' : 'transfer-confirm', { challengeId: busy.id, code, ...(busy.kind === 'admin' ? { pin } : {}) }, busy.kind === 'role' ? 'Done.' : `Offered. ${busy.name} has 48 hours to accept.`)) setBusy(null) }} /></div>}</Panel>)
}

export function Github() {
  const { data, act, project } = useStore(), [url, setUrl] = useState(''), [edit, setEdit] = useState(!data.repo)
  return (
    <Panel title={`GitHub repo of ${project.name}`} side={data.repo && <Tag s={data.github.connected ? 'done' : 'you'}>{data.github.connected ? 'Connected' : 'Linked, not connected'}</Tag>}>
      {edit && data.admin ? <Form run={async () => { if (await act.team('repo', { url: url.trim() }, 'Linked.')) setEdit(false) }} button="Link it" disabled={!/[\w.-]+\/[\w.-]+/.test(url)} extra={data.repo ? <button type="button" className="n-btn quiet" onClick={() => setEdit(false)}>Cancel</button> : undefined}><Field id="gh" label="Address or owner/name"><input id="gh" className="n-in n-mono" value={url} onChange={e => setUrl(e.target.value)} placeholder="your-name/your-project" /></Field></Form>
        : data.repo ? <><p><a href={`https://github.com/${data.repo}`} target="_blank" rel="noopener noreferrer">{data.repo}</a></p><p className="cap" style={{ margin: '8px 0 16px' }}>{data.github.connected ? 'Approve merges for real, only the version you saw, and never past your branch protection.' : data.github.app ? 'Connect it so Approve can merge for real and Hardy can see your file names.' : 'Aurora cannot merge for you yet. Approve writes your yes in the ledger, and you merge the branch yourself.'}</p>
          {data.admin && <div style={{ display: 'flex', gap: 10 }}>{!data.github.connected && data.github.app && <Do className="n-btn go sm" run={async () => { const r = await act.team('github-connect', {}); if (r?.url) location.href = r.url }}>Connect GitHub</Do>}<button className="n-btn sm" onClick={() => setEdit(true)}>Change</button></div>}</>
          : <p className="cap">The admin has not linked a project yet.</p>}</Panel>)
}

function Areas() {
  const { data, act } = useStore(), person = usePerson(), [path, setPath] = useState(''), [who, setWho] = useState(data.me)
  return (
    <Panel title="Who owns which files" icon={I.folder} sub="Their job goes first in a clash" flush>{data.areas.length === 0 && <p className="cap" style={{ padding: '12px 20px 0' }}>Nobody yet. When two jobs change the same files, their owner's job goes first.</p>}
      <table className="n-table"><tbody>{data.areas.map((a, i) => <tr key={a.path + i}><td><code>{a.path}</code></td><td>{person(a.owner).name}</td><td className="r">{data.admin && <Do className="n-btn sm quiet" run={() => act.settings({ areas: data.areas.filter((_, j) => j !== i) })}>Remove</Do>}</td></tr>)}</tbody></table>
      {data.admin && <form className="n-add n-pb" style={{ margin: 0 }} onSubmit={async e => { e.preventDefault(); if (path.trim() && await act.settings({ areas: [...data.areas, { path: path.trim(), owner: who }] })) setPath('') }}><label className="vh" htmlFor="ap">Folder or file</label><input id="ap" className="n-in n-mono" value={path} onChange={e => setPath(e.target.value)} placeholder="src/invoices" /><label className="vh" htmlFor="ao">Owner</label><span className="n-dd"><Dropdown id="ao" label="Owner" value={who} onChange={setWho} options={data.people.map(p => ({ value: p.id, label: p.name }))} /></span><button className="n-btn sm" style={{ minHeight: 36 }} disabled={!path.trim()}>Add</button></form>}</Panel>)
}

/** Teams are made here, not at sign up. Alone, this page is the form; with a team, it is the team. */
/** A first guess at a name from an address. The person changes it when they join. */
export const nameOf = (mail: string) => { const n = mail.split('@')[0].replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/^[\d\s]+/, '').trim().slice(0, 24).trim().replace(/(^| )\p{L}/gu, c => c.toUpperCase()); return n.length < 2 ? 'Teammate' : n }
export function TeamPage() {
  const { data, act } = useStore(), [mail, setMail] = useState(''), mails = [...new Set(mail.split(/[\s,;]+/).filter(m => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)))], [name, setName] = useState('')
  if (!data.team) return (<>
    <Head title="Team" sub="You work alone now. Make a team when you want one." />
    <div className="n-grid g-32"><div className="n-col">
      <Panel title="Create a team" icon={I.team} sub="You become its admin"><div style={{ maxWidth: 420 }}><Form button="Create team" disabled={name.trim().length < 2} run={() => act.team('team-make', { name: name.trim() }, 'Your team is ready. Invite the first person.')}><Field id="tn" label="Team name" hint="You become its admin. You can invite people next."><input id="tn" className="n-in" maxLength={40} value={name} onChange={e => setName(e.target.value)} /></Field></Form></div></Panel><Github /></div>
      <Panel title="What a team changes" icon={I.help} sub="Three things"><ul className="rv-list">{[['Everyone brings their own agent', 'Nobody shares a login.'], ['Hardy orders everyone\'s jobs', 'If two jobs touch the same files, it decides which goes first.'], ['You keep your own yes', 'Only the person who handed a job over can approve it.']].map(([t, d]) => <li key={t}><span className="n-mark pass">{I.check}</span><span>{t}<small>{d}</small></span></li>)}</ul></Panel>
    </div></>)
  return (<>
    <Head title={data.team} sub={data.people.length === 1 ? 'Only you so far. Invite the first person.' : `${data.people.length} people.`} />
    <div className="n-grid g-32"><div className="n-col"><People />
      {data.invites.length > 0 && <Panel title="Open invites" flush><ul className="n-rows">{data.invites.map(i => <li key={i.id}><span className="grow"><b>{i.name}</b><span className="cap">{i.email}, {i.emailed ? 'emailed' : 'not emailed: send them the link'}, ends {when(i.expiresAt)}</span></span>{i.link && <Copy text={i.link} label="Copy link" />}<Do className="n-btn sm quiet" run={() => act.team('invite-revoke', { id: i.id }, 'Invite cancelled.')}>Cancel</Do></li>)}</ul></Panel>}
      <Areas /></div>
      <div className="n-col">{data.admin && <Panel title="Invite people" icon={I.plus} sub="By email"><Form button={mails.length > 1 ? `Send ${mails.length} invites` : 'Send invite'} wait="Sending" disabled={!mails.length || mails.length > 20} run={async () => { const left: string[] = []; for (const m of mails) if (!(await act.team('invite-create', { name: nameOf(m), email: m, role: 'member' }))) left.push(m); setMail(left.join('\n')) }}><Field id="im" label="Email addresses" hint={(data.on.mail ? 'They each get a link that works for 7 days.' : 'Aurora cannot send email yet, so copy each link and send it yourself.') + ' They choose their own name when they join.'}><textarea id="im" className="n-in" rows={3} value={mail} onChange={e => setMail(e.target.value)} placeholder={'anna@company.com\nben@company.com'} /></Field></Form></Panel>}<Github /></div></div>
  </>)
}

export function Credits() {
  const { data, act } = useStore(), c = data.credits, used = data.jobs.filter(j => j.startedAt), u = usedPart(c), [line, setLine] = useState(creditLine())
  return (<>
    <Head title="Credits" sub="These pay for Hardy. Your agents use your own plan."><button className="n-btn" onClick={() => go('plans')}>See plans</button><button className="n-btn go" onClick={() => go('pay-credits')}>Buy credits</button></Head>
    <div className="n-grid g-2">
      <Panel title="Hardy's credits" icon={I.credits} sub="Drag the marker to set when Aurora warns you"><Dial part={u.part} alert={line} setAlert={n => { setLine(n); setCreditLine(n) }} label={`${u.used} of ${u.all} credits used`}><b className="num">{c.left}</b><span className="cap">credits left</span></Dial><p className={'dial-say ' + (u.part * 100 >= line ? 'warn' : 'cap')}>{u.part * 100 >= line ? `You are past your line at ${line}%. ` : `Overview warns you at ${line}% used. `}Hardy refuses a job he cannot pay for, and never buys more by himself.</p></Panel>
      <Panel title="Used this month" icon={I.chart} sub="Hardy and the agents">{c.used.length ? <Donut rows={c.used} label="Used this month" /> : <p>Nothing yet. Your first job shows up here.</p>}<p className="cap" style={{ marginTop: 16 }}>Only Hardy's part comes from your credits. The agents' part is what they reported, so you can compare.</p></Panel>
    </div>
    {used.length > 0 && <Panel title="By job" icon={I.queue} sub="What each one used" flush><table className="n-table"><thead><tr><th>Job</th><th className="r">Hardy</th><th className="r">Agents, reported</th><th className="r">Agents' limit</th></tr></thead><tbody>{used.map(j => <tr key={j.id}><td><a href={'#job-' + j.id}>{j.title}</a></td><td className="r num">{j.spend.find(s => s.who === 'hardy')!.credits}</td><td className="r num">{j.agentSpent}</td><td className="r num">{j.cap}</td></tr>)}</tbody></table></Panel>}
    <Panel title="Seats and receipts" icon={I.report} sub="Kept by Stripe"><div style={{ display: 'flex', alignItems: 'center', gap: 16 }}><span style={{ flex: 1 }}>{c.seats ? `${c.seats} ${c.seats === 1 ? 'seat' : 'seats'}, ${c.seatStatus ?? 'active'}.` : 'You are on the pilot. Everything is free until it ends.'}</span><Do run={() => act.billing()} disabled={!data.on.stripe}>Open Stripe</Do></div>{!data.on.stripe && <p className="cap" style={{ marginTop: 10 }}>You cannot pay yet. Everything is free during the pilot.</p>}</Panel>
  </>)
}

export function Plans() {
  const { data } = useStore(), p = data.price, li = (t: string) => <li key={t}>{I.check}<span>{t}</span></li>, paid = data.credits.seats > 0
  return (<>
    <Head title="Plans" sub="Test prices. No real money moves while Aurora is in pilot." />
    <div className="price">
      <section className="n-panel"><h2>Pilot</h2><div className="amt">Free</div><ul>{['Every screen and every rule', 'Pilot credits for Hardy', 'Your own agents, your own plan'].map(li)}</ul><button className="n-btn" disabled>{paid ? 'You have moved on' : 'Your plan now'}</button></section>
      <section className="n-panel pick"><h2>Aurora</h2><div className="amt num">{usd(p.seatCents)}<small>a person, each month</small></div><ul>{['As many handovers as you like', 'Claude Code and Codex', 'Checks, reports and the full ledger', 'Works for one person or a whole team'].map(li)}</ul><button className="n-btn go" onClick={() => go('pay-seats')}>{paid ? 'Change seats' : 'Choose Aurora'}</button></section>
      <section className="n-panel"><h2>Credit pack</h2><div className="amt num">{usd(p.packCents)}<small>once</small></div><ul>{[`${p.packCredits} credits for Hardy`, 'Shared by the whole team', 'Set a limit for each job'].map(li)}</ul><button className="n-btn" onClick={() => go('pay-credits')}>Buy a pack</button></section>
    </div></>)
}

/** The order, then Stripe's own page. Aurora never asks for a card number itself. */
export function Pay({ what }: { what: 'seats' | 'credits' }) {
  const { data, act } = useStore(), [n, setN] = useState(Math.max(1, data.credits.seats || data.people.length)), seats = what === 'seats', unit = seats ? data.price.seatCents : data.price.packCents, count = seats ? n : 1
  return (<>
    <Head title={seats ? 'Pay for Aurora' : 'Buy credits'} sub="Check the order. You pay on Stripe's page, so Aurora never sees your card." />
    <div className="n-grid g-32">
      <Panel title="Order"><div className="n-col" style={{ gap: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}><span style={{ flex: 1 }}><b style={{ fontWeight: 600 }}>{seats ? 'Aurora, monthly' : `Credit pack, ${data.price.packCredits} credits`}</b><br /><span className="cap">{usd(unit)} {seats ? 'a person, each month' : 'paid once'}</span></span>
          {seats && <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><button className="n-icon" aria-label="One fewer" disabled={n <= 1} onClick={() => setN(n - 1)}>-</button><b className="num" style={{ width: 34, textAlign: 'center' }} aria-live="polite">{n}</b><button className="n-icon" aria-label="One more" disabled={n >= 50} onClick={() => setN(n + 1)}>+</button></span>}</div>
        <p className="cap">{seats ? 'Cancel any time on Stripe. Your ledger and your code stay yours.' : 'Credits do not run out at the end of the month.'}</p></div></Panel>
      <Panel title="Total"><div className="sum num"><div><span className="cap">{count} x {usd(unit)}</span><span>{usd(count * unit)}</span></div><div className="tot"><span>{seats ? 'Each month' : 'Today'}</span><span>{usd(count * unit)}</span></div></div>
        <Do className="n-btn go big full" disabled={!data.on.stripe} wait="Opening Stripe" run={() => act.pay(what, n)}>Continue to Stripe</Do><p className="cap" style={{ marginTop: 12 }}>{data.on.stripe ? 'Test mode. Use a Stripe test card; no real money moves.' : 'You cannot pay yet. Everything is free during the pilot.'}</p></Panel>
    </div></>)
}
export const Paid = () => { const { data } = useStore(); return (
  <div className="n-panel" style={{ maxWidth: 560, margin: '6vh auto 0', padding: 36 }}><Seal size={76} label="Paid" /><h1 style={{ font: "700 25px/1.25 'Space Grotesk',Inter,sans-serif", margin: '20px 0 8px' }}>Payment complete</h1><p className="cap">Stripe tells Aurora within a minute. You have {data.credits.left} credits{data.credits.seats ? ` and ${data.credits.seats} seats` : ''} right now.</p><div style={{ display: 'flex', gap: 10, marginTop: 26 }}><button className="n-btn go" onClick={() => go('handover')}>Hand something over</button><button className="n-btn" onClick={() => go('credits')}>See credits</button></div></div>) }

/** Take your data with you, or leave for good. */
function Mine() {
  const { act } = useStore(), [open, setOpen] = useState(false), [pin, setPin] = useState('')
  return <Panel title="Your data" icon={I.ledger} sub="It is yours"><p className="cap">One file with everything you wrote or handed over in this space: jobs, messages, reports, notes and your ledger lines.</p><Do className="n-btn" run={() => act.myData()}>Download my data</Do>
    <div style={{ borderTop: '1px solid var(--line)', marginTop: 22, paddingTop: 18 }}>{!open ? <button className="n-btn quiet" onClick={() => setOpen(true)}>Delete my account</button> : <Form button="Delete everything" wait="Deleting" disabled={pin.length < 6} extra={<button type="button" className="n-btn quiet" onClick={() => { setOpen(false); setPin('') }}>Keep it</button>} run={async () => { if (await act.team('account-delete', { pin })) act.signOut() }}><p className="n-say bad">This cannot be undone. Your account goes from every space where you use this address. Spaces that are only yours are emptied. Ledger lines about finished work stay, with your name in them, because the chain would break without them. Nothing changes on GitHub.</p><Field id="dp" label="Your password, to be sure"><input id="dp" className="n-in" style={{ maxWidth: 260 }} type="password" autoComplete="current-password" value={pin} onChange={e => setPin(e.target.value)} /></Field></Form>}</div></Panel>
}
function Place({ c }: { c: Channel }) {
  const { act } = useStore(), [open, setOpen] = useState(false), [link, setLink] = useState(''), [token, setToken] = useState(''), [room, setRoom] = useState(''), mail = c.id === 'gmail'
  const how: Record<string, ReactNode> = {
    discord: <Form button="Connect Discord" disabled={!link.trim()} run={async () => { if (await act.settings({ channel: { id: 'discord', link: link.trim() } }, 'Discord is connected. Send a test to be sure.')) { setOpen(false); setLink('') } }}><p className="cap">In Discord: channel settings, Integrations, Webhooks, New Webhook, Copy Webhook URL.</p><Field id="dl" label="Webhook link"><input id="dl" className="n-in" type="password" autoComplete="off" value={link} onChange={e => setLink(e.target.value)} placeholder="https://discord.com/api/webhooks/..." /></Field></Form>,
    slack: <Form button="Connect Slack" disabled={!token.trim() || !room.trim()} run={async () => { if (await act.settings({ channel: { id: 'slack', token: token.trim(), room: room.trim() } }, 'Slack is connected. Send a test to be sure.')) { setOpen(false); setToken('') } }}><p className="cap">Make an app at api.slack.com/apps, give its bot the scopes files:write and chat:write, install it, and invite it to the channel.</p><Field id="st" label="Bot token"><input id="st" className="n-in" type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} placeholder="xoxb-..." /></Field><Field id="sr" label="Channel ID"><input id="sr" className="n-in n-mono" value={room} onChange={e => setRoom(e.target.value)} placeholder="C0123ABCDEF" /></Field></Form>,
  }
  return (<>
    <tr><td><b style={{ fontWeight: 600 }}>{c.name}</b><br /><span className="cap">{mail && !c.connected ? 'Not available yet' : c.to}</span></td><td><Switch on={c.pdf} set={v => act.settings({ channel: { id: c.id, pdf: v } })} label={`Attach the PDF in ${c.name}`} /></td><td><Switch on={c.on && c.connected} set={v => (c.connected ? act.settings({ channel: { id: c.id, on: v } }) : setOpen(true))} label={`Send reports to ${c.name}`} /></td>
      <td className="r"><span style={{ display: 'inline-flex', gap: 6 }}>{c.connected && <Do className="n-btn sm" wait="Sending" run={() => act.testPlace(c.id)}>Send a test</Do>}{!mail && <button className="n-btn sm" onClick={() => setOpen(!open)}>{c.connected ? 'Change' : 'Connect'}</button>}{!mail && c.connected && <Do className="n-btn sm quiet" ask="Press again" run={() => act.settings({ channel: { id: c.id, disconnect: true } })}>Disconnect</Do>}</span></td></tr>
    {open && !mail && <tr><td colSpan={4}><div style={{ maxWidth: 520, padding: '6px 0 10px' }}>{how[c.id]}</div></td></tr>}
  </>)
}
/** The reports on their way to each place. A place whose last report failed backs up in amber. */
function Hub() {
  const { all } = useStore(), rows = all.channels.map(c => { const got = all.reports.map(r => (r.sent as Record<string, string>)[c.id]).filter(Boolean); return { c, n: got.filter(x => x === 'sent').length, bad: got.length > 0 && got[0] !== 'sent' ? got[0] : null, on: c.on && c.connected } })
  return <Panel title="Reports going out" icon={I.report} sub={`${all.reports.length} written so far`} flush><ul className="hub">{rows.map(({ c, n, bad, on }) => <li key={c.id}><b>{c.name}</b><Light h={21} label={`${c.name}: ${n} sent`} move={on} draw={({ u, c: x, r, t }) => { if (!on) return 0.12; if (bad) return u < 0.72 ? [0.35 + 0.6 * u * grain(x, r), 'a'] : 0.12; const k = (x / 9 - t * 0.9) % 1, p = k < 0 ? k + 1 : k; return p < 0.34 ? 0.45 + 0.55 * (1 - p * 2) : 0.16 }} /><span className={'cap num' + (bad ? ' warn' : '')}>{bad ? `Last one failed: ${bad}` : on ? `${n} sent` : c.connected ? 'Switched off' : 'Not connected'}</span></li>)}</ul></Panel>
}
function Limits() {
  const { data, all, act } = useStore(), past = all.jobs.filter(j => j.agentSpent > 0 && j.state !== 'draft').slice(-24).map(j => ({ id: j.id, title: j.title, spent: j.agentSpent })), [l, setL] = useState({ cap: String(data.limits.cap), tries: String(data.limits.tries), lines: String(data.limits.lines) }), f = (k: keyof typeof l, label: string, hint?: string) => <Field id={'l' + k} label={label} hint={hint}><input id={'l' + k} className="n-in num" inputMode="numeric" value={l[k]} disabled={!data.admin} onChange={e => setL({ ...l, [k]: e.target.value.replace(/\D/g, '') })} /></Field>
  const capN = Number(l.cap) || 0, over = past.filter(p => p.spent > capN), top = Math.max(500, Math.ceil(Math.max(all.limits.cap, ...past.map(p => p.spent)) * 1.4 / 50) * 50)
  return <><Panel title="Try a credit limit" icon={I.gear} sub="On the jobs you already ran"><div className="cb"><CapBars jobs={past} cap={capN} /><div className="cb-in"><label htmlFor="cbr">Stop a job at</label><b className="num">{capN}<small> credits</small></b><input id="cbr" type="range" min={10} max={top} step={10} value={Math.min(top, Math.max(10, capN))} disabled={!data.admin} onChange={e => setL({ ...l, cap: e.target.value })} /><p className={over.length ? 'warn' : 'cap'}>{!past.length ? 'No job has used credits yet, so there is nothing to compare with.' : over.length ? `It would have stopped ${over.length} of ${past.length}: ${over.slice(0, 3).map(o => o.title).join(', ')}${over.length > 3 ? ' and more' : ''}.` : `All ${past.length} would have finished.`}</p></div></div></Panel><Panel title="Limits for every job" icon={I.shield} sub="You can change them on each job"><Form button="Save" disabled={!data.admin} run={() => act.settings({ limits: { cap: Number(l.cap), tries: Number(l.tries), lines: Number(l.lines) } }, 'Saved.')}><div className="n-grid g-3">{f('cap', 'Credits a job', 'Where a new job starts. You can change it on each job.')}{f('tries', 'Tries for one step', 'Then Hardy stops and asks you.')}{f('lines', 'Lines changed in one step')}</div></Form>{!data.admin && <p className="cap" style={{ marginTop: 12 }}>Only the admin can change these.</p>}</Panel></>
}
function Email() {
  const { data, act } = useStore(), [mail, setMail] = useState(data.email.address ?? ''), [ch, setCh] = useState<{ id: string; to: string } | null>(null)
  if (ch) return <Code what={`Type the code we sent to ${ch.to}.`} cancel={() => setCh(null)} run={async code => { if (await act.team('email-verify', { challengeId: ch.id, code }, 'Your email is checked.')) setCh(null) }} />
  return <Form button={data.email.checked && mail === data.email.address ? 'Checked' : 'Send me a code'} disabled={!data.on.mail || !mail.includes('@') || (data.email.checked && mail === data.email.address)} run={async () => { const r = await act.team('email-send', { email: mail.trim() }); if (r?.challengeId) setCh({ id: r.challengeId, to: r.sentTo }) }}><Field id="em" label="Email" hint={!data.on.mail ? 'Aurora cannot send email yet, so no code can be sent.' : data.email.checked ? 'Checked. Reports and codes go here.' : 'Not checked yet, so reports cannot reach you.'}><input id="em" type="email" className="n-in" value={mail} onChange={e => setMail(e.target.value)} /></Field></Form>
}

/** A message from the browser when a job needs the person. It is remembered on this computer only. */
function Notice() {
  const [on, set] = useState(wantsNotice()), can = typeof Notification === 'function', no = can && Notification.permission === 'denied'
  const turn = async (v: boolean) => { if (v && (await Notification.requestPermission()) !== 'granted') { set(false); return } wantNotice(v); set(v) }
  return <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}><Switch on={on && !no} label="Browser message when a job is done" set={v => { if (can) void turn(v) }} /><span><b style={{ fontWeight: 600 }}>Browser message when a job is done or stuck</b><br /><span className="cap">{!can ? 'This browser cannot do it.' : no ? 'Your browser blocks messages from Aurora. Allow them in its site settings first.' : 'Works while Aurora is open in a tab, also in the background.'}</span></span></div>
}

const PREF = { connections: ['Where reports go', 'Hardy writes one after each step.'], rules: ['Rules', 'Hardy tells these to every agent.'], limits: ['Limits', 'What a new job may use before Hardy stops and asks.'], account: ['Account', 'You, your colours and your data.'] } as const
export function Preferences({ tab }: { tab: keyof typeof PREF }) {
  const { data, act } = useStore(), person = usePerson(), [rule, setRule] = useState('')
  return (<>
    <Head title={PREF[tab][0]} sub={PREF[tab][1]} />
    {tab === 'connections' && <><Hub />{!data.admin && <p className="n-say">Only the admin can change where reports go.</p>}<fieldset disabled={!data.admin} style={{ border: 0, padding: 0, margin: 0, display: 'contents' }}><Panel title="Places" icon={I.link} sub="Send a test to be sure" flush><table className="n-table rt"><thead><tr><th>Place</th><th>Attach the PDF</th><th>On</th><th /></tr></thead><tbody>{data.channels.map(c => <Place key={c.id} c={c} />)}</tbody></table></Panel>
      <Panel title="On this computer" icon={I.bell} sub="Only in this browser"><Notice /></Panel><Panel title="How often" icon={I.again} sub="For every place"><Pick label="How often" value={data.every} set={v => act.settings({ every: v })} items={[['step', 'After every step'], ['end', 'Only when finished or stuck']]} /><p className="cap" style={{ marginTop: 14 }}>{data.team ? 'The person who handed over and the admin always get' : 'You always get'} the final report. If Hardy is stuck, it says so at once.</p></Panel></fieldset></>}
    {tab === 'rules' && <Panel title="Rules Hardy follows" icon={I.ledger} sub="A declined job with a reason becomes one too" flush><ul className="n-rows">{data.rules.map(r => <li key={r.id}><span className="grow"><b style={{ fontWeight: 500 }}>{r.text}</b><span className="cap">{r.from}, {when(r.at)}</span></span><Do className="n-btn sm" run={() => act.settings({ dropRule: r.id })}>Remove</Do></li>)}{data.rules.length === 0 && <li className="cap">No rules yet. Write one, or decline a job with a reason and it appears here.</li>}</ul>
      <form className="n-add n-pb" style={{ margin: 0 }} onSubmit={async e => { e.preventDefault(); if (await act.settings({ addRule: rule.trim() })) setRule('') }}><label className="vh" htmlFor="nr">New rule</label><input id="nr" className="n-in" maxLength={300} value={rule} onChange={e => setRule(e.target.value)} placeholder="Keep button words short." /><button className="n-btn sm" style={{ minHeight: 36 }} disabled={rule.trim().length < 3}>Add</button></form></Panel>}
    {tab === 'limits' && <Limits key={JSON.stringify(data.limits)} />}
    {tab === 'account' && <div className="n-grid g-2"><Panel title="Your account" icon={I.team} sub="Only the admin sees your address"><dl className="sum" style={{ marginBottom: 22 }}><div><dt className="cap">Name</dt><dd>{person(data.me).name}</dd></div><div><dt className="cap">Team</dt><dd>{data.team ?? <a href="#team">None. Create a team</a>}</dd></div></dl><Email /><button className="n-btn" style={{ marginTop: 22 }} onClick={act.signOut}>Sign out</button></Panel>
      <Mine />
      <div className="n-col"><Panel title="Colours" icon={I.day} sub="Night or day"><ThemeSwitch full /><p className="cap" style={{ marginTop: 12 }}>Remembered on this computer.</p></Panel>
        {data.spaces.length > 0 && <Panel title="Your other spaces" flush><ul className="n-rows">{data.spaces.map(s => <li key={s.id}><span className="grow"><b>{s.name}</b></span><Do className="n-btn sm" run={async () => { if (await act.team('switch', { space: s.id })) go('home') }}>Switch</Do></li>)}</ul></Panel>}</div></div>}
  </>)
}
