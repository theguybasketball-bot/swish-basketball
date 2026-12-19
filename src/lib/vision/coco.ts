/**
 * Loads TensorFlow.js + COCO-SSD from a CDN at runtime (keeps the app bundle
 * small and avoids bundling WebGL kernels). COCO-SSD gives us people (shooter
 * position / feet) and a second opinion on where the ball is.
 */

export interface CocoPrediction {
  bbox: [number, number, number, number]; // x, y, w, h in pixels of the input
  class: string;
  score: number;
}

export interface CocoModel {
  detect(
    input: HTMLCanvasElement | HTMLVideoElement,
    maxNumBoxes?: number,
    minScore?: number,
  ): Promise<CocoPrediction[]>;
}

declare global {
  interface Window {
    cocoSsd?: { load(cfg?: { base?: string }): Promise<CocoModel> };
  }
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-src="${src}"]`);
    if (existing) {
      if (existing.getAttribute("data-loaded") === "1") return resolve();
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("script failed")));
      return;
    }
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.setAttribute("data-src", src);
    s.onload = () => {
      s.setAttribute("data-loaded", "1");
      resolve();
    };
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

let modelPromise: Promise<CocoModel | null> | null = null;

export function loadCoco(): Promise<CocoModel | null> {
  if (!modelPromise) {
    modelPromise = (async () => {
      try {
        await loadScript("https://cdn.jsdelivr.net/npm/@tensorflow/tfjs");
        await loadScript("https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd");
        if (!window.cocoSsd) return null;
        return await window.cocoSsd.load({ base: "lite_mobilenet_v2" });
      } catch {
        modelPromise = null;
        return null;
      }
    })();
  }
  return modelPromise;
}
