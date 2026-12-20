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

function drawOverlay(
  cv: HTMLCanvasElement,
  bw: number,
  bh: number,
  court: Court,
  opts: { phase: Phase; trail: TrailPt[]; ball: BallObs | null; tracking: boolean },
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
  if (opts.phase === "live") {
  const g = arcGeometry(court);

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

  // rim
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

  }

  // Do not show moving false-positive markers during setup/calibration.
  const { trail, ball } = opts;
  if (opts.phase !== "live") return;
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
  const [lineStatus, setLineStatus] = useState("Finding the hoop automatically…");
  const [courtDetected, setCourtDetected] = useState(false);
  const [scanningCourt, setScanningCourt] = useState(false);
  const [aiStatus, setAiStatus] = useState<"idle" | "loading" | "ready" | "off">("idle");
  const [shots, setShots] = useState<LiveShot[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [ballSeen, setBallSeen] = useState(false);
  const [ballScanned, setBallScanned] = useState(false);
  const [ballScanStatus, setBallScanStatus] = useState("Looking for a basketball automatically. Keep it in view; your hand may cover part of it.");
  const [flash, setFlash] = useState<{ uid: number; made: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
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
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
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
      stopStream();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: face },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;
        const v = videoRef.current;
        if (!v) return;
        v.srcObject = stream;
        v.muted = true;
        await v.play();
        const w = v.videoWidth || 1280;
        const h = v.videoHeight || 720;
        setVsize({ w, h });
        const frameH = h / w;
        const fresh = defaultCourt(frameH);
        courtRef.current = fresh;
        setCourt(fresh);
        setCourtDetected(false);
        detectorRef.current = new ColorBallDetector(PROC_W, Math.round(PROC_W * frameH));
        setBallScanned(false);
        setBallScanStatus("Looking for a basketball automatically. Keep it in view; your hand may cover part of it.");
        setFacing(face);
        setPhase((p) => (p === "setup" ? "calibrate" : p));
        setLineStatus("Finding the hoop and three-point line automatically. Keep both in view.");
      } catch (e) {
        const name = e instanceof Error ? e.name : "";
        setError(
          name === "NotAllowedError"
            ? "Camera permission was denied. Allow camera access in your browser settings and try again."
            : name === "NotFoundError"
              ? "No camera was found on this device."
              : "Couldn't start the camera. Make sure no other app is using it.",
        );
      } finally {
        setBusy(false);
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
      const hint = live ? eng.predict(t) : null;

      const cb = cocoBallRef.current;
      // Prefer the semantic sports-ball detection when fresh; the motion-based
      // detector is the colour-agnostic high-frequency fallback between AI frames.
      // Only semantic AI sports-ball detections may enter the shot engine.
      // Motion blobs are not proof of a basketball and caused phantom attempts.
      const ball = cb && now - cb.at < 180 ? cb.obs : null;
      if (live) eng.update(t, ball);

      // trail
      const trail = trailRef.current;
      if (ball) trail.push({ x: ball.x, y: ball.y, t: now });
      while (trail.length && now - trail[0].t > 700) trail.shift();
      if (ballSeenRef.current !== !!ball) {
        ballSeenRef.current = !!ball;
        setBallSeen(!!ball);
      }

      const b = boxRef.current;
      drawOverlay(cv, b.w, b.h, c, {
        phase: phaseRef.current,
        trail,
        ball,
        tracking: !!(live && eng.tracking),
      });
    };
    raf = requestAnimationFrame(tick);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [vsize, phase]);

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
      // A short rolling history allows partially occluded basketballs to be
      // confirmed across frames instead of requiring a perfect single-frame view.
      const setupBallHistory: { x: number; y: number; w: number; h: number; at: number }[] = [];
      while (alive) {
        const v = videoRef.current;
        if (v && v.readyState >= 2) {
          ctx.drawImage(v, 0, 0, cv.width, cv.height);
          try {
            const preds = await model.detect(cv, 8, 0.3);
            const now = performance.now();
            const persons: PersonObs[] = [];
            let ballPred: { bbox: [number, number, number, number]; score: number } | null = null;
            let setupBallPred: { bbox: [number, number, number, number]; score: number } | null = null;
            for (const p of preds) {
              if (p.class === "person") {
                persons.push({
                  x: p.bbox[0] / COCO_W,
                  y: p.bbox[1] / COCO_W,
                  w: p.bbox[2] / COCO_W,
                  h: p.bbox[3] / COCO_W,
                });
              } else if (p.class === "sports ball") {
                const ratio = p.bbox[2] / Math.max(1, p.bbox[3]);
                const size = Math.max(p.bbox[2], p.bbox[3]) / COCO_W;
                // Setup accepts lower-confidence, partially occluded ball detections.
                if (p.score >= 0.35 && ratio >= 0.45 && ratio <= 2.0 &&
                  size >= 0.08 && size <= 0.78 &&
                  (!setupBallPred || p.score > setupBallPred.score)) {
                  setupBallPred = { bbox: p.bbox, score: p.score };
                }
                // Keep the stricter threshold for live shot events.
                if (p.score >= 0.55 && ratio >= 0.62 && ratio <= 1.6 &&
                  (!ballPred || p.score > ballPred.score)) {
                  ballPred = { bbox: p.bbox, score: p.score };
                }
              }
            }
            engineRef.current?.pushPersons(now - t0Ref.current, persons);
            if (phaseRef.current === "calibrate" && !ballScanned) {
              if (setupBallPred) {
                const [sx, sy, sw, sh] = setupBallPred.bbox;
                setupBallHistory.push({
                  x: (sx + sw / 2) / COCO_W,
                  y: (sy + sh / 2) / COCO_W,
                  w: sw / COCO_W,
                  h: sh / COCO_W,
                  at: now,
                });
              }
              while (setupBallHistory.length && now - setupBallHistory[0].at > 1600) {
                setupBallHistory.shift();
              }
              const latest = setupBallHistory[setupBallHistory.length - 1];
              const consistent = latest
                ? setupBallHistory.filter((b) =>
                    Math.hypot(b.x - latest.x, b.y - latest.y) < 0.18 &&
                    Math.abs(b.w - latest.w) < 0.16 &&
                    Math.abs(b.h - latest.h) < 0.16,
                  )
                : [];
              if (consistent.length >= 4) {
                setBallScanned(true);
                setBallScanStatus("Basketball detected automatically. Partial hand coverage is okay. Move to your shooting position and keep the hoop in view.");
              } else if (!ballScanned && setupBallHistory.length > 0) {
                setBallScanStatus("Basketball candidate found — keep it in view for a moment. Partial hand coverage is okay.");
              }
            }
            if (ballPred) {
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

  const autoDetect = async () => {
    const video = videoRef.current;
    if (scanningCourt) return;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      setCourtDetected(false);
      setLineStatus("Camera is not ready yet. Wait for the live picture, then scan again.");
      return;
    }

    setScanningCourt(true);
    setCourtDetected(false);
    setLineStatus("AI is checking the hoop, court and three-point area…");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = PROC_W;
      canvas.height = Math.max(1, Math.round(PROC_W * video.videoHeight / video.videoWidth));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Could not prepare the camera frame.");

      type Candidate = { className: string; confidence: number; x: number; y: number; w: number; h: number };
      const frameResults: Candidate[][] = [];
      let finalFrame: ImageData | null = null;

      // Three independent stills reduce one-frame false positives without
      // continuously uploading the live video stream.
      for (let i = 0; i < 3; i++) {
        if (video.readyState < 2) throw new Error("Camera feed was interrupted. Reopen the camera and retry.");
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        finalFrame = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const jpeg = canvas.toDataURL("image/jpeg", 0.72).split(",")[1];
        if (!jpeg) throw new Error("Could not capture a camera frame.");

        const response = await fetch("/api/vision/court", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image: jpeg, width: canvas.width, height: canvas.height }),
        });
        const payload = (await response.json()) as { error?: string; predictions?: Candidate[] };
        if (!response.ok) throw new Error(payload.error || "Court AI could not analyse the camera.");
        frameResults.push(Array.isArray(payload.predictions) ? payload.predictions : []);
        setLineStatus(`AI court scan: checking frame ${i + 1}/3…`);
        if (i < 2) await new Promise((resolve) => setTimeout(resolve, 300));
      }

      const best = (predictions: Candidate[], test: (name: string) => boolean) =>
        predictions
          .filter((p) => test(p.className.toLowerCase().replace(/[^a-z0-9]/g, "")))
          .sort((a, b) => b.confidence - a.confidence)[0] ?? null;

      const hoops = frameResults.map((items) =>
        best(items, (name) => name.includes("hoop") || name.includes("rim")),
      ).filter((p): p is Candidate => !!p);
      const courts = frameResults.map((items) =>
        best(items, (name) => name.includes("court") && !name.includes("3pt")),
      ).filter((p): p is Candidate => !!p);
      const threePointAreas = frameResults.map((items) =>
        best(items, (name) =>
          name.includes("3ptarea") ||
          name.includes("threepointline") ||
          name.includes("threepointarea") ||
          name.includes("3pointline") ||
          name.includes("3pointarea"),
        ),
      ).filter((p): p is Candidate => !!p);

      if (hoops.length < 2 || courts.length < 2) {
        setLineStatus(
          hoops.length < 2
            ? "AI could not confirm a basketball hoop in the camera view. Keep the actual hoop visible, steady the phone and scan again."
            : "AI could not confirm the basketball court. Include more of the playing surface and court markings, then scan again.",
        );
        return;
      }

      const median = (values: number[]) => {
        const sorted = [...values].sort((a, b) => a - b);
        return sorted[Math.floor(sorted.length / 2)];
      };
      const rim = {
        x: median(hoops.map((p) => p.x)),
        y: median(hoops.map((p) => p.y)),
        d: median(hoops.map((p) => Math.max(p.w, p.h) * 0.72)),
      };
      const stableHoops = hoops.filter((p) =>
        Math.hypot(p.x - rim.x, p.y - rim.y) <= Math.max(0.025, rim.d * 0.55),
      );
      if (stableHoops.length < 2 || rim.d < 0.008 || rim.d > 0.35) {
        setLineStatus("AI saw a possible hoop, but its position was not stable across frames. Hold the camera steady and scan again.");
        return;
      }

      const fit = finalFrame ? fitArc(computeRidges(finalFrame), rim) : null;
      const arc = fit?.detected ? fit.arc : courtRef.current.arc;
      updateCourt(() => ({ rim, arc }));
      setCourtDetected(true);

      if (threePointAreas.length >= 2 && fit?.detected) {
        setLineStatus("AI confirmed the hoop and court, and found the three-point area. Check the overlay before starting.");
      } else if (fit?.detected) {
        setLineStatus("AI confirmed the hoop and court. The three-point line was estimated from the camera image; its distance reading may need checking.");
      } else {
        setLineStatus("AI confirmed the hoop and court, but could not verify the three-point line. Shot tracking can start, but 3PT distance classification may be inaccurate.");
      }
    } catch (e) {
      setCourtDetected(false);
      setLineStatus(e instanceof Error ? e.message : "Court AI scan failed. Check the connection and try again.");
    } finally {
      setScanningCourt(false);
    }
  };

  // Detect the real hoop automatically; never use the default rim to log shots.
  useEffect(() => {
    if (phase !== "calibrate") return;
    const timer = setTimeout(() => autoDetect(), 900);
    return () => clearTimeout(timer);
  }, [phase]);


  const flipCamera = async () => {
    await openCamera(facing === "environment" ? "user" : "environment");
  };

  const startLive = async () => {
    if (!vsize || !ballScanned || !courtDetected) return;
    const frameH = vsize.h / vsize.w;
    // Discard any ball seen during close-up setup scanning before the session.
    cocoBallRef.current = null;
    trailRef.current = [];
    t0Ref.current = performance.now();
    startedAtRef.current = new Date();
    engineRef.current = new ShotEngine(courtRef.current, frameH, onEngineShot);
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
      <div ref={wrapRef} className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <div
          className="relative overflow-hidden bg-black"
          style={{ width: box.w, height: box.h, opacity: inStage ? 1 : 0 }}
        >
          <video ref={videoRef} playsInline muted autoPlay className="absolute inset-0 h-full w-full" />
          <canvas
            ref={overlayRef}
            className="absolute inset-0 h-full w-full"
            style={{ pointerEvents: "none" }}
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
                  "Prop your phone up with the hoop and as much of the court as possible in frame. The AI needs to see the hoop during setup.",
                  "Pick a camera and allow access. We'll find the hoop and the 3-point line for you.",
                  "Start tracking and shoot. Arqos will automatically record detected attempts.",
                ].map((t, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-[12px] font-semibold">
                      {i + 1}
                    </span>
                    <span className="leading-snug">{t}</span>
                  </li>
                ))}
              </ol>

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
                Live shot tracking runs on your device. To scan the court, Arqos sends three still camera frames to its AI provider for analysis.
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
                <p className="text-[17px] font-semibold tracking-tight">Automatic court detection</p>
                <p className="mt-1 text-[12.5px] leading-snug text-white/55">{lineStatus}</p>
                <p className="mt-1 text-[11px] leading-snug text-white/35">Court scan sends three still frames to the AI provider; live shot tracking stays on this device.</p>
              </div>
              <button
                onClick={autoDetect}
                disabled={scanningCourt}
                className="press shrink-0 rounded-full bg-white/12 px-4 py-2 text-[13px] font-semibold disabled:opacity-50"
                style={{ background: "rgba(255,255,255,0.14)" }}
              >
                {scanningCourt ? "Scanning…" : "Scan court"}
              </button>
            </div>

            <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5">
              <p className="text-[13px] font-semibold">Add your basketball</p>
              <p className="mt-1 text-[12px] leading-snug text-white/55">No button needed. Arqos continuously searches for the basketball in the camera view. You can hold it normally — your hand may cover part of the ball.</p>
              <p className={`mt-2 text-[12px] ${ballScanned ? "text-[#30D158]" : "text-white/55"}`}>{ballScanStatus}</p>
              <div className="mt-3 flex items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${ballScanned ? "bg-[#30D158]" : "animate-pulse bg-white/50"}`} />
                <span className={`text-[12px] font-semibold ${ballScanned ? "text-[#30D158]" : "text-white/55"}`}>{ballScanned ? "Basketball verified" : "Auto-scanning"}</span>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-3">
              <button
                onClick={startLive}
                disabled={!ballScanned || !courtDetected}
                className="press flex-1 rounded-full bg-[#30D158] py-3.5 text-[16px] font-semibold text-black disabled:opacity-35"
              >
                {!courtDetected ? "Detect hoop first" : ballScanned ? "Start tracking" : "Finding basketball…"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live controls */}
      {(phase === "live" || phase === "saving") && (
        <div className="glass-strong safe-bottom z-20 rounded-t-[30px] px-5 pt-4">
          <div className="mx-auto max-w-md">
            {error && <p className="mb-3 text-center text-[13px] text-[#FF6961]">{error}</p>}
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
