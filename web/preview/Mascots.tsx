import { useState } from 'react'
import Hardy, { FIGURES, figureNow, setFigure, type FigureId, type Mood } from '../src/next/Hardy'
import { ThemeSwitch } from '../src/next/ui'
import './mascots.css'

export const KEEP = 'aurora-preview-mascot-3'
const ALL = Object.keys(FIGURES) as FigureId[]
const MOODS: Array<[Mood, string]> = [['idle', 'Waiting'], ['work', 'Working'], ['done', 'Done'], ['stuck', 'Needs you'], ['sleep', 'Resting']]
/** Preview only: every option next to each other, moving. Picking one changes it everywhere in the preview. */
export function Mascots() {
  const [at, setAt] = useState<FigureId>(figureNow()), pick = (id: FigureId) => { setFigure(id); setAt(id); try { localStorage.setItem(KEEP, id) } catch { /* not remembered */ } }
  return (
    <main className="mc"><header><a className="n-btn" href="#home">Back to the app</a><ThemeSwitch /></header><h1>Choose Hardy</h1><p>Pick one. The whole preview uses it at once, so you can see it in place.</p>
      {(['Square, with hands', 'Your pick', 'Fielder family', 'You liked', 'Sky and space', 'General'] as const).map(k => <section key={k}><h2>{({ 'You liked': 'You also liked', 'Your pick': 'Moon' } as Record<string, string>)[k] ?? k}</h2><div className="mc-g">{ALL.filter(id => FIGURES[id].kind === k).map(id => (
        <button key={id} type="button" aria-pressed={at === id} onClick={() => pick(id)}><Hardy figure={id} size={120} mood="idle" /><b>{ALL.indexOf(id) + 1}. {FIGURES[id].name}</b><span>{FIGURES[id].from}</span><span className="mc-m">{MOODS.slice(1).map(([m, w]) => <i key={m}><Hardy figure={id} mood={m} size={40} label={w} />{w}</i>)}</span><em>{at === id ? 'In use' : 'Use this one'}</em></button>))}</div></section>)}
    </main>)
}
