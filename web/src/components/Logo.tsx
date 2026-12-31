/**
 * Aurora's mark: an A made of three folds of light, the way a curtain of aurora hangs. Flat colours only, on the 9 by 10 grid Aurora always had.
 * On dark pages the outer fold is ice, on light pages it is pine, so it reads on both with nothing behind it (--f1 to --f3 in sky.css).
 */
export const FOLDS = ['#BAF7EE', '#4DC4B2', '#276B61'] as const
export const PINE = '#0B1413'
/** Each fold as one outline: two squares thick, stepping down from the middle to both sides. */
export const fold = (n: number) => { const y = (c: number) => Math.abs(c - 4) + n * 2; let d = `M0 ${y(0)}`; for (let c = 0; c < 9; c++) d += `V${y(c)}H${c + 1}`; for (let c = 8; c >= 0; c--) d += `V${y(c) + 2}H${c}`; return d + 'Z' }
export default function Logo({ size = 28 }: { size?: number }) {
  const h = Math.max(10, Math.round(size / 10) * 10) // whole squares, so the edges stay sharp
  return <span className="mk" aria-hidden="true" data-brand-icon style={{ '--mk': h + 'px' } as React.CSSProperties}><svg viewBox="0 0 9 10" height={h} width={h * 0.9} focusable="false" shapeRendering="crispEdges">{FOLDS.map((c, i) => <path key={c} d={fold(i)} style={{ fill: `var(--f${i + 1}, ${c})` }} />)}</svg></span>
}
