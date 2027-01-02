import { useState } from 'react'
import Mind from './Hardy'
import { go, useStore } from './store'
import { Do } from './ui'

/** Hardy speaks up by himself: one idea, only after a job is finished. Yes makes a plan to look at. Nothing starts before Go. */
export default function NextUp({ job }: { /** only what follows this job */ job?: string }) {
  const { all, act, setProject } = useStore(), j = all.jobs.find(x => x.next.length && (!job || x.id === job)), n = j?.next[0], [busy, setBusy] = useState(false)
  if (!j || !n) return null
  const plan = async () => { setBusy(true); setProject(j.project); const r = await act.read({ ask: n.text + (n.why ? `\n\nWhy: ${n.why}` : ''), base: j.base }); if (r) { await act.next(j.id, n.id, true); go('review-' + r.id) } setBusy(false) }
  return (<section className="nx" aria-label="An idea from Hardy"><Mind size={40} live={busy} label="Hardy" /><div><b>"{j.title}" is finished. Shall I plan this next?</b><p>{n.text}</p>{n.why && <p className="cap">{n.why}</p>}</div>
    <div className="nx-a"><Do className="n-btn sm go" run={plan} wait="Hardy is planning">Yes, make a plan</Do><Do className="n-btn sm" run={() => act.next(j.id, n.id, false)}>No</Do><Do className="n-btn sm quiet" run={() => act.seen({ suggest: false })}>Stop suggesting</Do></div></section>)
}
