import { useState } from 'react'
import { KeyMark } from '../light'
import { when } from '../plan'
import { go, usePerson, useStore } from '../store'
import { Do, Field, Form, Head, I, Panel, Pick, Tag } from '../ui'
import { Connect } from './Account'

/** A box for a secret: hidden until the person asks to see it, and never filled in by the browser. */
export function Secret({ id, value, set, placeholder }: { id: string; value: string; set: (v: string) => void; placeholder: string }) {
  const [see, setSee] = useState(false)
  return <div className="sec"><input id={id} className="n-in n-mono" type={see ? 'text' : 'password'} autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" value={value} onChange={e => set(e.target.value)} placeholder={placeholder} /><button type="button" className="n-btn sm quiet" aria-pressed={see} onClick={() => setSee(!see)}>{see ? 'Hide' : 'Show'}</button></div>
}

const MAKER = { gemini: 'Gemini', openrouter: 'OpenRouter' } as const
/** The team's own key for Hardy's thinking. It is tried once, sealed on the server, and never shown again. */
function HardyKey() {
  const { all, act } = useStore(), k = all.hardyKey, [open, setOpen] = useState(false), [by, setBy] = useState<'gemini' | 'openrouter'>(k?.provider ?? 'gemini'), [key, setKey] = useState(''), [model, setModel] = useState(k?.model ?? '')
  const form = <Form button="Check and save" wait="Trying the key" disabled={key.trim().length < 20 || (by === 'openrouter' && !model.includes('/'))} extra={k ? <button type="button" className="n-btn quiet" onClick={() => { setOpen(false); setKey('') }}>Cancel</button> : undefined}
    run={async () => { if (await act.settings({ hardyKey: { provider: by, key: key.trim(), ...(by === 'openrouter' ? { model: model.trim() } : {}) } }, 'The key works and is saved.')) { setKey(''); setOpen(false) } }}>
    <Pick label="Who made the key" value={by} set={v => { setBy(v); setKey('') }} items={[['gemini', 'Gemini'], ['openrouter', 'OpenRouter']]} />
    <Field id="hk" label={`${MAKER[by]} key`} hint="Aurora tries it once. If it works, it is locked away and nobody can read it again, you included."><Secret id="hk" value={key} set={setKey} placeholder={by === 'gemini' ? 'Paste it from Google AI Studio' : 'sk-or-...'} /></Field>
    {by === 'openrouter' && <Field id="hm" label="Model" hint="Write it the way OpenRouter does. You pay OpenRouter for what Hardy uses."><input id="hm" className="n-in n-mono" value={model} onChange={e => setModel(e.target.value)} placeholder="maker/model-name" /></Field>}</Form>
  return <Panel title="Hardy's model" icon={I.chip} sub="What Hardy thinks with" side={k ? <Tag s={k.works ? 'done' : 'stuck'}>{k.works ? 'Your key' : 'Save it again'}</Tag> : <Tag s={all.on.model ? 'done' : 'plain'}>{all.on.model ? "Aurora's key" : 'No key'}</Tag>}>
    {k && !open ? <div className="keyrow"><KeyMark id={k.provider + k.at} off={!k.works} /><span className="grow"><b>{MAKER[k.provider]}{k.model ? `, ${k.model}` : ''}</b><span className="cap">Ends in <code>{k.last4}</code>. Saved by {k.by}, {when(k.at)}.</span></span>{all.admin && <><button className="n-btn sm" onClick={() => setOpen(true)}>Replace</button><Do className="n-btn sm quiet" ask="Press again to remove" run={() => act.settings({ hardyKey: { remove: true } }, 'Removed.')}>Remove</Do></>}</div>
      : !all.admin ? <p className="cap">Only the admin can add a key.</p> : <><p className="cap" style={{ marginBottom: 18 }}>{all.on.model ? 'Hardy already works with Aurora\'s key. Add your own if you want him on your account.' : 'Hardy has no model yet, so he can only repeat your words. Add a key and he starts to think.'}</p>{form}</>}</Panel>
}

/** Every key Aurora has made or holds, on one page: who it belongs to, what it can do, and the button that ends it. */
export default function Keys() {
  const { all, act, project, setProject } = useStore(), person = usePerson(), mine = all.agents.filter(a => a.owner === all.me), rest = all.agents.filter(a => a.owner !== all.me), [open, setOpen] = useState<null | 'new' | string>(mine.length ? null : 'new'), sent = all.channels.filter(c => c.id !== 'gmail')
  const again = mine.find(a => a.id === open), name = (id: string) => all.projects.find(p => p.id === id)?.name ?? 'A project'
  return (<>
    <Head title="Keys" sub="Aurora never asks for your Claude, ChatGPT or GitHub password."><button className="n-btn go" aria-expanded={open === 'new'} onClick={() => setOpen(open === 'new' ? null : 'new')}>{I.plus} New agent key</button></Head>
    {open === 'new' && <Connect done={mine.length ? () => setOpen(null) : undefined} />}{again && <Connect key={again.id} again={again} done={() => setOpen(null)} />}
    <Panel title="Your agent keys" icon={I.agents} sub={`New ones are for ${project.name}`} flush>{mine.length === 0 ? <div className="n-empty"><b>No key yet.</b>Make one above and your own Claude Code or Codex can take jobs.</div> : <ul className="n-rows">{mine.map(a => <li key={a.id} className="keyrow"><KeyMark id={a.id} off={a.state === 'new'} /><span className="grow"><b>{a.tool}</b><span className="cap">{name(a.project)}. {a.seenAt ? `Used ${when(a.seenAt)}` : 'Not used yet'}</span></span><Tag s={a.state === 'working' ? 'working' : a.state === 'ready' ? 'done' : 'plain'}>{{ working: 'Working', ready: 'Ready', offline: 'Asleep', new: 'Not used yet' }[a.state]}</Tag>
      <button className="n-btn sm" onClick={() => { if (a.project !== project.id) setProject(a.project); setOpen(open === a.id ? null : a.id) }}>New key</button><Do className="n-btn sm quiet" ask="Press again to end it" run={() => act.disconnect(a.id)}>Revoke</Do></li>)}</ul>}
      <p className="cap note">A key is shown once, works for 90 days, and can only take steps. It can never approve or merge.</p></Panel>
    <div className="n-grid g-2"><HardyKey />
      <Panel title="Places" icon={I.link} sub="Where Hardy may post" side={<a className="n-btn sm" href="#connections">Open</a>} flush><ul className="n-rows">{sent.map(c => <li key={c.id}><span className="grow"><b>{c.name}</b><span className="cap">{c.to}</span></span><Tag s={c.connected ? 'done' : 'plain'}>{c.connected ? 'Locked away' : 'No key'}</Tag></li>)}
        <li><span className="grow"><b>GitHub</b><span className="cap">{all.repo ?? 'No repo linked'}</span></span><Tag s={all.github.connected ? 'done' : 'plain'}>{all.github.connected ? 'Connected' : 'Not connected'}</Tag>{!all.github.connected && <button className="n-btn sm" onClick={() => go('team')}>Connect</button>}</li></ul></Panel></div>
    {rest.length > 0 && <Panel title="Your team's keys" icon={I.team} sub="Only their owners can change them" flush><ul className="n-rows">{rest.map(a => <li key={a.id} className="keyrow"><KeyMark id={a.id} off={a.state === 'new'} /><span className="grow"><b>{person(a.owner).name}'s {a.tool}</b><span className="cap">{name(a.project)}. {a.seenAt ? `Used ${when(a.seenAt)}` : 'Not used yet'}</span></span></li>)}</ul></Panel>}
  </>)
}
