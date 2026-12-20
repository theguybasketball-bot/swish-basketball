"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { localDateString, summarize } from "@/lib/stats";
import {
  SHOT_TYPE_SHORT,
  ZONE_LABEL,
  type ShotType,
  type Zone,
} from "@/lib/types";
import { ColorBallDetector } from "@/lib/vision/ballDetector";
import { loadCoco } from "@/lib/vision/coco";
import { computeRidges, fitArc } from "@/lib/vision/courtFit";
import {
  arcGeometry,
  clamp,
  defaultCourt,
  NEAR_BASKET_FT,
  THREE_PT_FT,
  type BallObs,
  type Court,
  type PersonObs,
} from "@/lib/vision/geometry";
import { findRim } from "@/lib/vision/orange";
import { ShotEngine, type DetectedShot } from "@/lib/vision/shotEngine";
import { CheckIcon, CloseIcon, FlipCameraIcon } from "./icons";

const PROC_W = 480;
const COCO_W = 512;

type Phase = "setup" | "calibrate" | "live" | "saving";
type Facing = "environment" | "user";

interface LiveShot {
  uid: number;
  made: boolean;
  zone: Zone;
  shotType: ShotType;
  distanceFt: number | null;
  dribbles: number;
  releaseX: number | null;
  releaseY: number | null;
  takenAtMs: number;
  confidence: number;
  source: "auto" | "manual";
}

interface TrailPt {
  x: number;
  y: number;
  t: number;
}

interface WakeLockLike {
  release(): Promise<void>;
}

function waitForVideoReady(video: HTMLVideoElement, timeoutMs = 8000): Promise<void> {
  if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    const cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener("loadedmetadata", check);
      video.removeEventListener("loadeddata", check);
      video.removeEventListener("canplay", check);
      video.removeEventListener("error", fail);
    };
    const check = () => {
      if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        cleanup();
        resolve();
      }
    };
    const fail = () => {
      cleanup();
      reject(new Error("The camera stream did not become ready in time."));
    };

    video.addEventListener("loadedmetadata", check);
    video.addEventListener("loadeddata", check);
    video.addEventListener("canplay", check);
    video.addEventListener("error", fail);
    timer = setTimeout(fail, timeoutMs);
    check();
  });
}

function drawOverlay(
  cv: HTMLCanvasElement,
  bw: number,
  bh: number,
  court: Court,
  opts: { phase: Phase; trail: TrailPt[]; ball: BallObs | null; tracking: boolean; showThreePoint: boolean; underRim: boolean },
) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(bw * dpr) || cv.height !== Math.round(bh * dpr)) {
    cv.width = Math.round(bw * dpr);
    cv.height = Math.round(bh * dpr);
  }
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, bw, bh);
  const S = bw;
  const g = arcGeometry(court);

  // Hide floor markings in ball-and-hoop-only mode.
  if (opts.showThreePoint) {
  // faint full ellipse (the 3pt circle on the floor)
  ctx.save();
  ctx.setLineDash([4, 7]);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(10,132,255,0.35)";
  ctx.beginPath();
  ctx.ellipse(g.cx * S, g.cy * S, g.a * S, g.b * S, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // the 3pt arc itself
  const start = court.arc.side === "lower" ? 0 : Math.PI;
  ctx.save();
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#0A84FF";
  ctx.shadowColor = "rgba(10,132,255,0.9)";
  ctx.shadowBlur = 12;
  ctx.beginPath();
  for (let i = 0; i <= 90; i++) {
    const th = start + (Math.PI * i) / 90;
    const x = (g.cx + g.a * Math.cos(th)) * S;
    const y = (g.cy + g.b * Math.sin(th)) * S;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  // near-basket zone
  const k = NEAR_BASKET_FT / THREE_PT_FT;
  ctx.save();
  ctx.setLineDash([3, 6]);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(48,209,88,0.7)";
  ctx.beginPath();
  ctx.ellipse(g.cx * S, g.cy * S, g.a * k * S, g.b * k * S, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // labels
  const midTh = court.arc.side === "lower" ? Math.PI / 2 : (3 * Math.PI) / 2;
  const lx = (g.cx + g.a * Math.cos(midTh)) * S;
  const ly = (g.cy + g.b * Math.sin(midTh)) * S + (court.arc.side === "lower" ? 18 : -10);
  ctx.font = "600 11px -apple-system, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(10,132,255,1)";
  ctx.fillText("3-POINT LINE", Math.max(40, Math.min(bw - 40, lx)), Math.max(14, Math.min(bh - 8, ly)));

  }
  // Rim marker can be virtual when the camera is mounted beneath the basket.
  const rx = court.rim.x * S;
  const ry = court.rim.y * S;
  const rw = (court.rim.d * S) / 2;
  ctx.save();
  ctx.lineWidth = 3;
  ctx.strokeStyle = opts.tracking ? "#ffffff" : "#FF9F0A";
  ctx.shadowColor = opts.tracking ? "rgba(255,255,255,0.9)" : "rgba(255,159,10,0.9)";
  ctx.shadowBlur = opts.tracking ? 16 : 8;
  ctx.beginPath();
  ctx.ellipse(rx, ry, Math.max(3, rw), Math.max(2, rw * 0.38), 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  if (opts.phase === "calibrate") {
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(rx - rw - 10, ry);
    ctx.lineTo(rx - rw - 3, ry);
    ctx.moveTo(rx + rw + 3, ry);
    ctx.lineTo(rx + rw + 10, ry);
    ctx.moveTo(rx, ry - rw * 0.4 - 10);
    ctx.lineTo(rx, ry - rw * 0.4 - 3);
    ctx.stroke();
    ctx.fillStyle = "#FF9F0A";
    ctx.textAlign = "center";
    ctx.fillText(opts.underRim ? "VIRTUAL HOOP" : "RIM", rx, ry - rw * 0.4 - 15);
  }

  // ball + trail
  const { trail, ball } = opts;
  if (trail.length > 1) {
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 1; i < trail.length; i++) {
      const a = i / trail.length;
      ctx.strokeStyle = `rgba(255,255,255,${0.15 + a * 0.6})`;
      ctx.lineWidth = 1 + a * 3;
      ctx.beginPath();
      ctx.moveTo(trail[i - 1].x * S, trail[i - 1].y * S);
      ctx.lineTo(trail[i].x * S, trail[i].y * S);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (ball) {
    ctx.save();
    ctx.strokeStyle = "#30D158";
    ctx.lineWidth = 2.5;
    ctx.shadowColor = "rgba(48,209,88,0.9)";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(ball.x * S, ball.y * S, Math.max(5, ball.r * S + 3), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export default function SessionRecorder() {
  const router = useRouter();

  const [phase, setPhase] = useState<Phase>("setup");
  const [facing, setFacing] = useState<Facing>("environment");
  const [error, setError] = useState<string | null>(null);
  const [vsize, setVsize] = useState<{ w: number; h: number } | null>(null);
  const [box, setBox] = useState({ w: 320, h: 240 });
  const [court, setCourt] = useState<Court>(() => defaultCourt(0.75));
  const [lineStatus, setLineStatus] = useState("");
  const [cameraPlacement, setCameraPlacement] = useState<"standard" | "under_rim">("standard");
  const [threePointEnabled, setThreePointEnabled] = useState(true);
  const [lineChoiceRequired, setLineChoiceRequired] = useState(false);
  const [aiStatus, setAiStatus] = useState<"idle" | "loading" | "ready" | "off">("idle");
  const [shots, setShots] = useState<LiveShot[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [ballSeen, setBallSeen] = useState(false);
  const [ballScanned, setBallScanned] = useState(false);
  const [ballScanStatus, setBallScanStatus] = useState("Bring your basketball close to the camera. Keep the whole ball visible, then tap Scan basketball.");
  const [flash, setFlash] = useState<{ uid: number; made: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraRequestRef = useRef(0);
  const procRef = useRef<HTMLCanvasElement | null>(null);
  const cocoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const detectorRef = useRef<ColorBallDetector | null>(null);
  const engineRef = useRef<ShotEngine | null>(null);
  const courtRef = useRef<Court>(court);
  const phaseRef = useRef<Phase>(phase);
  const boxRef = useRef(box);
  const shotsRef = useRef<LiveShot[]>([]);
  const cocoBallRef = useRef<{ obs: BallObs; at: number } | null>(null);
  const lastImgRef = useRef<ImageData | null>(null);
  const trailRef = useRef<TrailPt[]>([]);
  const ballSeenRef = useRef(false);
  const t0Ref = useRef(0);
  const startedAtRef = useRef<Date>(new Date());
  const uidRef = useRef(0);
  const rimManualRef = useRef(false);
  const wakeRef = useRef<WakeLockLike | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    boxRef.current = box;
  }, [box]);

  const updateCourt = useCallback((fn: (c: Court) => Court) => {
    const next = fn(courtRef.current);
    courtRef.current = next;
    setCourt(next);
  }, []);

  /* ---------------- camera ---------------- */

  const stopStream = useCallback(() => {
    // Invalidate any getUserMedia request that is still pending.
    cameraRequestRef.current += 1;
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.getTracks().forEach((track) => track.stop());

    const video = videoRef.current;
    if (video) {
      video.pause();
      video.srcObject = null;
    }
  }, []);

  const releaseWake = useCallback(() => {
    wakeRef.current?.release().catch(() => {});
    wakeRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      stopStream();
      releaseWake();
      if (flashTimer.current) clearTimeout(flashTimer.current);
    };
  }, [stopStream, releaseWake]);

  const openCamera = useCallback(
    async (face: Facing) => {
      setError(null);
      setBusy(true);
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Camera access isn't available here. Open Arqos over HTTPS in a modern browser.");
        setBusy(false);
        return;
      }

      // Stop the previous camera and give this request its own identity. This
      // prevents a slow camera permission prompt from replacing a newer stream.
      stopStream();
      const requestId = ++cameraRequestRef.current;
      let pendingStream: MediaStream | null = null;
      let video: HTMLVideoElement | null = null;

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: face } },
            audio: false,
          });
        } catch {
          // Some Android browsers reject facingMode constraints even when a
          // camera is available. Retry with the browser's default camera.
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        pendingStream = stream;
        if (requestId !== cameraRequestRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        video = videoRef.current;
        if (!video) throw new Error("Video preview element is unavailable.");

        video.pause();
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;
        video.autoplay = true;

        // Wait for real camera dimensions before starting analysis. Calling
        // play() before metadata is ready can leave some mobile browsers black.
        await waitForVideoReady(video);
        if (requestId !== cameraRequestRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          if (streamRef.current === stream) streamRef.current = null;
          return;
        }
        if (!stream.getVideoTracks().some((track) => track.readyState === "live")) {
          throw new Error("The camera track ended before the preview became ready.");
        }

        await video.play();
        if (requestId !== cameraRequestRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          if (streamRef.current === stream) streamRef.current = null;
          return;
        }

        const w = video.videoWidth;
        const h = video.videoHeight;
        if (!w || !h) throw new Error("The camera started without reporting a usable video size.");

        setVsize({ w, h });
        const frameH = h / w;
        const fresh = defaultCourt(frameH);
        if (!rimManualRef.current) {
          courtRef.current = fresh;
          setCourt(fresh);
        }
        detectorRef.current = new ColorBallDetector(PROC_W, Math.round(PROC_W * frameH));
        setBallScanned(false);
        setBallScanStatus("Bring your basketball close to the camera. Keep the whole ball visible, then tap Scan basketball.");
        setFacing(face);
        setPhase((p) => (p === "setup" ? "calibrate" : p));
        setLineStatus("Tap Auto-detect, or tap the rim on screen to place it.");
      } catch (e) {
        if (requestId !== cameraRequestRef.current) {
          pendingStream?.getTracks().forEach((track) => track.stop());
          return;
        }
        pendingStream?.getTracks().forEach((track) => track.stop());
        if (streamRef.current === pendingStream) streamRef.current = null;
        if (video && video.srcObject === pendingStream) {
          video.pause();
          video.srcObject = null;
        }

        const err = e instanceof Error ? e : new Error(String(e));
        const name = err.name;
        const message =
          name === "NotAllowedError" || name === "SecurityError"
            ? "Camera permission is blocked. Allow camera access for this browser and check that Arqos is opened over HTTPS."
            : name === "NotFoundError" || name === "DevicesNotFoundError"
              ? "No camera was found on this device."
              : name === "NotReadableError" || name === "TrackStartError"
                ? "The browser found a camera but couldn't start it. Close other camera tabs or apps, then retry."
                : name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError"
                  ? "The selected camera does not support the requested mode. Try switching cameras."
                  : name === "AbortError"
                    ? "The camera startup was interrupted. Please try again."
                    : `Camera failed (${name || "unknown error"}): ${err.message || "No additional details"}`;
        setError(message);
      } finally {
        if (requestId === cameraRequestRef.current) setBusy(false);
      }
    },
    [stopStream],
  );

  // keep the video box fitted to the stage with the right aspect ratio
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !vsize) return;
    const calc = () => {
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      if (!cw || !ch) return;
      const s = Math.min(cw / vsize.w, ch / vsize.h);
      setBox({ w: Math.floor(vsize.w * s), h: Math.floor(vsize.h * s) });
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [vsize, phase]);

  /* ---------------- shot handling ---------------- */

  const flashShot = useCallback((s: LiveShot) => {
    const parts = [
      s.made ? "Made" : "Missed",
      s.zone !== "unknown" ? ZONE_LABEL[s.zone] : null,
      s.shotType !== "unknown" ? SHOT_TYPE_SHORT[s.shotType] : null,
    ].filter(Boolean);
    setFlash({ uid: s.uid, made: s.made, text: parts.join(" · ") });
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), 2600);
    if (navigator.vibrate) navigator.vibrate(s.made ? 30 : [15, 40, 15]);
  }, []);

  const pushShot = useCallback(
    (s: Omit<LiveShot, "uid">) => {
      const ls: LiveShot = { ...s, uid: ++uidRef.current };
      shotsRef.current = [...shotsRef.current, ls];
      setShots(shotsRef.current);
      flashShot(ls);
    },
    [flashShot],
  );

  const onEngineShot = useCallback(
    (d: DetectedShot) => {
      pushShot({
        made: d.made,
        zone: d.zone,
        shotType: d.shotType,
        distanceFt: d.distanceFt,
        dribbles: d.dribbles,
        releaseX: d.releaseX,
        releaseY: d.releaseY,
        takenAtMs: d.takenAtMs,
        confidence: d.confidence,
        source: "auto",
      });
    },
    [pushShot],
  );

  const addManual = (made: boolean) =>
    pushShot({
      made,
      zone: "unknown",
      shotType: "unknown",
      distanceFt: null,
      dribbles: 0,
      releaseX: null,
      releaseY: null,
      takenAtMs: Math.round(performance.now() - t0Ref.current),
      confidence: 1,
      source: "manual",
    });

  const undoLast = () => {
    shotsRef.current = shotsRef.current.slice(0, -1);
    setShots(shotsRef.current);
    setFlash(null);
  };

  const flipLast = () => {
    const list = shotsRef.current;
    if (list.length === 0) return;
    const last = { ...list[list.length - 1], made: !list[list.length - 1].made };
    shotsRef.current = [...list.slice(0, -1), last];
    setShots(shotsRef.current);
    flashShot(last);
  };

  /* ---------------- vision loops ---------------- */

  // main frame loop: ball tracking, engine, overlay
  useEffect(() => {
    if (!vsize || (phase !== "calibrate" && phase !== "live")) return;
    const W = PROC_W;
    const H = Math.round(W * (vsize.h / vsize.w));
    const proc = (procRef.current ??= document.createElement("canvas"));
    proc.width = W;
    proc.height = H;
    const pctx = proc.getContext("2d", { willReadFrequently: true });
    if (!pctx) return;
    if (!detectorRef.current || detectorRef.current.w !== W || detectorRef.current.h !== H) {
      detectorRef.current = new ColorBallDetector(W, H);
    }

    let raf = 0;
    let last = 0;
    let alive = true;

    const tick = () => {
      if (!alive) return;
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      if (now - last < 33) return;
      last = now;
      const video = videoRef.current;
      const cv = overlayRef.current;
      if (!video || video.readyState < 2 || !cv) return;

      pctx.drawImage(video, 0, 0, W, H);
      const img = pctx.getImageData(0, 0, W, H);
      lastImgRef.current = img;

      const c = courtRef.current;
      const eng = engineRef.current;
      const live = phaseRef.current === "live" && eng;
      const t = now - t0Ref.current;
      const isLive = phaseRef.current === "live" && !!eng;
      const hint = isLive && eng ? eng.predict(t) : null;

      // Do not run the motion detector during calibration: background motion,
      // camera auto-exposure and moving shadows can look like a ball and create
      // the unexplained bouncing green marker before a session starts.
      const cb = cocoBallRef.current;
      let ball: BallObs | null = null;
      if (isLive) {
        ball = cb && now - cb.at < 250 ? cb.obs : null;
        if (!ball) ball = detectorRef.current!.process(img, hint, c.rim.d);
        eng?.update(t, ball);
      }

      // Only show a ball trail during an active tracking session.
      const trail = trailRef.current;
      if (isLive && ball) trail.push({ x: ball.x, y: ball.y, t: now });
      if (!isLive) trail.length = 0;
      while (trail.length && now - trail[0].t > 700) trail.shift();
      if (ballSeenRef.current !== !!ball) {
        ballSeenRef.current = !!ball;
        setBallSeen(!!ball);
      }

      const b = boxRef.current;
      drawOverlay(cv, b.w, b.h, c, {
        phase: phaseRef.current,
        trail: isLive ? trail : [],
        ball: isLive ? ball : null,
        tracking: !!(isLive && eng?.tracking),
        showThreePoint: threePointEnabled,
        underRim: cameraPlacement === "under_rim",
      });
    };
    raf = requestAnimationFrame(tick);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [vsize, phase, threePointEnabled, cameraPlacement]);

  // AI loop: people (shooter position) + extra ball detections
  useEffect(() => {
    if (!vsize || (phase !== "calibrate" && phase !== "live")) return;
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAiStatus((s) => (s === "ready" ? s : "loading"));
    (async () => {
      const model = await loadCoco();
      if (!alive) return;
      if (!model) {
        setAiStatus("off");
        return;
      }
      setAiStatus("ready");
      const cv = (cocoCanvasRef.current ??= document.createElement("canvas"));
      cv.width = COCO_W;
      cv.height = Math.round(COCO_W * (vsize.h / vsize.w));
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      while (alive) {
        const v = videoRef.current;
        if (v && v.readyState >= 2) {
          ctx.drawImage(v, 0, 0, cv.width, cv.height);
          try {
            const preds = await model.detect(cv, 8, 0.3);
            const now = performance.now();
            const persons: PersonObs[] = [];
            let ballPred: { bbox: [number, number, number, number]; score: number } | null = null;
            for (const p of preds) {
              if (p.class === "person") {
                persons.push({
                  x: p.bbox[0] / COCO_W,
                  y: p.bbox[1] / COCO_W,
                  w: p.bbox[2] / COCO_W,
                  h: p.bbox[3] / COCO_W,
                });
              } else if (p.class === "sports ball" && (!ballPred || p.score > ballPred.score)) {
                ballPred = { bbox: p.bbox, score: p.score };
              }
            }
            engineRef.current?.pushPersons(now - t0Ref.current, persons);
            if (ballPred && phaseRef.current === "live") {
              const [x, y, w, h] = ballPred.bbox;
              cocoBallRef.current = {
                obs: {
                  x: (x + w / 2) / COCO_W,
                  y: (y + h / 2) / COCO_W,
                  r: (w + h) / 4 / COCO_W,
                  src: "ai",
                },
                at: now,
              };
            }
          } catch {
            /* skip frame */
          }
        }
        await new Promise((r) => setTimeout(r, 80));
      }
    })();
    return () => {
      alive = false;
    };
  }, [vsize, phase]);

  // session clock
  useEffect(() => {
    if (phase !== "live") return;
    const id = setInterval(() => {
      setElapsed(Math.round((performance.now() - t0Ref.current) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [phase]);

  /* ---------------- calibration ---------------- */

  const autoDetect = () => {
    const img = lastImgRef.current;
    if (!img) return;
    setLineStatus("Scanning the court…");
    setTimeout(() => {
      let rim = courtRef.current.rim;
      let rimFound = rimManualRef.current;
      if (cameraPlacement === "under_rim") {
        setThreePointEnabled(false);
        setLineChoiceRequired(true);
        setLineStatus("Under-rim view selected. Drag the virtual hoop marker to the ball's passage point. The floor's 3-point line is outside this view.");
        return;
      }
      if (!rimManualRef.current) {
        const found = findRim(img);
        if (found) {
          rim = found;
          rimFound = true;
        }
      }
      const fit = fitArc(computeRidges(img), rim);
      updateCourt(() => ({ rim, arc: fit.arc }));
      if (rimFound && fit.detected) {
        setThreePointEnabled(true);
        setLineChoiceRequired(false);
        setLineStatus("Hoop and 3-point line found. Fine-tune with the sliders if needed.");
      } else {
        setThreePointEnabled(false);
        setLineChoiceRequired(true);
        setLineStatus(rimFound
          ? "Hoop found, but Arqos couldn't confidently find the 3-point line. Choose a tracking mode below."
          : "Couldn't confidently find the hoop and 3-point line. Choose a fallback below or tap the hoop position on screen.");
      }
    }, 40);
  };

  // Automatically attempt hoop and painted 3-point-line calibration as soon
  // as the camera enters calibration; the user can still fine-tune manually.
  useEffect(() => {
    if (phase !== "calibrate") return;
    const timer = setTimeout(() => autoDetect(), 900);
    return () => clearTimeout(timer);
  }, [phase]);

  const scanBall = async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      setBallScanStatus("Camera is not ready yet. Wait a moment and try again.");
      return;
    }
    setBallScanStatus("Scanning… hold the basketball close to the camera and keep it fully visible.");
    try {
      const model = await loadCoco();
      if (!model) {
        setBallScanStatus("AI model couldn't load. Check your connection and try scanning again.");
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = COCO_W;
      canvas.height = Math.round(COCO_W * (vsize?.h ?? video.videoHeight) / (vsize?.w ?? video.videoWidth));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        setBallScanStatus("Couldn't access the camera frame. Please try again.");
        return;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      // Sample several frames rather than relying on one potentially blurred
      // frame. Use a lower confidence threshold because basketballs are often
      // missed by generic COCO models, especially when they fill much of view.
      let candidate: { class: string; score: number; bbox: number[] } | undefined;
      for (let attempt = 0; attempt < 4; attempt++) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const predictions = await model.detect(canvas, 15, 0.18);
        const found = predictions
          .filter((p) => p.class === "sports ball" && p.score >= 0.2)
          .filter((p) => Math.max(p.bbox[2] / canvas.width, p.bbox[3] / canvas.width) >= 0.07)
          .sort((a, b) => b.score - a.score)[0];
        if (found && (!candidate || found.score > candidate.score)) candidate = found;
        if (candidate && candidate.score >= 0.45) break;
        await new Promise((resolve) => setTimeout(resolve, 180));
      }
      if (!candidate) {
        setBallScanned(false);
        setBallScanStatus("The AI couldn't confidently identify the ball. Make sure the whole basketball is visible, then retry — or choose Continue without scan to proceed with manual confirmation.");
        return;
      }
      setBallScanned(true);
      setBallScanStatus("Ball detected in the camera view. This confirms visibility; it does not guarantee perfect shot detection.");
    } catch {
      setBallScanStatus("Scan failed. Keep the ball visible and try again.");
    }
  };

  const onPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phaseRef.current !== "calibrate") return;
    if (e.type === "pointermove" && e.buttons === 0) return;
    if (e.type === "pointerdown") e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const frameH = rect.height / rect.width;
    const x = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    const y = clamp((e.clientY - rect.top) / rect.width, 0, frameH);
    rimManualRef.current = true;
    updateCourt((c) => ({ ...c, rim: { ...c.rim, x, y } }));
  };

  const flipCamera = async () => {
    rimManualRef.current = false;
    await openCamera(facing === "environment" ? "user" : "environment");
  };

  const startLive = async () => {
    if (!vsize) return;
    const frameH = vsize.h / vsize.w;
    t0Ref.current = performance.now();
    startedAtRef.current = new Date();
    engineRef.current = new ShotEngine(courtRef.current, frameH, onEngineShot, {
      threePointEnabled,
      nearOnly: cameraPlacement === "under_rim",
      underRim: cameraPlacement === "under_rim",
    });
    shotsRef.current = [];
    setShots([]);
    setElapsed(0);
    setFlash(null);
    trailRef.current = [];
    setPhase("live");
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request(type: "screen"): Promise<WakeLockLike> };
      };
      wakeRef.current = (await nav.wakeLock?.request("screen")) ?? null;
    } catch {
      /* optional */
    }
  };

  const endSession = async () => {
    const list = shotsRef.current;
    if (list.length === 0) {
      stopStream();
      releaseWake();
      router.push("/");
      return;
    }
    setPhase("saving");
    setError(null);
    const started = startedAtRef.current;
    const ended = new Date();
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startedAt: started.toISOString(),
          endedAt: ended.toISOString(),
          localDate: localDateString(started),
          durationSec: Math.round((ended.getTime() - started.getTime()) / 1000),
          cameraFacing: facing,
          shots: list.map((s) => ({
            made: s.made,
            zone: s.zone,
            shotType: s.shotType,
            distanceFt: s.distanceFt,
            dribbles: s.dribbles,
            releaseX: s.releaseX,
            releaseY: s.releaseY,
            takenAtMs: s.takenAtMs,
            confidence: s.confidence,
            source: s.source,
          })),
        }),
      });
      if (!res.ok) throw new Error("save failed");
      const json = (await res.json()) as { id: number };
      stopStream();
      releaseWake();
      router.replace(`/summary/${json.id}`);
    } catch {
      setError("Couldn't save the session. Check your connection and tap End again.");
      setPhase("live");
    }
  };

  const close = () => {
    if (phase === "live" && shotsRef.current.length > 0) {
      if (!window.confirm("Discard this session? Your shots won't be saved.")) return;
    }
    stopStream();
    releaseWake();
    router.push("/");
  };

  /* ---------------- render ---------------- */

  const sum = useMemo(() => summarize(shots), [shots]);
  const mmss = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
  const inStage = phase === "calibrate" || phase === "live" || phase === "saving";

  return (
    <div className="fixed inset-0 flex flex-col bg-black text-white">
      {/* Stage */}
      <div
        ref={wrapRef}
        className={`relative flex min-h-0 flex-1 items-center justify-center overflow-hidden ${phase === "live" || phase === "saving" ? "absolute inset-0 z-0" : ""}`}
      >
        <div
          className="relative overflow-hidden bg-black"
          style={{ width: box.w, height: box.h, opacity: inStage ? 1 : 0 }}
        >
          <video ref={videoRef} playsInline muted autoPlay className="absolute inset-0 h-full w-full" />
          <canvas
            ref={overlayRef}
            className="absolute inset-0 h-full w-full"
            style={{ touchAction: "none" }}
            onPointerDown={onPointer}
            onPointerMove={onPointer}
          />
        </div>

        {/* Top bar */}
        {inStage && (
          <div className="safe-top absolute inset-x-0 top-0 z-10 flex items-start justify-between px-4">
            <button
              onClick={close}
              aria-label="Close"
              className="press glass-strong flex h-10 w-10 items-center justify-center rounded-full"
            >
              <CloseIcon size={18} />
            </button>

            <div className="flex flex-col items-center gap-2">
              {phase === "live" && (
                <div className="glass-strong flex items-center gap-2 rounded-full px-3.5 py-2 text-[13px] font-semibold tabular-nums">
                  <span className="rec-dot h-2.5 w-2.5 rounded-full bg-[#FF453A]" />
                  {mmss}
                </div>
              )}
              <div className="glass-strong flex items-center gap-2 rounded-full px-3 py-1.5 text-[11.5px] font-medium text-white/80">
                <span
                  className={`h-2 w-2 rounded-full ${ballSeen ? "bg-[#30D158]" : "bg-white/30"}`}
                />
                {ballSeen ? "Ball tracked" : "Looking for ball"}
                <span className="text-white/30">|</span>
                <span
                  className={
                    aiStatus === "ready"
                      ? "text-[#30D158]"
                      : aiStatus === "off"
                        ? "text-[#FF9F0A]"
                        : "text-white/60"
                  }
                >
                  {aiStatus === "ready" ? "AI on" : aiStatus === "off" ? "Colour only" : "AI loading"}
                </span>
              </div>
            </div>

            <button
              onClick={flipCamera}
              disabled={phase !== "calibrate" || busy}
              aria-label="Switch camera"
              className="press glass-strong flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-30"
            >
              <FlipCameraIcon />
            </button>
          </div>
        )}

        {/* Live HUD */}
        {phase === "live" && (
          <div className="pointer-events-none absolute inset-x-0 top-[104px] z-10 flex flex-col items-center gap-3 px-4">
            <div className="glass-strong flex items-center gap-5 rounded-[26px] px-6 py-3.5">
              <div className="text-center">
                <p className="text-[34px] font-semibold leading-none tabular-nums tracking-tight">
                  {sum.overall.makes}
                  <span className="text-white/40">/{sum.overall.attempts}</span>
                </p>
                <p className="eyebrow mt-1 !text-[10px]">Made</p>
              </div>
              <div className="h-9 w-px bg-white/15" />
              <div className="text-center">
                <p className="text-[34px] font-semibold leading-none tabular-nums tracking-tight">
                  {sum.overall.pct === null ? "—" : Math.round(sum.overall.pct)}
                  <span className="text-[16px] text-white/40">%</span>
                </p>
                <p className="eyebrow mt-1 !text-[10px]">FG</p>
              </div>
              <div className="h-9 w-px bg-white/15" />
              <div className="text-center text-[12px] leading-tight text-white/70">
                <p>
                  <span className="text-white/40">Near </span>
                  {sum.near.makes}/{sum.near.attempts}
                </p>
                <p>
                  <span className="text-white/40">3PT </span>
                  {sum.three.makes}/{sum.three.attempts}
                </p>
              </div>
            </div>

            {flash && (
              <div
                key={flash.uid}
                className="pop-in flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-semibold"
                style={{
                  background: flash.made ? "rgba(48,209,88,0.92)" : "rgba(255,69,58,0.92)",
                  color: "#000",
                }}
              >
                {flash.made ? <CheckIcon size={16} /> : <CloseIcon size={14} />}
                {flash.text}
              </div>
            )}
          </div>
        )}

        {/* Setup */}
        {phase === "setup" && (
          <div className="safe-top safe-bottom absolute inset-0 z-20 flex flex-col overflow-y-auto bg-black px-6">
            <div className="flex justify-end pt-1">
              <button
                onClick={close}
                aria-label="Close"
                className="press flex h-10 w-10 items-center justify-center rounded-full bg-white/10"
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-6">
              <p className="eyebrow">New session</p>
              <h1 className="mt-2 text-[38px] font-bold leading-[1.05] tracking-tight">
                Point. Shoot.
                <br />
                We&apos;ll count.
              </h1>
              <p className="mt-3 text-[15px] leading-snug text-white/55">
                Arqos watches the hoop through your camera and automatically logs every make and miss,
                where you shot from and what kind of shot it was.
              </p>

              <ol className="mt-7 space-y-3 text-[14px] text-white/75">
                {[
                  cameraPlacement === "under_rim"
                    ? "Mount your phone safely beneath the basket, pointing upward. The rim can stay outside the frame; align a virtual hoop marker with the ball's path."
                    : "Prop your phone so the rim and floor are visible. A side or diagonal court view works best for 3-point detection.",
                  "Arqos will try to detect the hoop and 3-point line. If line detection fails, choose close-range-only tracking or manually map the line.",
                  "Start tracking and shoot. Fix any mistake with the Flip and Undo buttons.",
                ].map((t, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-[12px] font-semibold">
                      {i + 1}
                    </span>
                    <span className="leading-snug">{t}</span>
                  </li>
                ))}
              </ol>

              <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.05] p-3">
                <p className="text-[13px] font-semibold">Camera placement</p>
                <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-white/[0.08] p-1">
                  {(["standard", "under_rim"] as const).map((mode) => (
                    <button key={mode} onClick={() => setCameraPlacement(mode)}
                      className={`press rounded-lg px-2 py-2.5 text-[12px] font-semibold ${cameraPlacement === mode ? "bg-white text-black" : "text-white/65"}`}>
                      {mode === "standard" ? "Rim in view" : "Under the rim"}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[11px] leading-snug text-white/45">
                  {cameraPlacement === "under_rim"
                    ? "The rim can stay outside the frame. Arqos uses a virtual hoop marker. 3PT distance cannot be measured from an upward-only view."
                    : "Keep the hoop and court floor visible for automatic or manual 3-point calibration."}
                </p>
              </div>

              <div className="mt-8 grid grid-cols-2 gap-1 rounded-2xl bg-white/[0.08] p-1">
                {(["environment", "user"] as Facing[]).map((f) => (
                  <button
                    key={f}
                    onClick={() => setFacing(f)}
                    className={`press rounded-xl py-2.5 text-[14px] font-semibold ${
                      facing === f ? "bg-white text-black" : "text-white/70"
                    }`}
                  >
                    {f === "environment" ? "Back camera" : "Front camera"}
                  </button>
                ))}
              </div>

              {error && (
                <p className="mt-4 rounded-2xl bg-[#FF453A]/15 px-4 py-3 text-[13.5px] text-[#FF6961]">{error}</p>
              )}

              <button
                onClick={() => openCamera(facing)}
                disabled={busy}
                className="press mt-5 rounded-full bg-white py-4 text-[16px] font-semibold text-black disabled:opacity-60"
              >
                {busy ? "Opening camera…" : "Open camera"}
              </button>
              <p className="mt-3 text-center text-[12px] text-white/35">
                Video is analysed on your device and never uploaded.
              </p>
            </div>
          </div>
        )}

        {phase === "saving" && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-black/70 backdrop-blur-md">
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/20 border-t-white" />
            <p className="text-[15px] font-medium text-white/80">Crunching your workout…</p>
          </div>
        )}
      </div>

      {/* Calibration panel */}
      {phase === "calibrate" && (
        <div className="glass-strong safe-bottom z-20 rounded-t-[30px] px-5 pt-5">
          <div className="mx-auto max-w-md">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[17px] font-semibold tracking-tight">Find the hoop & 3-point line</p>
                <p className="mt-1 text-[12.5px] leading-snug text-white/55">{lineStatus}</p>
              </div>
              <button
                onClick={autoDetect}
                className="press shrink-0 rounded-full bg-white/12 px-4 py-2 text-[13px] font-semibold"
                style={{ background: "rgba(255,255,255,0.14)" }}
              >
                Auto-detect
              </button>
            </div>

            <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5">
              <p className="text-[13px] font-semibold">Scan your basketball</p>
              <p className="mt-1 text-[12px] leading-snug text-white/55">Bring the ball close to the camera, about an arm’s length away. Keep the entire ball in view so Arqos can identify its shape and basketball class, regardless of colour.</p>
              <p className={`mt-2 text-[12px] ${ballScanned ? "text-[#30D158]" : "text-white/55"}`}>{ballScanStatus}</p>
              <div className="mt-3 flex gap-2">
                <button onClick={scanBall} className="press flex-1 rounded-full bg-white/15 py-2.5 text-[13px] font-semibold"> {ballScanned ? "Scan again" : "Scan basketball"} </button>
                {ballScanned && <span className="flex items-center rounded-full bg-[#30D158]/15 px-3 text-[12px] font-semibold text-[#30D158]">Detected</span>}
              </div>
            </div>
            {lineChoiceRequired && (
              <div className="mt-4 rounded-2xl border border-[#0A84FF]/30 bg-[#0A84FF]/10 p-3.5">
                <p className="text-[13px] font-semibold">3-point line not detected</p>
                <p className="mt-1 text-[12px] leading-snug text-white/60">
                  {cameraPlacement === "under_rim"
                    ? "The floor line is outside this camera view. Choose ball + hoop tracking, or switch to a court-facing view to map the 3-point line manually."
                    : "Continue with close-range tracking only, or manually align the 3-point arc using the sliders."}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button onClick={() => {
                    setThreePointEnabled(false);
                    setLineChoiceRequired(false);
                    setLineStatus("Ball + hoop tracking enabled. 3PT tracking is off; close-range tracking remains available.");
                  }} className="press rounded-xl bg-white/15 px-3 py-3 text-[12px] font-semibold">Ball + hoop only</button>
                  <button onClick={() => {
                    if (cameraPlacement === "under_rim") {
                      setCameraPlacement("standard");
                      setLineStatus("Switch to a side or diagonal court view, then align the 3-point arc with the sliders.");
                    }
                    setThreePointEnabled(true);
                    setLineChoiceRequired(false);
                  }} className="press rounded-xl bg-[#0A84FF] px-3 py-3 text-[12px] font-semibold text-white">Manually map 3PT</button>
                </div>
                <p className="mt-2 text-[10.5px] leading-snug text-white/45">Ball + hoop only disables 3-point classification but retains close-range tracking. Manual mapping requires the court floor to be visible.</p>
              </div>
            )}
            <div className="mt-4 grid grid-cols-1 gap-3.5">
              <Slider
                label="Rim height"
                min={0}
                max={vsize ? vsize.h / vsize.w : 1}
                step={0.005}
                value={court.rim.y}
                onChange={(v) => updateCourt((c) => ({ ...c, rim: { ...c.rim, y: v } }))}
              />
              <Slider
                label="Rim size"
                min={0.015}
                max={0.14}
                step={0.001}
                value={court.rim.d}
                onChange={(v) => updateCourt((c) => ({ ...c, rim: { ...c.rim, d: v } }))}
              />
              <Slider
                label="Line width"
                min={0.15}
                max={3}
                step={0.01}
                value={court.arc.a}
                onChange={(v) => {
                  setThreePointEnabled(true);
                  updateCourt((c) => ({ ...c, arc: { ...c.arc, a: v } }));
                }}
              />
              <Slider
                label="Line depth"
                min={0.06}
                max={0.92}
                step={0.01}
                value={court.arc.e}
                onChange={(v) => {
                  setThreePointEnabled(true);
                  updateCourt((c) => ({ ...c, arc: { ...c.arc, e: v } }));
                }}
              />
            </div>

            <div className="mt-4 flex items-center gap-3">
              <button
                onClick={() => {
                  setThreePointEnabled(true);
                  updateCourt((c) => ({
                    ...c,
                    arc: { ...c.arc, side: c.arc.side === "lower" ? "upper" : "lower" },
                  }));
                }}
                className="press rounded-full bg-white/10 px-4 py-3 text-[13px] font-semibold"
              >
                Flip arc
              </button>
              <button
                onClick={startLive}
                className="press flex-1 rounded-full bg-[#30D158] py-3.5 text-[16px] font-semibold text-black"
              >
                Start tracking
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live controls */}
      {(phase === "live" || phase === "saving") && (
        <div className="glass-strong safe-bottom absolute inset-x-0 bottom-0 z-20 rounded-t-[30px] bg-black/45 px-5 pt-4 backdrop-blur-xl">
          <div className="mx-auto max-w-md">
            {error && <p className="mb-3 text-center text-[13px] text-[#FF6961]">{error}</p>}
            <div className="grid grid-cols-4 gap-2.5">
              <CtrlBtn label="Undo" onClick={undoLast} disabled={shots.length === 0} />
              <CtrlBtn label="Flip last" onClick={flipLast} disabled={shots.length === 0} />
              <CtrlBtn label="+ Make" tone="good" onClick={() => addManual(true)} />
              <CtrlBtn label="+ Miss" tone="bad" onClick={() => addManual(false)} />
            </div>
            <button
              onClick={endSession}
              disabled={phase === "saving"}
              className="press mt-3 w-full rounded-full bg-white py-3.5 text-[16px] font-semibold text-black disabled:opacity-50"
            >
              End session
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex items-center gap-4">
      <span className="w-[78px] shrink-0 text-[12.5px] font-medium text-white/65">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={clamp(value, min, max)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="flex-1"
      />
    </label>
  );
}

function CtrlBtn({
  label,
  onClick,
  disabled,
  tone,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "good" | "bad";
}) {
  const color = tone === "good" ? "#30D158" : tone === "bad" ? "#FF453A" : "#ffffff";
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="press rounded-2xl py-3 text-[13px] font-semibold disabled:opacity-30"
      style={{ background: tone ? `${color}22` : "rgba(255,255,255,0.1)", color }}
    >
      {label}
    </button>
  );
}
