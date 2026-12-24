/**
 * Hardy, the small figure of Aurora: a night watch in a hood with a lantern, drawn only with dots.
 * The hood is the peak of the Aurora mark. One flat colour for the body and one for the light, so it works in dark and in light.
 * The dots get smaller towards the hem, like the mark fades out.
 */
export type Mood = 'idle' | 'work' | 'done' | 'sleep' | 'stuck'
const BODY = [
  '.......#.......',
  '......###......',
  '.....#####.....',
  '....#######....',
  '....#######....',
  '...##ooooo##...',
  '...##ooooo##...',
  '...##ooooo##...',
  '...#########...',
  '..###########..',
  '..###########..',
  '.#############.',
  '.#############.',
  '#.#.#.#.#.#.#.#',
]
const dots = BODY.map((r, y) => [...r].map((c, x) => ({ c, x, y })).filter(d => d.c !== '.'))
const size = (y: number) => +(0.47 - Math.max(0, y - 7) * 0.035).toFixed(3)
const WORD: Record<Mood, string> = { idle: 'Hardy', work: 'Hardy is working', done: 'Hardy has something for you', sleep: 'Hardy is resting', stuck: 'Hardy needs you' }

export default function Hardy({ mood = 'idle', size: px = 72, label }: { mood?: Mood; size?: number; label?: string }) {
  return (
    <svg className={'hy hy-' + mood} width={px} height={px} viewBox="-2.5 -2.5 21 21" role="img" aria-label={label ?? WORD[mood]}>
      <g className="hy-all">
        <g className="hy-feet"><circle className="hy-foot l" cx="5" cy="14.4" r=".44" /><circle className="hy-foot r" cx="9" cy="14.4" r=".44" /></g>
        {dots.map((row, y) => <g key={y} className={y > 10 ? 'hy-hem' : undefined} style={y > 10 ? { animationDelay: `${(y - 11) * -0.35}s` } : undefined}>{row.map(d => <circle key={d.x} className={d.c === 'o' ? 'hy-in' : 'hy-b'} cx={d.x} cy={y} r={d.c === 'o' ? 0.13 : size(y)} />)}</g>)}
        <g className="hy-eyes"><rect className="hy-eye" x="5.15" y="5.45" width="1.1" height="1.3" rx=".55" /><rect className="hy-eye" x="7.75" y="5.45" width="1.1" height="1.3" rx=".55" /></g>
        <g className="hy-lamp"><circle className="hy-b" cx="13.2" cy="9.5" r=".36" /><circle className="hy-b" cx="14.3" cy="9.1" r=".36" /><circle className="hy-in2" cx="15.4" cy="9.3" r=".3" />
          <g className="hy-light">{[[14.9, 10.4], [15.9, 10.4], [14.9, 11.4], [15.9, 11.4]].map(([x, y]) => <circle key={x + '-' + y} cx={x} cy={y} r=".44" />)}</g></g>
      </g>
      <g className="hy-z">{[[12.6, 2.2, 0.2], [13.8, 0.8, 0.28], [15.2, -0.8, 0.36]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} style={{ animationDelay: `${i * 0.45}s` }} />)}</g>
      <g className="hy-ground">{[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => <circle key={i} cx={i * 2 - 1} cy="16" r=".17" />)}</g>
    </svg>)
}
/** The head alone, for the small round face next to a message. */
export const HardyHead = ({ size: px }: { size: number }) => (
  <svg width={px} height={px} viewBox="1.6 -1 10.8 10.8" aria-hidden="true">{dots.slice(0, 9).flat().map(d => d.c === 'o' ? null : <circle key={d.x + '-' + d.y} className="hy-b" cx={d.x} cy={d.y} r=".5" />)}<rect className="hy-eye" x="5.05" y="5.2" width="1.3" height="1.7" rx=".6" /><rect className="hy-eye" x="7.65" y="5.2" width="1.3" height="1.7" rx=".6" /></svg>)
