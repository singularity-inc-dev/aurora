import { useState } from 'react'
import { HARDY, HELLO, MOST_STEPS, PLACES, SECONDS, type Place, type TourStep } from '../../../api/_lib/tour'
import type { AdminView } from '../../../api/_lib/admin'
import { Dropdown } from '../../components/Dropdown'
import { show } from '../Tour'
import { when } from '../plan'
import { Do, Field, Form, I, Panel, Switch, Tag } from '../ui'

type Act = (action: string, body: Record<string, unknown>, done: string) => Promise<boolean>
const BLANK: TourStep = { to: 'home', title: '', text: '' }
/** What is being written stays while the admin tries it out, which opens other pages. */
let draft = { title: '', note: '', hardy: '', steps: [] as TourStep[] }
/** Where Aurora's admin writes what new people see first, and sends an update to everybody. */
export default function Updates({ v, act }: { v: AdminView; act: Act }) {
  const [title, setTitle] = useState(draft.title), [note, setNote] = useState(draft.note), [hardy, setHardy] = useState(draft.hardy), [steps, setSteps] = useState(draft.steps); draft = { title, note, hardy, steps }
  const w = v.welcome, [hello, setHello] = useState(w.hello), [hi, setHi] = useState(w.hardy), [sec, setSec] = useState(String(w.seconds))
  const put = (i: number, p: Partial<TourStep>) => setSteps(steps.map((s, n) => (n === i ? { ...s, ...p } : s))), clean = steps.map(s => ({ ...s, title: s.title.trim(), text: s.text.trim() })), ok = !!title.trim() && !!note.trim() && clean.every(s => s.title && s.text)
  const n = Number(sec), good = Number.isInteger(n) && n >= SECONDS.least && n <= SECONDS.most, same = hello.trim() === w.hello && hi.trim() === w.hardy && n === w.seconds
  const save = (on: boolean) => act('welcome', { on, hello: hello.trim(), hardy: hi.trim(), seconds: good ? n : w.seconds }, on ? 'Saved. New people see this from now on.' : 'New people go straight to Home now.')
  return (<div className="n-grid g-2 au">
    <Panel title="Send an update" icon={I.sun} sub="Everyone who already has an account sees it once">
      <Form button="Send to everyone" disabled={!ok} extra={<button type="button" className="n-btn" disabled={!ok} onClick={() => show({ kind: 'update', trial: true, update: { title: title.trim(), note: note.trim(), hardy: hardy.trim(), steps: clean } })}>Try it on me</button>}
        run={async () => { if (await act('update', { title: title.trim(), note: note.trim(), hardy: hardy.trim(), steps: clean }, 'Sent. People see it the next time they open a page.')) { setTitle(''); setNote(''); setHardy(''); setSteps([]) } }}>
        <Field id="ut" label="Title"><input id="ut" className="n-in" maxLength={70} value={title} onChange={e => setTitle(e.target.value)} placeholder="Jobs can repeat by themselves" /></Field>
        <Field id="un" label="What is new, from the Aurora team"><textarea id="un" className="n-in" rows={3} maxLength={400} value={note} onChange={e => setNote(e.target.value)} placeholder="Say what people can do now that they could not do before." /></Field>
        <Field id="uh" label="A line from Hardy" hint="You can leave this empty."><input id="uh" className="n-in" maxLength={240} value={hardy} onChange={e => setHardy(e.target.value)} /></Field>
        {steps.map((s, i) => <fieldset key={i} className="au-step"><legend>Stop {i + 1}</legend>
          <div className="au-row"><span className="n-dd"><label className="vh" htmlFor={'sp' + i}>Page</label><Dropdown id={'sp' + i} label="Page to point at" value={s.to} onChange={to => put(i, { to: to as Place })} options={PLACES.map(([value, label]) => ({ value, label }))} /></span><button type="button" className="n-btn sm quiet" onClick={() => setSteps(steps.filter((_, x) => x !== i))}>Remove</button></div>
          <label className="vh" htmlFor={'st' + i}>Title of this stop</label><input id={'st' + i} className="n-in" maxLength={60} value={s.title} onChange={e => put(i, { title: e.target.value })} placeholder="What this is called" />
          <label className="vh" htmlFor={'sx' + i}>What it does</label><textarea id={'sx' + i} className="n-in" rows={2} maxLength={220} value={s.text} onChange={e => put(i, { text: e.target.value })} placeholder="What it does, in one or two short sentences" /></fieldset>)}
        {steps.length < MOST_STEPS && <button type="button" className="n-btn sm" style={{ justifySelf: 'start' }} onClick={() => setSteps([...steps, { ...BLANK }])}>{I.plus} {steps.length ? 'Add another stop' : 'Point at it in a short tour'}</button>}
      </Form></Panel>
    <div className="n-col" style={{ gap: 18 }}>
      <Panel title="Sent updates" icon={I.ledger} flush>{v.updates.length ? <ul className="n-rows">{v.updates.map(u => <li key={u.id}><span className="grow"><b>{u.title}</b><span className="cap">{when(u.at)}, seen by {u.seen} of {u.of}{u.steps.length ? `, ${u.steps.length} ${u.steps.length === 1 ? 'stop' : 'stops'}` : ''}</span></span><button className="n-btn sm" onClick={() => show({ kind: 'update', update: u, trial: true })}>Look</button><Do className="n-btn sm quiet" ask="Press again" run={() => act('update-drop', { id: u.id }, 'Taken back. Nobody sees it any more.')}>Take back</Do></li>)}</ul> : <div className="n-empty"><b>Nothing sent yet.</b>An update you send shows up here, with how many people saw it.</div>}</Panel>
      <Panel title="Welcome for new people" icon={I.team} sub={`${v.welcomed} ${v.welcomed === 1 ? 'person has' : 'people have'} seen it`} side={<Tag s={w.on ? 'done' : 'plain'}>{w.on ? 'On' : 'Off'}</Tag>}><div className="ad-row"><span className="grow"><b>Show the note and the tour</b><span className="cap">Once, the first time somebody signs in</span></span><Switch on={w.on} label="Show the welcome note and the tour" set={on => void save(on)} /></div>
        <Form button="Save" disabled={same || !good || !hello.trim() || !hi.trim()} run={() => save(w.on)} extra={<button type="button" className="n-btn" onClick={() => show({ kind: 'welcome', trial: true, welcome: { on: true, hello: hello.trim() || HELLO, hardy: hi.trim() || HARDY, seconds: good ? n : w.seconds } })}>Try it on me</button>}>
          <Field id="wh" label="Note from the Aurora team"><textarea id="wh" className="n-in" rows={4} maxLength={500} value={hello} onChange={e => setHello(e.target.value)} /></Field>
          <Field id="wy" label="Note from Hardy"><textarea id="wy" className="n-in" rows={3} maxLength={240} value={hi} onChange={e => setHi(e.target.value)} /></Field>
          <Field id="ws" label="Seconds on each stop" hint={`${SECONDS.least} to ${SECONDS.most}. It also counts for updates.`}><input id="ws" className="n-in num" inputMode="numeric" style={{ maxWidth: 110 }} value={sec} onChange={e => setSec(e.target.value)} /></Field></Form></Panel></div>
  </div>)
}
