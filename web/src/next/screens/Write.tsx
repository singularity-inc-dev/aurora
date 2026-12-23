import { useEffect, useMemo, useState } from 'react'
import { Dropdown } from '../../components/Dropdown'
import { go, usePerson, useStore } from '../store'
import { Do, Face, Field, Form, Head, I, Panel, Tabs } from '../ui'
import type { Job } from '../types'

const KEEP = 'aurora-unsent-job'
const kept = () => { try { return localStorage.getItem(KEEP) ?? '' } catch { return '' } }
const keep = (t: string) => { try { t ? localStorage.setItem(KEEP, t) : localStorage.removeItem(KEEP) } catch { /* private window */ } }

/** The one place a job is written. `wide` is the big box on Home; the Hand over page adds the settings beside it. */
export function useAsk(job?: Job) {
  const { data, act } = useStore()
  const usable = useMemo(() => data.agents.filter(a => a.owner === data.me || a.shared), [data.agents, data.me])
  const [text, setText] = useState(job?.ask ?? kept()), [back, setBack] = useState<Job['back']>(job?.back ?? 'night'), [cap, setCap] = useState(String(job?.cap ?? data.limits.cap)), [off, setOff] = useState<string[]>([])
  useEffect(() => { if (!job) keep(text) }, [text, job])
  const send = async () => {
    const id = await act.read({ ask: text.trim(), back, capCredits: Number(cap), agents: off.length ? usable.filter(a => !off.includes(a.id)).map(a => a.id) : null, ...(job ? { id: job.id } : {}) })
    if (id) { if (!job) { keep(''); setText('') } go('review-' + id) }
  }
  return { text, setText, back, setBack, cap, setCap, off, setOff, usable, send, ready: text.trim().length >= 8 && Number(cap) >= 10 }
}
export const BACK: Array<[Job['back'], string]> = [['night', 'Tomorrow morning'], ['weekend', 'After the weekend'], ['days', 'In a week or two']]

function Editor({ job }: { job?: Job }) {
  const { data, act } = useStore(), person = usePerson(), a = useAsk(job)
  return (
    <div className="n-grid g-32">
      <Form className="n-col" run={a.send} button="Show me what Hardy understood" wait="Hardy is reading" disabled={!a.ready} extra={job && <Do className="n-btn quiet" ask="Press again to delete" run={async () => { if (await act.drop(job.id)) go('handover') }}>Delete this draft</Do>}>
        <Field id="ask" label="What should be finished when you come back?" hint="Write it the way you would tell a teammate. One job at a time; add as many as you like.">
          <textarea id="ask" className="n-in" rows={10} maxLength={4000} value={a.text} onChange={e => a.setText(e.target.value)} placeholder="Users can reset their password by email. The link should stop working after 30 minutes." /></Field>
        <p className="cap">Nothing starts yet. Main never changes without your approval.</p>
      </Form>
      <div className="n-col">
        <Panel title="Limits"><div className="n-col" style={{ gap: 20 }}>
          <Field id="back" label="When are you back?"><Dropdown id="back" label="When are you back" value={a.back} onChange={v => a.setBack(v as Job['back'])} options={BACK.map(([value, label]) => ({ value, label }))} /></Field>
          <Field id="cap" label="Most credits to spend" hint="Hardy stops at this number and tells you what is left."><input id="cap" className="n-in num" inputMode="numeric" value={a.cap} onChange={e => a.setCap(e.target.value.replace(/\D/g, ''))} /></Field></div></Panel>
        <Panel title="Agents Hardy may use" flush>{a.usable.length === 0 ? <div className="n-empty"><b>No agent yet.</b>Connect your Claude Code or Codex first.<br /><button className="n-btn" onClick={() => go('agents')}>Connect an agent</button></div> :
          <ul className="n-rows">{a.usable.map(x => <li key={x.id}><Face who={x.owner} /><span className="grow"><b>{x.tool}</b><span className="cap">{x.owner === data.me ? 'Yours' : `${person(x.owner).name}, shared with you`}</span></span>
            <input type="checkbox" aria-label={`Allow ${person(x.owner).name}'s ${x.tool}`} checked={!a.off.includes(x.id)} onChange={() => a.setOff(l => (l.includes(x.id) ? l.filter(y => y !== x.id) : [...l, x.id]))} style={{ accentColor: 'var(--accent)', width: 17, height: 17 }} /></li>)}</ul>}</Panel>
      </div>
    </div>)
}

export default function Write({ id }: { id?: string }) {
  const { data } = useStore(), drafts = data.jobs.filter(j => j.owner === data.me && j.state === 'draft'), cur = drafts.find(j => j.id === id)
  return (<>
    <Head title="Hand over" sub="Say what you want finished. Hardy reads it, then shows you exactly what it understood before anything starts." />
    {drafts.length > 0 && <Tabs label="Jobs you are writing" value={cur?.id ?? 'new'} onPick={t => go(t === 'new' ? 'handover' : 'handover-' + t)} items={[{ id: 'new', label: <>{I.plus} New job</> }, ...drafts.map(j => ({ id: j.id, label: j.title }))]} />}
    <Editor key={cur?.id ?? 'new'} job={cur} />
    {!data.on.model && <p className="n-say warn">Hardy's reading model is not connected on this server, so the review card will repeat your own words and you fill in the files yourself. Everything after that works the same.</p>}
  </>)
}
