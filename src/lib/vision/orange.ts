/** Orange colour segmentation + connected components. */

export interface Blob {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  area: number;
  cx: number;
  cy: number;
}

/** Cheap "is this pixel basketball / rim orange" test (hue ~ 5-42deg, sat > .42). */
export function isOrange(r: number, g: number, b: number): boolean {
  if (r < 70 || r < g || g < b) return false;
  const rb = r - b;
  if (rb < 0.42 * r) return false;
  const gb = g - b;
  return gb >= 0.08 * rb && gb <= 0.72 * rb;
}

export class BlobFinder {
  private visited: Uint8Array;
  private stack: Int32Array;
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.visited = new Uint8Array(w * h);
    this.stack = new Int32Array(w * h);
  }

  find(mask: Uint8Array, minArea: number, maxArea: number): Blob[] {
    const { w, h, visited: vis, stack } = this;
    vis.fill(0);
    const out: Blob[] = [];
    const n = w * h;
    for (let start = 0; start < n; start++) {
      if (!mask[start] || vis[start]) continue;
      let sp = 0;
      stack[sp++] = start;
      vis[start] = 1;
      let minX = w,
        maxX = 0,
        minY = h,
        maxY = 0,
        area = 0,
        sx = 0,
        sy = 0;
      while (sp > 0) {
        const p = stack[--sp];
        const y = (p / w) | 0;
        const x = p - y * w;
        area++;
        sx += x;
        sy += y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (x > 0 && mask[p - 1] && !vis[p - 1]) {
          vis[p - 1] = 1;
          stack[sp++] = p - 1;
        }
        if (x < w - 1 && mask[p + 1] && !vis[p + 1]) {
          vis[p + 1] = 1;
          stack[sp++] = p + 1;
        }
        if (y > 0 && mask[p - w] && !vis[p - w]) {
          vis[p - w] = 1;
          stack[sp++] = p - w;
        }
        if (y < h - 1 && mask[p + w] && !vis[p + w]) {
          vis[p + w] = 1;
          stack[sp++] = p + w;
        }
      }
      if (area >= minArea && area <= maxArea) {
        out.push({ minX, maxX, minY, maxY, area, cx: sx / area, cy: sy / area });
      }
    }
    return out;
  }
}

/**
 * One-shot rim finder. The rim is a thin orange ellipse, so we look for a wide,
 * flat orange blob in the upper part of the frame.
 */
export function findRim(
  img: ImageData,
): { x: number; y: number; d: number } | null {
  const { width: w, height: h, data } = img;
  const raw = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    // stricter than the ball test: rims are saturated red-orange, wood floors are not
    raw[i] =
      isOrange(data[p], data[p + 1], data[p + 2]) && data[p] - data[p + 2] >= 0.62 * data[p]
        ? 1
        : 0;
  }
  // 3x3 dilation so the ring and its net-shadow gaps merge
  const mask = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (
        raw[i] || raw[i - 1] || raw[i + 1] || raw[i - w] || raw[i + w] ||
        raw[i - w - 1] || raw[i - w + 1] || raw[i + w - 1] || raw[i + w + 1]
      )
        mask[i] = 1;
    }
  }
  const blobs = new BlobFinder(w, h).find(mask, 12, w * h * 0.1);
  let best: { b: Blob; score: number } | null = null;
  for (const b of blobs) {
    const bw = b.maxX - b.minX + 1;
    const bh = b.maxY - b.minY + 1;
    const aspect = bw / bh;
    if (aspect < 1.5 || aspect > 12) continue;
    if (bw < 6 || bw > w * 0.35) continue;
    if (b.cy > h * 0.78) continue;
    const fill = b.area / (bw * bh);
    if (fill > 0.92) continue;
    const score = bw * (1 - Math.abs(aspect - 3.5) / 14);
    if (!best || score > best.score) best = { b, score };
  }
  if (!best) return null;
  const bw = best.b.maxX - best.b.minX + 1 - 2; // undo dilation
  return {
    x: (best.b.minX + best.b.maxX + 1) / 2 / w,
    y: (best.b.minY + best.b.maxY + 1) / 2 / w,
    d: Math.max(2, bw) / w,
  };
}
