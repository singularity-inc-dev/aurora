// The pixel "A" chevron, 9 columns x 10 rows. Values are per-square opacity:
// the inner edge fades out, exactly as in the reference mark.
export const LOGO_COLS = 9;
export const LOGO_ROWS = 10;

const GRID: number[][] = [
  [0, 0, 0, 0, 1, 0, 0, 0, 0],
  [0, 0, 0, 1, 1, 1, 0, 0, 0],
  [0, 0, 1, 1, 1, 1, 1, 0, 0],
  [0, 1, 1, 1, 0.85, 1, 1, 1, 0],
  [1, 1, 1, 0.9, 0.5, 0.9, 1, 1, 1],
  [1, 1, 0.8, 0.55, 0.2, 0.55, 0.8, 1, 1],
  [1, 0.9, 0.5, 0.15, 0, 0.15, 0.5, 0.9, 1],
  [0.95, 0.5, 0.15, 0, 0, 0, 0.15, 0.5, 0.95],
  [0.55, 0.15, 0, 0, 0, 0, 0, 0.15, 0.55],
  [0.2, 0, 0, 0, 0, 0, 0, 0, 0.2],
];

export type LogoCell = { c: number; r: number; o: number };

export const LOGO_CELLS: LogoCell[] = GRID.flatMap((row, r) =>
  row.flatMap((o, c) => (o > 0 ? [{ c, r, o }] : [])),
);
