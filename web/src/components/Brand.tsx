import type { ReactNode } from 'react'
import Logo from './Logo'

/**
 * The one brand lockup: logo icon, "aurora" wordmark and the "Beta Version" pill in a single flex row, vertically centred, one gap.
 * Used on the sign-in page, the landing nav, the setup page, the sidebar and the mobile top strip. Nothing else draws the brand.
 *  - iconOnly: just the icon (the collapsed sidebar). noPill: icon and wordmark only (the expanded sidebar; the page top carries the pill).
 *  - short: the pill says "Beta" (only where the row would not fit).
 *  - home: wraps the icon and wordmark in a link; the pill is never inside a link unless pillHref is given.
 */
export default function Brand({ size = 28, iconOnly, noPill, short, home, pillHref, className = '' }: {
  size?: number; iconOnly?: boolean; noPill?: boolean; short?: boolean; home?: (inner: ReactNode) => ReactNode; pillHref?: string; className?: string
}) {
  const mark = (<span className="brand-mark"><Logo size={size} />{!iconOnly && <span className="brand-word" style={{ fontSize: Math.round(size * 0.72) }}>aurora</span>}</span>)
  const label = short ? 'Beta' : 'Beta Version'
  const pill = pillHref
    ? <a className="pill beta brand-pill" href={pillHref} title="Aurora is in Beta">{label}</a>
    : <span className="pill beta brand-pill" title="Aurora is in Beta">{label}</span>
  return (
    <span className={`brand ${className}`.trim()} data-brand>
      {home ? home(mark) : <a className="brand-home" href="#/" aria-label="Aurora home">{mark}</a>}
      {!iconOnly && !noPill && pill}
    </span>
  )
}
