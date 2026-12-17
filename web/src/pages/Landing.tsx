import { useEffect, useState } from 'react'
import Logo from '../components/Logo'
import { COUNTDOWN_TARGET } from '../config'
import { remaining } from '../countdown'
import { enterDemo } from '../demo'

const STEPS: Array<[string, string]> = [
  ['You decide', 'Each person owns an area of the product and directs their own agent while logged in.'],
  ['Agents build', 'At a handover, on a schedule or on demand, the agents do the work in their own branches.'],
  ['You approve', 'The work comes back as a short list of decisions. Nothing shared changes until its owner approves.'],
]

/** Public front page. Countdown to COUNTDOWN_TARGET, then "Live now". Links into the app (the labelled demo team). */
export default function Landing({ now = Date.now }: { now?: () => number }) {
  const [r, setR] = useState(() => remaining(COUNTDOWN_TARGET, now()))
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (r.live) return; const id = setInterval(() => setR(remaining(COUNTDOWN_TARGET, now())), 1000); return () => clearInterval(id) }, [r.live, now])
  const tryDemo = async () => { setBusy(true); await enterDemo('Tom'); setBusy(false); location.hash = '#/cockpit' }
  const unit = (n: number, l: string) => <div className="cd-u"><b className="big">{String(n).padStart(2, '0')}</b><span className="cap">{l}</span></div>
  return (
    <div className="land">
      <header className="wrap land-h">
        <a href="#/" className="land-brand" aria-label="Aurora home"><Logo /><span className="brand">aurora</span></a>
        <a className="btn" href="#/cockpit">Open app</a>
      </header>
      <main className="wrap land-m">
        <h1 className="h1 land-t">Your team decides. Agents build. You approve.</h1>
        <p className="land-s">Aurora hands each person’s work to their own agent, then brings it back as a short list of decisions. Hardy, the referee, checks for clashes before anything merges.</p>
        <section aria-label={r.live ? 'Status' : 'Countdown'} className="land-c">
          {r.live
            ? <div className="live" role="status"><b className="big">Live now</b></div>
            : <div className="cd" role="timer" aria-label="Time until launch">{unit(r.days, 'days')}{unit(r.hours, 'hours')}{unit(r.minutes, 'minutes')}{unit(r.seconds, 'seconds')}</div>}
          <div className="land-a">
            {r.live
              ? <a className="btn p" href="#/cockpit">Open app</a>
              : <button className="btn p" onClick={tryDemo} disabled={busy}>Try the demo</button>}
            <span className="cap">The demo is a labelled sample team. No sign-up.</span>
          </div>
        </section>
        <ol className="land-st">{STEPS.map(([t, d], i) => <li key={t} className="panel"><span className="cap">{i + 1}</span><strong>{t}</strong><span className="cap">{d}</span></li>)}</ol>
      </main>
    </div>
  )
}
