import { LOGO_CELLS } from '../landing/logo'

/**
 * Aurora's mark: the same 9 by 10 squares as always, coloured by how high each colour of a real aurora glows.
 * The peak is the lowest light and the feet are the highest. One row is 20 miles, from 20 miles at the peak to 220 at the feet:
 * blue up to 60 miles, violet just above it, green up to 150, and the rare red over that.
 */
export const HEIGHTS: ReadonlyArray<readonly [colour: string, miles: number]> = [
  ['#2C7BF2', 20], ['#3E63F5', 40], ['#7A45F0', 60], ['#12C98A', 80], ['#1FDC74', 100], ['#35E85F', 120], ['#A5D65A', 140], ['#FF7A8A', 160], ['#FF5078', 180], ['#EC3A6C', 200]]
/** The feet stay strong enough to be seen: the fading edge is on the inside only. */
const seen = (o: number, r: number, c: number) => (r >= 8 && (c === 0 || c === 8) ? (r === 8 ? 0.9 : 0.75) : o)
export default function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 9 10" height={size} width={(size * 9) / 10} aria-hidden="true" focusable="false" shapeRendering="crispEdges" data-brand-icon style={{ display: 'block', flex: 'none' }}>
      {LOGO_CELLS.map(({ c, r, o }) => <rect key={`${c}-${r}`} x={c} y={r} width={1.01} height={1.01} fill={HEIGHTS[r][0]} fillOpacity={seen(o, r, c)} />)}
    </svg>)
}
