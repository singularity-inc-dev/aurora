import type { ReactNode } from 'react'

/**
 * Hardy's figure. The name comes from G. H. Hardy, the mathematician who cared about proof, so every option starts from proof:
 * the square that ends one, the three dots that say "therefore", chalk, a tick, his cricket cap and taxi number 1729.
 * Each one is drawn on a 48 by 48 sheet in two flat colours, so it works at 16 pixels and on both themes.
 */
export type Mood = 'idle' | 'work' | 'done' | 'sleep' | 'stuck'
export type FigureId = keyof typeof FIGURES
const Eyes = ({ x, y, gap, r = 2.1, on = 'cut' }: { x: number; y: number; gap: number; r?: number; on?: 'cut' | 'ink' }) => <g className={'m-eyes ' + on}><ellipse cx={x - gap / 2} cy={y} rx={r * 0.82} ry={r * 1.25} /><ellipse cx={x + gap / 2} cy={y} rx={r * 0.82} ry={r * 1.25} /></g>
const Cheeks = ({ x, y, gap }: { x: number; y: number; gap: number }) => <g className="m-cheek"><ellipse cx={x - gap / 2} cy={y} rx="1.9" ry="1.1" /><ellipse cx={x + gap / 2} cy={y} rx="1.9" ry="1.1" /></g>
const Feet = ({ x, y, gap }: { x: number; y: number; gap: number }) => <><rect className="m-foot l" x={x - gap / 2 - 2.6} y={y} width="5.2" height="4.6" rx="2.2" /><rect className="m-foot r" x={x + gap / 2 - 2.6} y={y} width="5.2" height="4.6" rx="2.2" /></>
const Cap = ({ y = 0 }: { y?: number }) => <g className="m-cap" transform={`translate(0 ${y})`}><path d="M12.5 15.5C12.5 8.5 17.5 5 24 5s11.5 3.5 11.5 10.5z" /><rect x="29" y="12.7" width="13.5" height="3.4" rx="1.7" /><circle cx="24" cy="4.8" r="1.5" /></g>

export const FIGURES = {
  qed: { name: 'Q.E.D.', kind: 'Minimal', from: 'The square a mathematician puts at the end of a finished proof.', draw: <><rect className="m-ink" x="11" y="13" width="26" height="26" rx="5.5" /><Eyes x={24} y={25} gap={9.5} r={2.3} /></> },
  therefore: { name: 'Therefore', kind: 'Minimal', from: 'The three dots that mean "therefore". They hop one by one while Hardy works.', draw: <><circle className="m-dot a" cx="13.5" cy="32.5" r="6" /><circle className="m-dot b" cx="34.5" cy="32.5" r="6" /><g className="m-dot c"><circle cx="24" cy="15.5" r="8" /><Eyes x={24} y={15.5} gap={6} r={1.6} /></g></> },
  tick: { name: 'Tick', kind: 'Minimal', from: 'A check that passed. One line, two eyes.', draw: <><path className="m-line" d="M10 26.5 19.5 36 38 13.5" /><Eyes x={19.7} y={33.2} gap={6} r={1.35} /></> },
  pip: { name: 'Pip', kind: 'Cute', from: 'A small round fielder in a cricket cap. Hardy loved cricket.', draw: <><Feet x={24} y={39} gap={10} /><path className="m-ink" d="M24 11c8.6 0 14 6.5 14 15.5S33 41.5 24 41.5 10 35.5 10 26.5 15.4 11 24 11z" /><Eyes x={24} y={26} gap={10.5} r={2.5} /><Cheeks x={24} y={31.2} gap={18} /><path className="m-smile" d="M22 31.200q2 1.9 4 0" /><Cap y={2.6} /></> },
  cab: { name: 'Cab 1729', kind: 'Cute', from: 'Hardy once rode in taxi 1729 and called the number dull. His friend Ramanujan proved him wrong.', draw: <><rect className="m-sign" x="19" y="8" width="10" height="5" rx="1.8" /><path className="m-ink" d="M14.5 13h19c1.6 0 2.9 1 3.4 2.500L39 22c2 .4 3.5 2 3.5 4.200V32c0 1.9-1.5 3.4-3.4 3.400H8.900A3.4 3.4 0 0 1 5.5 32v-5.800c0-2.2 1.5-3.8 3.5-4.200l2.1-6.500c.5-1.5 1.8-2.5 3.4-2.500z" /><Eyes x={24} y={20.5} gap={11} r={2.4} /><path className="m-smile" d="M21.5 28.500q2.5 2.2 5 0" /><g className="m-wheel" style={{ transformOrigin: '14.500px 36px' }}><circle cx="14.5" cy="36" r="4.6" /><path d="M14.5 33.200v5.600M11.7 36h5.6" /></g><g className="m-wheel" style={{ transformOrigin: '33.500px 36px' }}><circle cx="33.5" cy="36" r="4.6" /><path d="M33.5 33.200v5.600M30.7 36h5.6" /></g></> },
  chalk: { name: 'Chalk', kind: 'Cute', from: 'A stick of chalk that writes the proof while you are away.', draw: <><path className="m-write" d="M6 42.500h32" /><g className="m-stick"><rect className="m-ink" x="17" y="7" width="14" height="33" rx="4.5" /><path className="m-band" d="M17 31.500h14" /><Eyes x={24} y={17.5} gap={6.4} r={1.7} /><path className="m-smile" d="M22.4 22q1.6 1.5 3.2 0" /></g></> },
  fielder: { name: 'The Fielder', kind: 'Both', from: 'The end-of-proof square, wearing the cricket cap.', draw: <><Feet x={24} y={37.5} gap={12} /><rect className="m-ink" x="11" y="14" width="26" height="26" rx="5.5" /><Eyes x={24} y={27} gap={10} r={2.3} /><Cap y={1.5} /></> },
  don: { name: 'The Don', kind: 'Both', from: 'The end-of-proof square with round reading glasses. He checks everything twice.', draw: <><Feet x={24} y={36.5} gap={12} /><rect className="m-ink" x="10.5" y="11" width="27" height="28" rx="6" /><g className="m-specs"><circle cx="18" cy="23" r="5" /><circle cx="30" cy="23" r="5" /><path d="M23 22.400q1-1 2 0" /></g><Eyes x={24} y={23.2} gap={12} r={1.7} /><path className="m-smile" d="M22 31.500q2 1.7 4 0" /></> },
} satisfies Record<string, { name: string; kind: 'Minimal' | 'Cute' | 'Both'; from: string; draw: ReactNode }>

/** The figure the whole app uses. The preview changes it to show the options. */
let chosen: FigureId = 'don'
export const setFigure = (id: FigureId) => { if (id in FIGURES) chosen = id }
export const figureNow = () => chosen
const WORD: Record<Mood, string> = { idle: 'Hardy', work: 'Hardy is working', done: 'Hardy has something for you', sleep: 'Hardy is resting', stuck: 'Hardy needs you' }

export default function Hardy({ mood = 'idle', size: px = 72, label, figure = chosen }: { mood?: Mood; size?: number; label?: string; figure?: FigureId }) {
  return (
    <svg className={`hy hy-${mood} m-${figure}`} width={px} height={px} viewBox="0 0 48 48" role="img" aria-label={label ?? WORD[mood]}>
      <g className="m-all">{FIGURES[figure].draw}</g>
      <path className="m-yes" d="M39.5 5.5l2.6 2.6 4.8-5.4" /><g className="m-z"><circle cx="38.5" cy="12" r="1" /><circle cx="41.5" cy="8.5" r="1.4" /><circle cx="45" cy="4.5" r="1.8" /></g><g className="m-ask"><rect x="41" y="3.5" width="2.6" height="7.5" rx="1.3" /><circle cx="42.3" cy="13.6" r="1.5" /></g>
    </svg>)
}
/** The same figure, still, for the small round face next to a message. */
export const HardyHead = ({ size: px }: { size: number }) => <svg className={'hy hy-still m-' + chosen} width={px} height={px} viewBox={chosen === 'tick' || chosen === 'therefore' || chosen === 'cab' ? '3 1 42 42' : '6 3 36 40'} aria-hidden="true">{FIGURES[chosen].draw}</svg>
