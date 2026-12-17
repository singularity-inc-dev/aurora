export const PALETTE = {
  ink: "#05070A",
  paper: "#F2F4F1",
  green: "#2BE37A",
  cyan: "#22D3EE",
  blue: "#3B82F6",
  violet: "#A855F7",
} as const;

export const AURORA_STOPS = [PALETTE.green, PALETTE.cyan, PALETTE.blue, PALETTE.violet] as const;

// Vertical gradient used by the logo and the particle shader: green on top, violet at the bottom.
export const LOGO_STOPS: readonly [number, string][] = [
  [0, PALETTE.green],
  [0.45, PALETTE.green],
  [0.62, PALETTE.cyan],
  [0.82, PALETTE.blue],
  [1, PALETTE.violet],
];

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];

/** Colour of the logo gradient at t (0 top .. 1 bottom), as a hex string. */
export function logoColorAt(t: number): string {
  const x = Math.min(1, Math.max(0, t));
  for (let i = 1; i < LOGO_STOPS.length; i++) {
    const [o1, c1] = LOGO_STOPS[i]!;
    const [o0, c0] = LOGO_STOPS[i - 1]!;
    if (x <= o1) {
      const k = o1 === o0 ? 0 : (x - o0) / (o1 - o0);
      const a = hex(c0);
      const b = hex(c1);
      return `#${[0, 1, 2].map((j) => Math.round(a[j]! + (b[j]! - a[j]!) * k).toString(16).padStart(2, "0")).join("")}`;
    }
  }
  return LOGO_STOPS[LOGO_STOPS.length - 1]![1];
}
