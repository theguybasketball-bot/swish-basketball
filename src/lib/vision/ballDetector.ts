import type { BallObs } from "./geometry";
import { BlobFinder } from "./orange";

/**
 * Colour-agnostic motion detector. It tracks moving, roughly circular objects
 * in the expected basketball size range; COCO-SSD provides the semantic
 * "sports ball" confirmation and backup track in SessionRecorder.
 *
 * No hue or RGB threshold is used, so orange, black, blue, purple and
 * multicolour basketballs are treated identically.
 */
export class ColorBallDetector {
  private bg: Float32Array;
  private cand: Uint8Array;
  private finder: BlobFinder;
  frames = 0;

  constructor(readonly w: number, readonly h: number) {
    this.bg = new Float32Array(w * h * 3);
    this.cand = new Uint8Array(w * h);
    this.finder = new BlobFinder(w, h);
  }

  get warm() {
    return this.frames >= 5;
  }

  reset() {
    this.bg.fill(0);
    this.frames = 0;
  }

  process(
    img: ImageData,
    hint: { x: number; y: number } | null,
    rimD: number,
  ): BallObs | null {
    const { w, h, bg, cand } = this;
    const d = img.data;
    const n = w * h;
    const first = this.frames === 0;

    for (let i = 0, p = 0, q = 0; i < n; i++, p += 4, q += 3) {
      const r = d[p], g = d[p + 1], b = d[p + 2];
      if (first) {
        bg[q] = r;
        bg[q + 1] = g;
        bg[q + 2] = b;
        cand[i] = 0;
        continue;
      }
      const diff =
        Math.abs(r - bg[q]) +
        Math.abs(g - bg[q + 1]) +
        Math.abs(b - bg[q + 2]);
      // A permissive, colour-independent foreground mask. Keep foreground
      // pixels from being absorbed into the background while the ball moves.
      cand[i] = diff > 48 ? 1 : 0;
      const rate = diff > 48 ? 0.003 : 0.035;
      bg[q] += (r - bg[q]) * rate;
      bg[q + 1] += (g - bg[q + 1]) * rate;
      bg[q + 2] += (b - bg[q + 2]) * rate;
    }
    this.frames++;
    if (!this.warm) return null;

    const maxDia = Math.max(0.025, rimD * 2.8) * w;
    const blobs = this.finder.find(cand, 8, maxDia * maxDia);
    let best: BallObs | null = null;
    let bestScore = 0;

    for (const blob of blobs) {
      const bw = blob.maxX - blob.minX + 1;
      const bh = blob.maxY - blob.minY + 1;
      const aspect = bw / bh;
      if (aspect < 0.62 || aspect > 1.6) continue;
      const fill = blob.area / (bw * bh);
      if (fill < 0.34) continue;
      const diaPx = (bw + bh) / 2;
      const dia = diaPx / w;
      if (dia < rimD * 0.18 || dia > rimD * 2.8) continue;

      let score = fill * 1.4 + Math.min(blob.area, 500) / 500;
      if (hint) {
        const dist = Math.hypot(blob.cx / w - hint.x, blob.cy / w - hint.y);
        score += 2.2 / (1 + dist / Math.max(0.01, dia * 4));
      }
      if (score > bestScore) {
        bestScore = score;
        best = { x: blob.cx / w, y: blob.cy / w, r: dia / 2, src: "color" };
      }
    }
    return best;
  }
}
