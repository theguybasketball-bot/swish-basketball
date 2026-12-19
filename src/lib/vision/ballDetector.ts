import type { BallObs } from "./geometry";
import { BlobFinder, isOrange } from "./orange";

/**
 * Fast colour-based ball finder.
 *
 * A pixel is a ball candidate when it is basketball-orange AND either
 *   (a) it has not been orange for a while (so the hoop, cones, orange
 *       clothing that sit still are learned and ignored), or
 *   (b) its colour differs clearly from the slowly-learned background (so the
 *       ball is still found when it flies over an orange wood floor or the rim).
 */
export class ColorBallDetector {
  private stat: Float32Array;
  private bg: Float32Array;
  private cand: Uint8Array;
  private finder: BlobFinder;
  frames = 0;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.stat = new Float32Array(w * h);
    this.bg = new Float32Array(w * h * 3);
    this.cand = new Uint8Array(w * h);
    this.finder = new BlobFinder(w, h);
  }

  get warm() {
    return this.frames >= 30;
  }

  reset() {
    this.stat.fill(0);
    this.frames = 0;
  }

  process(
    img: ImageData,
    hint: { x: number; y: number } | null,
    rimD: number,
  ): BallObs | null {
    const { w, h, stat, cand, bg } = this;
    const d = img.data;
    const n = w * h;
    const first = this.frames === 0;
    for (let i = 0, p = 0, q = 0; i < n; i++, p += 4, q += 3) {
      const r = d[p];
      const g = d[p + 1];
      const b = d[p + 2];
      if (first) {
        bg[q] = r;
        bg[q + 1] = g;
        bg[q + 2] = b;
      }
      const diff = Math.abs(r - bg[q]) + Math.abs(g - bg[q + 1]) + Math.abs(b - bg[q + 2]);
      const fg = diff > 70;
      const rate = fg ? 0.004 : 0.04;
      bg[q] += (r - bg[q]) * rate;
      bg[q + 1] += (g - bg[q + 1]) * rate;
      bg[q + 2] += (b - bg[q + 2]) * rate;

      const s = stat[i];
      if (isOrange(r, g, b)) {
        cand[i] = s < 0.5 || fg ? 1 : 0;
        stat[i] = s + (1 - s) * 0.02;
      } else {
        cand[i] = 0;
        stat[i] = s * 0.996;
      }
    }
    this.frames++;
    if (!this.warm) return null;

    const maxDia = Math.max(0.03, rimD * 2.6) * w;
    const blobs = this.finder.find(cand, 5, maxDia * maxDia);
    let best: BallObs | null = null;
    let bestScore = 0;
    for (const b of blobs) {
      const bw = b.maxX - b.minX + 1;
      const bh = b.maxY - b.minY + 1;
      const asp = bw / bh;
      if (asp < 0.55 || asp > 1.8) continue;
      const fill = b.area / (bw * bh);
      if (fill < 0.4) continue;
      const diaPx = (bw + bh) / 2;
      const dia = diaPx / w;
      if (dia < rimD * 0.2 || dia > rimD * 2.6) continue;
      let score = fill + Math.min(b.area, 300) / 300;
      if (hint) {
        const dist = Math.hypot(b.cx / w - hint.x, b.cy / w - hint.y);
        score += 1.6 / (1 + dist / Math.max(0.01, dia * 4));
      }
      if (score > bestScore) {
        bestScore = score;
        best = { x: b.cx / w, y: b.cy / w, r: dia / 2, src: "color" };
      }
    }
    return best;
  }
}
