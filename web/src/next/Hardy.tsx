import { useId } from 'react'

/**
 * Hardy, the figure of Aurora: a square with round corners, two small hands, and the northern lights running all around him in waves.
 * The square is the one that ends a mathematical proof. Two flat colours on a 48 by 48 sheet, so he works small and on both themes.
 * The waves also count: with `fill` (0 to 1) they turn green from the bottom up as a job gets done.
 */
export type Mood = 'idle' | 'work' | 'done' | 'sleep' | 'stuck'
const WAVES = Array.from({ length: 10 }, (_, r) => Array.from({ length: 5 }, (_, c) => `M${+(10 + c * 5.6).toFixed(1)} ${+(39.4 - r * 3.3).toFixed(1)}q1.4-2.6 2.8 0t2.8 0`)).flat()
const WORD: Record<Mood, string> = { idle: 'Hardy', work: 'Hardy is working', done: 'Hardy has something for you', sleep: 'Hardy is resting', stuck: 'Hardy needs you' }

function Body({ fill, hands = true }: { fill?: number; hands?: boolean }) {
  const id = useId(), lit = fill === undefined ? -1 : Math.round(fill * WAVES.length)
  return <><clipPath id={id}><rect x="10" y="9.5" width="28" height="30.5" rx="8" /></clipPath>
    <rect className="hy-foot l" x="15.4" y="37.8" width="5.2" height="4.6" rx="2.2" /><rect className="hy-foot r" x="27.4" y="37.8" width="5.2" height="4.6" rx="2.2" />
    <rect className="hy-ink" x="10" y="9.5" width="28" height="30.5" rx="8" />
    <g clipPath={`url(#${id})`} className="hy-waves">{WAVES.map((d, i) => <path key={d} d={d} className={lit < 0 ? undefined : i < lit ? 'on' : 'off'} style={{ animationDelay: `${((i / WAVES.length) * 1.6).toFixed(2)}s` }} />)}</g>
    <rect className="hy-ink" x="14" y="14.6" width="20" height="14.8" rx="6.6" />
    <g className="hy-eyes"><ellipse cx="19" cy="20.8" rx="1.9" ry="2.9" /><ellipse cx="29" cy="20.8" rx="1.9" ry="2.9" /></g><path className="hy-smile" d="M21.9 25.400q2.1 1.9 4.2 0" />
    {hands && <><circle className="hy-hand l" cx="7.4" cy="31" r="3.7" /><circle className="hy-hand r" cx="40.6" cy="31" r="3.7" /></>}</>
}

export default function Hardy({ mood = 'idle', size: px = 72, label, fill, hands }: { mood?: Mood; size?: number; label?: string; fill?: number; hands?: boolean }) {
  return (
    <svg className={'hy hy-' + mood} width={px} height={px} viewBox="0 0 48 48" role="img" aria-label={label ?? WORD[mood]}>
      <g className="hy-all"><Body fill={fill} hands={hands} /></g>
      <path className="hy-yes" d="M38.5 6.500l2.6 2.6 4.8-5.4" /><g className="hy-z"><circle cx="38.5" cy="9" r="1" /><circle cx="41.5" cy="5.7" r="1.4" /><circle cx="45" cy="2" r="1.7" /></g><g className="hy-ask"><rect x="41.2" y="1.5" width="2.6" height="7.5" rx="1.3" /><circle cx="42.5" cy="11.6" r="1.5" /></g>
    </svg>)
}
/** The same figure, still and without hands, for the small round face next to a message. */
export const HardyHead = ({ size: px }: { size: number }) => <svg className="hy hy-still" width={px} height={px} viewBox="7 7 34 36" aria-hidden="true"><Body hands={false} /></svg>
/** Two small hands on the top edge of a card, while Hardy looks over it. */
export const Holding = () => <span className="hold" aria-hidden="true">{[0, 1].map(i => <svg key={i} width="17" height="21" viewBox="0 0 17 21"><rect x="1" y="1" width="15" height="19" rx="7.5" /><path d="M6 13v4M11 13v4" /></svg>)}</span>
