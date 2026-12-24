import { useEffect, useReducer } from 'react'
import { createRoot } from 'react-dom/client'
import AppNext from '../src/next/AppNext'
import { setFigure, type FigureId } from '../src/next/Hardy'
import { KEEP, Mascots } from './Mascots'
import { pretend } from './server'

pretend()
try { const k = localStorage.getItem(KEEP); if (k) setFigure(k as FigureId) } catch { /* first one */ }
function Preview() {
  const [, again] = useReducer((n: number) => n + 1, 0)
  useEffect(() => { window.addEventListener('hashchange', again); return () => window.removeEventListener('hashchange', again) }, [])
  return location.hash === '#mascots' ? <Mascots /> : <AppNext note={<>Preview with made-up people. <a href="#mascots">Choose the mascot</a></>} />
}
createRoot(document.getElementById('root')!).render(<Preview />)
