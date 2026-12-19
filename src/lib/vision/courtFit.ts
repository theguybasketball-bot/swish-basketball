import {
  RIM_HEIGHT_FT,
  THREE_PT_FT,
  clamp,
  defaultArcWidth,
  type Arc,
  type Rim,
} from "./geometry";

/**
 * 3-point line recogniser.
 *
 * 1. Build "ridge" maps: thin bright (or dark) strokes against the floor, which
 *    is what painted court lines look like.
 * 2. Search over the two free parameters of the projected 3pt circle
 *    (size `a`, camera elevation `e`) - the ellipse position is fixed by the rim -
 *    and keep the ellipse whose arc lies on the strongest, most continuous line.
 */

export interface Ridges {
  w: number;
  h: number;
  bright: Float32Array;
  dark: Float32Array;
}

export function computeRidges(img: ImageData): Ridges {
  const { width: w, height: h, data } = img;
  const n = w * h;
  let L = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    L[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  // 3x3 box blur (separable) to suppress sensor noise
  const tmp = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      tmp[i] = (L[i - 1] + L[i] + L[i + 1]) / 3;
    }
  }
  const blur = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      blur[i] = (tmp[i - w] + tmp[i] + tmp[i + w]) / 3;
    }
  }
  L = blur;

  const k = Math.max(2, Math.round(w / 160));
  const bright = new Float32Array(n);
  const dark = new Float32Array(n);
  const dirs: [number, number][] = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];
  for (let y = k; y < h - k; y++) {
    for (let x = k; x < w - k; x++) {
      const i = y * w + x;
      const c = L[i];
      let br = 0;
      let dk = 0;
      for (const [dx, dy] of dirs) {
        const a = L[(y + dy * k) * w + (x + dx * k)];
        const b = L[(y - dy * k) * w + (x - dx * k)];
        const up = Math.min(c - a, c - b);
        const down = Math.min(a - c, b - c);
        if (up > br) br = up;
        if (down > dk) dk = down;
      }
      bright[i] = br;
      dark[i] = dk;
    }
  }
  return { w, h, bright, dark };
}

const N_SAMPLES = 160;

function scoreArc(
  map: Float32Array,
  w: number,
  h: number,
  rim: Rim,
  a: number,
  e: number,
  side: "lower" | "upper",
): number {
  const b = a * e;
  const cx = rim.x;
  const cy = rim.y + (RIM_HEIGHT_FT / THREE_PT_FT) * a * Math.sqrt(1 - e * e);
  let vis = 0;
  let sum = 0;
  let cov = 0;
  for (let i = 0; i < N_SAMPLES; i++) {
    const th =
      (side === "lower" ? 0 : Math.PI) + (Math.PI * (i + 0.5)) / N_SAMPLES;
    const X = Math.round((cx + a * Math.cos(th)) * w);
    const Y = Math.round((cy + b * Math.sin(th)) * w);
    if (X < 3 || X > w - 4 || Y < 3 || Y > h - 4) continue;
    vis++;
    let best = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const v = map[(Y + dy) * w + (X + dx)];
        if (v > best) best = v;
      }
    }
    sum += Math.min(best, 40) / 40;
    if (best >= 12) cov++;
  }
  if (vis < 40) return 0;
  const visFrac = Math.min(1, vis / (N_SAMPLES * 0.6));
  return (0.5 * (sum / vis) + 0.5 * (cov / vis)) * visFrac;
}

export interface ArcFit {
  arc: Arc;
  score: number;
  detected: boolean;
}

export function fitArc(ridges: Ridges, rim: Rim): ArcFit {
  const { w, h } = ridges;
  const a0 = defaultArcWidth(rim.d);
  const es = [0.08, 0.12, 0.17, 0.23, 0.3, 0.38, 0.47, 0.57, 0.68, 0.8];
  let best = { score: -1, a: a0 * 0.8, e: 0.3, side: "lower" as "lower" | "upper" };

  for (let m = 0.45; m <= 1.85; m *= 1.12) {
    const a = a0 * m;
    if (a > 3.5) continue;
    for (const e of es) {
      for (const side of ["lower", "upper"] as const) {
        for (const map of [ridges.bright, ridges.dark]) {
          const s = scoreArc(map, w, h, rim, a, e, side);
          if (s > best.score) best = { score: s, a, e, side };
        }
      }
    }
  }

  // local refinement around the best candidate
  const refine = { ...best };
  for (const am of [0.92, 0.95, 0.98, 1, 1.02, 1.05, 1.08]) {
    for (const de of [-0.05, -0.025, 0, 0.025, 0.05]) {
      const a = best.a * am;
      const e = clamp(best.e + de, 0.06, 0.92);
      for (const map of [ridges.bright, ridges.dark]) {
        const s = scoreArc(map, w, h, rim, a, e, best.side);
        if (s > refine.score) {
          refine.score = s;
          refine.a = a;
          refine.e = e;
        }
      }
    }
  }

  const detected = refine.score >= 0.3;
  if (!detected) {
    return {
      arc: { a: a0 * 0.8, e: 0.3, side: "lower" },
      score: Math.max(0, refine.score),
      detected: false,
    };
  }
  return {
    arc: { a: refine.a, e: refine.e, side: refine.side },
    score: refine.score,
    detected: true,
  };
}
