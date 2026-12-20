import type { ShotType, Zone } from "../types";
import {
  NEAR_BASKET_FT,
  THREE_PT_FT,
  arcGeometry,
  floorDistance,
  type BallObs,
  type Court,
  type PersonObs,
} from "./geometry";

/**
 * Turns a stream of (time, ball position) observations into shot events.
 *
 *  - ARM    : the ball arrives near the rim after a flight (or a rise).
 *  - MADE   : the ball crosses the rim plane downward inside the rim opening
 *             (also handles the net briefly hiding the ball).
 *  - MISS   : the ball reached rim height around the hoop and left again
 *             without passing through it.
 *  - CONTEXT: release point, shooter feet (person detector) -> distance and
 *             zone from the projected court, dribbles before the release ->
 *             shot type.
 */

export interface DetectedShot {
  made: boolean;
  zone: Zone;
  shotType: ShotType;
  distanceFt: number;
  dribbles: number;
  releaseX: number;
  releaseY: number;
  takenAtMs: number;
  confidence: number;
}

interface Sample {
  t: number;
  x: number;
  y: number;
  r: number;
}

interface PersonSnap {
  t: number;
  list: PersonObs[];
}

interface Attempt {
  startT: number;
  lastInZoneT: number;
  reached: boolean;
}

const ZONE_IN = 3.4; // x rim diameters: ball this close arms an attempt
const ZONE_OUT = 4.4; // x rim diameters: ball further than this has "left"

function median(v: number[]): number {
  if (v.length === 0) return 0;
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export class ShotEngine {
  private track: Sample[] = [];
  private persons: PersonSnap[] = [];
  private attempt: Attempt | null = null;
  private cooldownUntil = 0;
  private lastResolveT = -1e9;

  constructor(
    private court: Court,
    private frameH: number,
    private onShot: (s: DetectedShot) => void,
    private options: { threePointEnabled?: boolean; nearOnly?: boolean; underRim?: boolean } = {},
  ) {}

  setCourt(c: Court) {
    this.court = c;
  }

  get tracking() {
    return this.attempt !== null;
  }

  pushPersons(t: number, list: PersonObs[]) {
    this.persons.push({ t, list });
    while (this.persons.length && t - this.persons[0].t > 5000) this.persons.shift();
  }

  predict(t: number): { x: number; y: number } | null {
    const n = this.track.length;
    if (n === 0) return null;
    const l = this.track[n - 1];
    if (t - l.t > 500) return null;
    const p = this.track[n - 2];
    if (!p || l.t - p.t > 200 || l.t === p.t) return { x: l.x, y: l.y };
    const k = (t - l.t) / (l.t - p.t);
    return { x: l.x + (l.x - p.x) * k, y: l.y + (l.y - p.y) * k };
  }

  update(t: number, ball: BallObs | null) {
    const { rim } = this.court;
    const D = rim.d;

    let cur: Sample | null = null;
    if (ball) {
      cur = { t, x: ball.x, y: ball.y, r: ball.r };
      const last = this.track[this.track.length - 1];
      // COCO-SSD observations are reused for a short interval between model
      // runs. Do not treat the same stale box as multiple independent frames.
      if (!last || Math.hypot(cur.x - last.x, cur.y - last.y) > 0.0015) {
        this.track.push(cur);
      }
      while (this.track.length && t - this.track[0].t > 7000) this.track.shift();
    }

    if (!this.attempt && cur && t >= this.cooldownUntil) this.tryArm(cur);

    const at = this.attempt;
    if (!at) return;

    if (cur) {
      const n = this.track.length;
      const prev = n >= 2 ? this.track[n - 2] : null;
      const dist = Math.hypot(cur.x - rim.x, cur.y - rim.y);
      if (dist < ZONE_OUT * D) at.lastInZoneT = t;
      // A ball merely passing through the same image height far from the
      // hoop is not evidence of a rim attempt.
      if (dist <= 2.2 * D && cur.y <= rim.y + 1.2 * D) {
        at.reached = true;
      }

      // downward crossing of the rim plane
      if (
        prev &&
        (this.options.underRim
          ? prev.y > rim.y && cur.y <= rim.y
          : prev.y < rim.y && cur.y >= rim.y)
      ) {
        const gap = cur.t - prev.t;
        const prevOffset = Math.abs(prev.x - rim.x);
        const maxGap = prevOffset < 3.5 * D ? 1100 : 450;
        if (gap <= maxGap) {
          const f = (rim.y - prev.y) / (cur.y - prev.y);
          const xc = prev.x + f * (cur.x - prev.x);
          const rc = prev.r + f * (cur.r - prev.r);
          const gapped = gap > 180;
          const tol = (gapped ? 0.62 : 0.5) * D;
          const ratio = (2 * rc) / D;
          if (Math.abs(xc - rim.x) <= tol && ratio >= 0.22 && ratio <= 1.15) {
            this.finalize(t, true, gapped ? 0.68 : 0.92);
            return;
          }
        }
      }
    }

    if (t - at.lastInZoneT > 900 || t - at.startT > 4200) {
      this.finalize(t, false, 0.72);
    }
  }

  /* -------------------------------------------------------------- */

  private tryArm(cur: Sample) {
    const { rim } = this.court;
    const D = rim.d;
    const dist = Math.hypot(cur.x - rim.x, cur.y - rim.y);
    if (dist > ZONE_IN * D) return;
    if (cur.y > rim.y + 2.4 * D) return;

    const look = this.track.filter((s) => cur.t - s.t <= 1500);
    if (look.length < 3) return;
    const first = look[0];
    const last = look[look.length - 1];
    const farBefore = look.some(
      (s) => Math.hypot(s.x - rim.x, s.y - rim.y) > 4.5 * D,
    );
    const approach = Math.hypot(first.x - rim.x, first.y - rim.y) -
      Math.hypot(last.x - rim.x, last.y - rim.y);
    const highest = Math.min(...look.map((s) => s.y));
    const lowest = Math.max(...look.map((s) => s.y));
    const rose = lowest - highest >= 0.65 * D;

    // Require a coherent, multi-observation flight toward and upward through
    // the hoop area. A single moving blob near the rim must not create a shot.
    if (!farBefore || approach < 0.45 * D || !rose) return;

    this.attempt = { startT: cur.t, lastInZoneT: cur.t, reached: false };
  }

  private finalize(t: number, made: boolean, confidence: number) {
    const at = this.attempt;
    this.attempt = null;
    if (!at) return;
    const attemptSamples = this.track.filter((s) => s.t >= at.startT - 1200 && s.t <= t);
    if (attemptSamples.length < 3 || (!made && !at.reached)) {
      this.cooldownUntil = t + 400;
      return;
    }
    // build first: dribble counting needs the PREVIOUS shot's resolve time
    const shot = this.buildShot(at, t, made, confidence);
    this.lastResolveT = t;
    this.cooldownUntil = t + (made ? 1900 : 1200);
    this.onShot(shot);
  }

  private personAt(
    t: number,
    x: number,
    y: number,
  ): PersonObs | null {
    let snap: PersonSnap | null = null;
    let bestDt = 650;
    for (const s of this.persons) {
      const dt = Math.abs(s.t - t);
      if (dt < bestDt) {
        bestDt = dt;
        snap = s;
      }
    }
    if (!snap) return null;
    let best: PersonObs | null = null;
    let bestD = Infinity;
    for (const p of snap.list) {
      const left = p.x - 0.5 * p.w;
      const right = p.x + 1.5 * p.w;
      const top = p.y - 0.25 * p.h;
      const bottom = p.y + p.h;
      const dx = x < left ? left - x : x > right ? x - right : 0;
      const dy = y < top ? top - y : y > bottom ? y - bottom : 0;
      const d = Math.hypot(dx, dy);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best && bestD <= 0.6 * best.h ? best : null;
  }

  /**
   * Estimate the shooter's pre-release movement from person detections.
   * This deliberately uses conservative thresholds: COCO boxes are not pose
   * landmarks, so subtle handles and footwork must not be guessed.
   */
  private movementBefore(
    releaseT: number,
    anchor: PersonObs | null,
    rim: { x: number; y: number; d: number },
  ): { away: number; lateral: number; speed: number } {
    if (!anchor) return { away: 0, lateral: 0, speed: 0 };
    const endX = anchor.x + anchor.w / 2;
    const endY = anchor.y + anchor.h;
    const samples: { t: number; x: number; y: number }[] = [];
    for (const snap of this.persons) {
      if (snap.t < releaseT - 1200 || snap.t > releaseT + 80) continue;
      let best: PersonObs | null = null;
      let bestD = Infinity;
      for (const p of snap.list) {
        const cx = p.x + p.w / 2;
        const cy = p.y + p.h;
        const d = Math.hypot(cx - endX, cy - endY);
        if (d < bestD) { bestD = d; best = p; }
      }
      if (best && bestD < 0.12) {
        samples.push({ t: snap.t, x: best.x + best.w / 2, y: best.y + best.h });
      }
    }
    if (samples.length < 2) return { away: 0, lateral: 0, speed: 0 };
    samples.sort((a, b) => a.t - b.t);
    const first = samples[0];
    const last = samples[samples.length - 1];
    const dx = last.x - first.x;
    const dy = last.y - first.y;
    const rx = endX - rim.x;
    const ry = endY - rim.y;
    const norm = Math.max(1e-5, Math.hypot(rx, ry));
    // Positive away means shooter moved farther from the hoop before release.
    const away = (dx * rx + dy * ry) / norm;
    const lateral = Math.abs(dx * (-ry / norm) + dy * (rx / norm));
    const seconds = Math.max(0.15, (last.t - first.t) / 1000);
    return { away, lateral, speed: Math.hypot(dx, dy) / seconds };
  }

  private buildShot(at: Attempt, t: number, made: boolean, confidence: number): DetectedShot {
    const S = this.track.filter(
      (s) => s.t >= at.startT - 2600 && s.t <= at.startT + 800,
    );
    if (S.length === 0) {
      return {
        made,
        zone: "unknown",
        shotType: "unknown",
        distanceFt: 0,
        dribbles: 0,
        releaseX: 0.5,
        releaseY: 0.5,
        takenAtMs: Math.round(t),
        confidence: confidence * 0.6,
      };
    }

    // apex = highest point of the flight
    let apexI = 0;
    for (let i = 1; i < S.length; i++) if (S[i].y < S[apexI].y) apexI = i;
    const dMed = Math.max(0.008, median(S.map((s) => s.r * 2)));

    // walk back down the rising segment to its start
    let ri = apexI;
    for (let i = apexI - 1; i >= 0; i--) {
      if (S[i + 1].t - S[i].t > 450) break;
      if (S[i].y >= S[i + 1].y - 0.35 * dMed) ri = i;
      else break;
    }

    // refine release: first point on the rise above the shooter's shoulders
    let relI = ri;
    for (let i = ri; i <= apexI; i++) {
      const p = this.personAt(S[i].t, S[i].x, S[i].y);
      if (p && S[i].y <= p.y + 0.3 * p.h) {
        relI = i;
        break;
      }
    }
    const rel = S[relI];
    const apex = S[apexI];

    // shooter feet -> floor position
    const person = this.personAt(rel.t, rel.x, rel.y);
    let fx: number;
    let fy: number;
    if (person && person.y + person.h < this.frameH - 0.012) {
      fx = person.x + person.w / 2;
      fy = person.y + person.h;
    } else {
      fx = rel.x;
      fy = Math.min(this.frameH, rel.y + 9 * dMed);
    }
    const fl = floorDistance(this.court, { x: fx, y: fy });
    // An upward-facing under-rim camera cannot observe the floor or shooter feet.
    // Never infer a three-pointer from that view: retain close-range event tracking.
    const zone: Zone = this.options.nearOnly
      ? "near"
      : fl.feet <= NEAR_BASKET_FT
        ? "near"
        : this.options.threePointEnabled === false
          ? "mid"
          : fl.norm >= 1
            ? "three"
            : "mid";

    const dribbles = this.countDribbles(rel.t, rel.y, dMed);
    const shooterAtRelease = this.personAt(rel.t, rel.x, rel.y);
    const movement = this.movementBefore(rel.t, shooterAtRelease, this.court.rim);

    // arc steepness (rise in feet / distance in feet)
    const ppf = arcGeometry(this.court).a / THREE_PT_FT;
    const riseFt = Math.max(0, rel.y - apex.y) / Math.max(ppf, 1e-6);
    const arcRatio = riseFt / Math.max(fl.feet, 3);

    let shotType: ShotType;
    if (zone === "near") shotType = "layup";
    else if (fl.feet <= 14 && dribbles >= 1 && arcRatio >= 0.65) shotType = "floater";
    // Movement labels require a detected shooter and multiple recent person
    // observations. Otherwise retain the safer dribble-based classification.
    else if (shooterAtRelease && movement.away >= 0.025 && movement.speed >= 0.018) shotType = "stepback";
    else if (shooterAtRelease && movement.lateral >= 0.03 && movement.speed >= 0.025) shotType = "side_step";
    else if (shooterAtRelease && dribbles >= 2 && movement.speed >= 0.055) shotType = "transition_pullup";
    else if (dribbles >= 2) shotType = "pull_up_2";
    else if (dribbles === 1) shotType = "pull_up_1";
    else shotType = "catch_and_shoot";

    // keep a sane clamp on distance for display
    const distanceFt = this.options.nearOnly ? 0 : Math.round(Math.min(45, fl.feet) * 10) / 10;

    return {
      made,
      zone,
      shotType,
      distanceFt,
      dribbles,
      releaseX: Math.round(clampN(rel.x, 0, 1) * 1000) / 1000,
      releaseY: Math.round(clampN(rel.y / this.frameH, 0, 1) * 1000) / 1000,
      takenAtMs: Math.round(t),
      confidence: person ? confidence : confidence * 0.85,
    };
  }

  /** Count floor bounces in the dribble chain that ends right at the release. */
  private countDribbles(tr: number, releaseY: number, d: number): number {
    const t0 = Math.max(tr - 3200, this.lastResolveT + 700);
    const S = this.track.filter((s) => s.t >= t0 - 450 && s.t <= tr + 450);
    const valleys: number[] = [];
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      if (s.t < t0 || s.t > tr + 60) continue;
      if (s.y < releaseY + 2.5 * d) continue; // must be near the floor
      let isMax = true;
      let minBefore = s.y;
      let minAfter = s.y;
      for (let j = 0; j < S.length; j++) {
        const dt = S[j].t - s.t;
        if (Math.abs(dt) <= 120 && S[j].y > s.y) {
          isMax = false;
          break;
        }
        if (dt < 0 && dt >= -450) minBefore = Math.min(minBefore, S[j].y);
        if (dt > 0 && dt <= 450) minAfter = Math.min(minAfter, S[j].y);
      }
      if (!isMax) continue;
      if (s.y - minBefore >= 2 * d && s.y - minAfter >= 1.5 * d) {
        if (valleys.length === 0 || s.t - valleys[valleys.length - 1] > 250) {
          valleys.push(s.t);
        }
      }
    }
    if (valleys.length === 0) return 0;
    valleys.sort((a, b) => b - a);
    if (tr - valleys[0] > 1300) return 0;
    let count = 1;
    for (let i = 1; i < valleys.length; i++) {
      if (valleys[i - 1] - valleys[i] <= 1100) count++;
      else break;
    }
    return Math.min(count, 6);
  }
}

function clampN(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}
