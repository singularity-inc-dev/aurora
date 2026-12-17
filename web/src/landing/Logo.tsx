import { useId } from "react";
import { LOGO_CELLS, LOGO_COLS, LOGO_ROWS } from "./logo";
import { LOGO_STOPS } from "./palette";

type Props = { size?: number; className?: string; title?: string };

/** The pixel "A" chevron: one <rect> per square, a single vertical gradient across the whole grid. */
export function Logo({ size = 24, className, title }: Props) {
  const gid = `aurora-grad-${useId().replace(/:/g, "")}`;
  const width = (size * LOGO_COLS) / LOGO_ROWS;
  return (
    <svg
      viewBox={`0 0 ${LOGO_COLS} ${LOGO_ROWS}`}
      width={width}
      height={size}
      className={className}
      shapeRendering="crispEdges"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <defs>
        <linearGradient id={gid} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={LOGO_ROWS}>
          {LOGO_STOPS.map(([offset, color]) => (
            <stop key={offset} offset={offset} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      {LOGO_CELLS.map(({ c, r, o }) => (
        <rect key={`${c}-${r}`} x={c} y={r} width={1} height={1} fill={`url(#${gid})`} fillOpacity={o} />
      ))}
    </svg>
  );
}
