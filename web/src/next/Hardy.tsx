/**
 * Hardy's sign: one large dot, and three small ones beside it. The lead, and the agents he guides.
 * It takes the colour of the text around it. It only moves while Hardy does something.
 */
export type Mood = 'idle' | 'work' | 'done' | 'sleep' | 'stuck'
const WORD: Record<Mood, string> = { idle: 'Hardy', work: 'Hardy is working', done: 'Hardy is done', sleep: 'Hardy waits for a computer', stuck: 'Hardy needs you' }
const TEAM = [5, 12, 19]

export default function HardyDots({ mood = 'idle', size = 18, label }: { mood?: Mood; size?: number; /** only where no word next to it says who this is */ label?: boolean }) {
  return <svg className={'hd-s ' + mood} width={size} height={size} viewBox="0 0 24 24" role={label ? 'img' : undefined} aria-label={label ? WORD[mood] : undefined} aria-hidden={label ? undefined : true}><circle className="c" cx="7.6" cy="12" r="4.7" />{TEAM.map((y, i) => <circle key={y} cx="18.4" cy={y} r="2.2" style={{ animationDelay: `${(i * 0.3 - 1.2).toFixed(1)}s` }} />)}</svg>
}
