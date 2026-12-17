import { useEffect, useState } from 'react'
import { api } from '../api'
import { useSession } from '../auth'
import NeedsYou from '../components/NeedsYou'
import { GithubConnect, PersonForm, RepoForm } from '../components/SetupForms'
import TaskNoteForm from '../components/TaskNoteForm'
import { CHANGED_EVENT, STEP_TITLES, useOnboarding, type StepId } from '../onboarding'
import Handover from './Handover'
import Brand from '../components/Brand'

const changed = () => window.dispatchEvent(new Event(CHANGED_EVENT))

/** The guided setup: one screen per step, progress shown, resumable. A step finishes only when the real thing exists. */
export default function Start() {
  const s = useSession()
  const { state, down, reload } = useOnboarding()
  const [skipErr, setSkipErr] = useState('')
  const [holdRepo, setHoldRepo] = useState(false) // after linking, stay on step 2 until Continue so the result can be read
  useEffect(() => { if (state?.complete) location.hash = '#/cockpit' }, [state?.complete])
  if (!s) return null
  if (!state) return <div className="panel" style={{ padding: 20 }}>{down ? <>The server is not reachable. <button className="chip" onClick={reload}>Try again</button></> : 'Loading your setup…'}</div>
  const cur = holdRepo ? 2 : state.current ?? state.total
  const step = state.steps[cur - 1], admin = s.role === 'admin'
  const skip = async (what: 'repo' | 'people') => {
    setSkipErr('')
    const r = await api('/team/onboarding', { method: 'POST', body: { skip: what } })
    if (r.ok) changed(); else setSkipErr(r.down ? 'The server is not reachable. Try again in a moment.' : r.message)
  }
  const body = (id: StepId) => {
    const adminOnly = (inner: React.ReactNode) => admin ? inner : <div style={{ padding: 18 }}>Your team admin sets this step up. When it is done, this page moves on by itself.</div>
    switch (id) {
      case 'team': return <div style={{ padding: 18 }}>Your team <strong>{s.project}</strong> exists and you are signed in with your PIN.</div>
      case 'repo': return adminOnly(<>
        <div style={{ padding: '18px 18px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div><strong>Optional.</strong> Link the GitHub repo your team works in. You only do this once; Aurora remembers it everywhere.</div>
          <div className="cap"><b>With it:</b> the repo shows in the sidebar and on the Team page, and you can connect GitHub so Approve merges for real.</div>
          <div className="cap"><b>Without it:</b> everything still works, but Approve is recorded in the ledger only and nothing is merged on GitHub. You can link it later on the Team page.</div></div>
        <RepoForm onLinked={() => { setHoldRepo(true); reload() }} />
        {holdRepo ? <>
          <GithubConnect />
          <div style={{ padding: '0 18px 18px' }}><button className="btn p" onClick={() => setHoldRepo(false)}>Continue to step 3</button></div></>
          : <div style={{ padding: '0 18px 18px' }}><button className="btn" onClick={() => skip('repo')}>Skip for now</button></div>}</>)
      case 'people': return adminOnly(<>
        <div style={{ padding: '18px 18px 0' }}><strong>Optional.</strong> Add a teammate with a PIN, and say which agent tool they use. Each person directs their own agent and decides on their own work.</div>
        <PersonForm onDone={reload} />
        <div style={{ padding: '0 18px 18px' }}><button className="btn" onClick={() => skip('people')}>Just me for now</button></div></>)
      case 'task': return <><div style={{ padding: '18px 18px 0' }}>A task note tells the agent what to do, when it is done, and its limits. It is saved as a real task.</div><TaskNoteForm onSaved={() => { changed(); reload() }} title="First task note" /></>
      case 'handover': return <div style={{ padding: 18 }}><Handover compact onHandedOver={reload} /></div>
      case 'review': return <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>The agent works on your task. When it hands the result back, it appears below with Approve and Decline. Nothing is approved until you press the button. This page checks every 30 seconds.</div>
        <NeedsYou /></div>
    }
  }
  return (<>
    <div className="start-brand"><Brand /></div>
    <div><h1 className="h1">Set up {s.project}</h1>
      <p style={{ margin: '6px 0 0', color: 'var(--mute)' }}>Step {cur} of {state.total}: {STEP_TITLES[step.id]}</p></div>
    <div className="steps" role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={state.total} aria-valuenow={cur} aria-valuetext={`Step ${cur} of ${state.total}`}>
      {state.steps.map((x, i) => <i key={x.id} className={x.done || x.skipped ? 'd' : i + 1 === cur ? 'c' : ''} />)}</div>
    <div className="cols c23">
      <section className="panel" aria-label="Steps" style={{ alignSelf: 'start', padding: 18 }}>
        <ol className="stepper">{state.steps.map((x, i) => (
          <li key={x.id} className={x.done || x.skipped ? 'd' : i + 1 === cur ? 'c' : ''} aria-current={i + 1 === cur ? 'step' : undefined}>
            <span className="n">{x.done ? '✓' : x.skipped ? '–' : i + 1}</span><span>{STEP_TITLES[x.id]}{x.skipped && <span className="cap"> (skipped)</span>}</span></li>))}</ol>
        <a className="cap" href="#/cockpit" style={{ display: 'inline-block', marginTop: 12 }}>Leave setup for now</a>
      </section>
      <section className="panel" aria-label={STEP_TITLES[step.id]} style={{ alignSelf: 'start' }}>
        <div className="ph"><strong>Step {cur} · {STEP_TITLES[step.id]}</strong></div>
        {body(step.id)}
        {skipErr && <div role="alert" style={{ color: 'var(--warn)', padding: '0 18px 18px' }}>{skipErr}</div>}
      </section>
    </div>
  </>)
}
