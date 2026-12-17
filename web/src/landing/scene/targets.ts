import { LOGO_CELLS, LOGO_COLS, LOGO_ROWS } from "../logo";

/**
 * Precomputed morph targets. Every particle i owns one point in each buffer, so the vertex shader can
 * interpolate between any two states without touching the CPU. Points are drawn at random from each
 * shape, which means any prefix of the buffers is a uniform sample (used to halve the count cheaply).
 *
 * Aurora and sky are in normalised view space (x, y roughly -1..1). Logo, note and check are in shape
 * space: about 1 unit tall and centred on the origin.
 */
export type Targets = {
  count: number;
  aurora: Float32Array;
  logo: Float32Array;
  note: Float32Array;
  sky: Float32Array;
  check: Float32Array;
  seed: Float32Array;
};

export function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rnd = () => number;
type Sampler = (rnd: Rnd, out: [number, number, number]) => void;
type Weighted = { w: number; sample: Sampler };

function pickFrom(parts: Weighted[]) {
  const cum: number[] = [];
  let total = 0;
  for (const p of parts) cum.push((total += p.w));
  return (rnd: Rnd) => {
    const r = rnd() * total;
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid]! < r) lo = mid + 1;
      else hi = mid;
    }
    return parts[lo]!.sample;
  };
}

function line(x0: number, y0: number, x1: number, y1: number, thick: number, z = 0): Weighted {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const nx = -(y1 - y0) / len;
  const ny = (x1 - x0) / len;
  return {
    w: len,
    sample: (rnd, out) => {
      const t = rnd();
      const o = (rnd() - 0.5) * thick;
      out[0] = x0 + (x1 - x0) * t + nx * o;
      out[1] = y0 + (y1 - y0) * t + ny * o;
      out[2] = z + (rnd() - 0.5) * 0.01;
    },
  };
}

function rect(x0: number, y0: number, x1: number, y1: number, density: number, z = 0): Weighted {
  return {
    w: Math.abs((x1 - x0) * (y1 - y0)) * density,
    sample: (rnd, out) => {
      out[0] = x0 + (x1 - x0) * rnd();
      out[1] = y0 + (y1 - y0) * rnd();
      out[2] = z + (rnd() - 0.5) * 0.01;
    },
  };
}

function logoSamplers(): Weighted[] {
  const cell = 1 / LOGO_ROWS;
  const gap = 0.07;
  return LOGO_CELLS.map(({ c, r, o }) => ({
    w: Math.pow(o, 1.3),
    sample: (rnd, out) => {
      out[0] = (c - LOGO_COLS / 2 + gap + rnd() * (1 - 2 * gap)) * cell;
      out[1] = (LOGO_ROWS / 2 - r - gap - rnd() * (1 - 2 * gap)) * cell;
      out[2] = (rnd() - 0.5) * 0.03;
    },
  }));
}

function noteSamplers(): Weighted[] {
  const w = 0.58;
  const h = 0.76;
  const f = 0.17;
  const L = -w / 2;
  const R = w / 2;
  const T = h / 2;
  const B = -h / 2;
  const T2 = 0.003;
  const parts: Weighted[] = [
    // sheet outline with the top-right corner folded over
    line(L, B, R, B, T2 * 2),
    line(R, B, R, T - f, T2 * 2),
    line(R, T - f, R - f, T, T2 * 2),
    line(R - f, T, L, T, T2 * 2),
    line(L, T, L, B, T2 * 2),
    // the fold
    line(R - f, T, R - f, T - f, T2 * 2, 0.04),
    line(R - f, T - f, R, T - f, T2 * 2, 0.04),
    { w: (f * f) / 2 * 55, sample: (rnd, out) => {
        let a = rnd();
        let b = rnd();
        if (a + b > 1) {
          a = 1 - a;
          b = 1 - b;
        }
        out[0] = R - f + a * f;
        out[1] = T - f + b * f;
        out[2] = 0.04;
      } },
    // title
    line(L + 0.07, 0.29, L + 0.29, 0.29, 0.016),
  ];
  const rows: [number, number][] = [
    [0.17, 0.3],
    [0.05, 0.26],
    [-0.07, 0.32],
    [-0.19, 0.18],
  ];
  for (const [y, len] of rows) {
    parts.push(rect(L + 0.07, y - 0.022, L + 0.115, y + 0.022, 160));
    parts.push(line(L + 0.15, y, L + 0.15 + len, y, 0.008));
  }
  return parts;
}

function checkSamplers(): Weighted[] {
  const ring: Weighted = {
    w: 2 * Math.PI * 0.42 * 1.1,
    sample: (rnd, out) => {
      const a = rnd() * Math.PI * 2;
      const r = 0.42 + (rnd() - 0.5) * 0.008;
      out[0] = Math.cos(a) * r;
      out[1] = Math.sin(a) * r;
      out[2] = (rnd() - 0.5) * 0.01;
    },
  };
  return [ring, line(-0.2, -0.01, -0.07, -0.14, 0.034, 0.02), line(-0.07, -0.14, 0.22, 0.17, 0.034, 0.02)];
}

const AURORA_RIBBONS = [
  { y0: -0.28, h: 0.95, z: -0.25, ph: 0.0, w: 0.5 },
  { y0: 0.02, h: 0.85, z: 0.15, ph: 2.1, w: 0.32 },
  { y0: -0.52, h: 0.8, z: 0.55, ph: 4.2, w: 0.18 },
];

export type TargetBuilder = { targets: Targets; done: () => boolean; step: (n: number) => void };

/** Fills the buffers incrementally. The random sequence does not depend on how the work is chunked. */
export function createTargetBuilder(count: number, seed = 0xa0a0a): TargetBuilder {
  const rnd = mulberry32(seed);
  const aurora = new Float32Array(count * 3);
  const logo = new Float32Array(count * 3);
  const note = new Float32Array(count * 3);
  const sky = new Float32Array(count * 3);
  const check = new Float32Array(count * 3);
  const seedAttr = new Float32Array(count * 4);

  const pickLogo = pickFrom(logoSamplers());
  const pickNote = pickFrom(noteSamplers());
  const pickCheck = pickFrom(checkSamplers());
  const pickRibbon = pickFrom(
    AURORA_RIBBONS.map((r) => ({
      w: r.w,
      sample: (rr, out) => {
        let x = (rr() * 2 - 1) * 1.18;
        // most points sit on ~80 vertical "rays", the way an aurora curtain streaks
        if (rr() < 0.75) x = Math.round(x * 40) / 40;
        const v = Math.pow(rr(), 2.3);
        const curve = r.y0 + 0.14 * Math.sin(2.1 * x + r.ph) + 0.06 * Math.sin(5.1 * x + r.ph * 1.7);
        out[0] = x + (rr() - 0.5) * 0.008;
        out[1] = curve + v * r.h * (0.65 + 0.35 * Math.sin(2.7 * x + r.ph * 0.6));
        out[2] = r.z + 0.12 * Math.sin(1.7 * x + r.ph) + (rr() - 0.5) * 0.12;
      },
    })),
  );

  const p: [number, number, number] = [0, 0, 0];
  let i = 0;
  const step = (n: number) => {
    const end = Math.min(count, i + n);
    for (; i < end; i++) {
      const k = i * 3;
      pickRibbon(rnd)(rnd, p);
      aurora[k] = p[0];
      aurora[k + 1] = p[1];
      aurora[k + 2] = p[2];

      pickLogo(rnd)(rnd, p);
      logo[k] = p[0];
      logo[k + 1] = p[1];
      logo[k + 2] = p[2];

      pickNote(rnd)(rnd, p);
      note[k] = p[0];
      note[k + 1] = p[1];
      note[k + 2] = p[2];

      pickCheck(rnd)(rnd, p);
      check[k] = p[0];
      check[k + 1] = p[1];
      check[k + 2] = p[2];

      sky[k] = (rnd() * 2 - 1) * 1.05;
      sky[k + 1] = (rnd() * 2 - 1) * 1.05;
      sky[k + 2] = rnd() * 2 - 1;

      const s = i * 4;
      seedAttr[s] = rnd();
      seedAttr[s + 1] = rnd();
      seedAttr[s + 2] = rnd();
      seedAttr[s + 3] = rnd();
    }
  };

  return { targets: { count, aurora, logo, note, sky, check, seed: seedAttr }, done: () => i >= count, step };
}

export function buildTargets(count: number, seed = 0xa0a0a): Targets {
  const b = createTargetBuilder(count, seed);
  b.step(count);
  return b.targets;
}

const yieldToMain = (): Promise<void> => {
  const sched = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  return sched?.yield ? sched.yield() : new Promise((resolve) => setTimeout(resolve, 0));
};

/** Same result as buildTargets, but yields to the main thread between small slices so no task runs long. */
export async function buildTargetsAsync(count: number, seed = 0xa0a0a, slice = 2500): Promise<Targets> {
  const b = createTargetBuilder(count, seed);
  while (!b.done()) {
    b.step(slice);
    await yieldToMain();
  }
  return b.targets;
}
