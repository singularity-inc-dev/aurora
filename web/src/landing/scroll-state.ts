/** Shared, mutable scroll state: written by GSAP ScrollTrigger, read by the render loop (no React re-renders). */
export const scrollState = {
  /** 0..1 while the hero scrolls away (aurora to logo). */
  hero: 0,
  /** 0 = none, 1..3 = the "How it works" step in view. */
  step: 0,
};

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Target morph state: 0 aurora, 1 logo, 2 note, 3 night sky, 4 check. */
export function targetProgress(): number {
  return scrollState.step >= 1 ? 1 + scrollState.step : smooth(0.1, 0.9, scrollState.hero);
}
