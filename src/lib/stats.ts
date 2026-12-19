import type {
  SessionSummaryRow,
  ShotRecord,
  ShotType,
  Summary,
  Tally,
  Tier,
} from "./types";

type ShotLike = Pick<ShotRecord, "made" | "zone" | "shotType">;

export function makeTally(shots: ShotLike[]): Tally {
  const attempts = shots.length;
  const makes = shots.filter((s) => s.made).length;
  return {
    attempts,
    makes,
    pct: attempts > 0 ? Math.round((makes / attempts) * 1000) / 10 : null,
  };
}

export function summarize(shots: ShotLike[]): Summary {
  const types: ShotType[] = [
    "catch_and_shoot",
    "pull_up_1",
    "pull_up_2",
    "layup",
    "floater",
    "unknown",
  ];
  const byType = {} as Record<ShotType, Tally>;
  for (const t of types) byType[t] = makeTally(shots.filter((s) => s.shotType === t));
  return {
    overall: makeTally(shots),
    near: makeTally(shots.filter((s) => s.zone === "near")),
    mid: makeTally(shots.filter((s) => s.zone === "mid")),
    three: makeTally(shots.filter((s) => s.zone === "three")),
    twoPt: makeTally(shots.filter((s) => s.zone === "near" || s.zone === "mid")),
    byType,
  };
}

export function emptySummary(): Summary {
  return summarize([]);
}

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

export function localDateString(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function toUtcDays(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function addDays(date: string, delta: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/* ------------------------------------------------------------------ */
/* Streaks                                                             */
/* ------------------------------------------------------------------ */

export interface StreakInfo {
  current: number;
  best: number;
  shotToday: boolean;
  last7: { date: string; shot: boolean }[];
}

export function computeStreak(dates: string[], today: string): StreakInfo {
  const set = new Set(dates);
  const shotToday = set.has(today);

  // current streak: counts back from today (or yesterday if not yet shot today)
  let cursor = shotToday ? today : addDays(today, -1);
  let current = 0;
  while (set.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }

  // best streak
  const sorted = Array.from(set).sort();
  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const d of sorted) {
    const n = toUtcDays(d);
    run = prev !== null && n - prev === 1 ? run + 1 : 1;
    prev = n;
    if (run > best) best = run;
  }

  const last7: { date: string; shot: boolean }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    last7.push({ date: d, shot: set.has(d) });
  }
  return { current, best, shotToday, last7 };
}

export interface FireStage {
  from: string;
  to: string;
  glow: string;
  label: string;
  nextAt: number | null;
}

export function fireStage(streak: number): FireStage {
  if (streak <= 0)
    return { from: "#8E8E93", to: "#48484A", glow: "rgba(142,142,147,0)", label: "No streak yet", nextAt: 1 };
  if (streak < 3)
    return { from: "#FFD60A", to: "#FF9F0A", glow: "rgba(255,214,10,0.45)", label: "Warming up", nextAt: 3 };
  if (streak < 7)
    return { from: "#FF9F0A", to: "#FF6A00", glow: "rgba(255,159,10,0.5)", label: "Heating up", nextAt: 7 };
  if (streak < 14)
    return { from: "#FF6A00", to: "#FF3B30", glow: "rgba(255,69,58,0.55)", label: "On fire", nextAt: 14 };
  if (streak < 30)
    return { from: "#FF453A", to: "#FF2D95", glow: "rgba(255,45,149,0.55)", label: "Blazing", nextAt: 30 };
  if (streak < 60)
    return { from: "#64D2FF", to: "#0A84FF", glow: "rgba(10,132,255,0.6)", label: "Blue flame", nextAt: 60 };
  if (streak < 100)
    return { from: "#DA8FFF", to: "#5E5CE6", glow: "rgba(191,90,242,0.6)", label: "Violet flame", nextAt: 100 };
  return { from: "#FFFFFF", to: "#64D2FF", glow: "rgba(200,240,255,0.7)", label: "White-hot legend", nextAt: null };
}

/* ------------------------------------------------------------------ */
/* Rating (poor / average / better than average)                       */
/* ------------------------------------------------------------------ */

export interface Baseline {
  calibrated: boolean;
  sessionsCounted: number;
  sessionsNeeded: number;
  mean: number; // % FG
  sd: number;
  poorBelow: number;
  goodAbove: number;
  level: string;
}

const MIN_ATTEMPTS_FOR_BASELINE = 5;
export const SESSIONS_FOR_CALIBRATION = 3;

const DEFAULT_POOR = 35;
const DEFAULT_GOOD = 45;

export function skillLevel(pct: number): string {
  if (pct < 30) return "Rookie";
  if (pct < 40) return "Developing";
  if (pct < 50) return "Solid";
  if (pct < 58) return "Sharpshooter";
  return "Elite";
}

export function computeBaseline(
  sessions: Pick<SessionSummaryRow, "summary">[],
): Baseline {
  const counted = sessions.filter(
    (s) => s.summary.overall.attempts >= MIN_ATTEMPTS_FOR_BASELINE,
  );
  const totalAtt = counted.reduce((a, s) => a + s.summary.overall.attempts, 0);
  const totalMk = counted.reduce((a, s) => a + s.summary.overall.makes, 0);
  const mean = totalAtt > 0 ? (totalMk / totalAtt) * 100 : 0;
  const pcts = counted.map((s) => s.summary.overall.pct ?? 0);
  let sd = 0;
  if (pcts.length > 1) {
    const m = pcts.reduce((a, b) => a + b, 0) / pcts.length;
    sd = Math.sqrt(pcts.reduce((a, b) => a + (b - m) ** 2, 0) / (pcts.length - 1));
  }
  sd = Math.min(12, Math.max(4, sd));
  const calibrated = counted.length >= SESSIONS_FOR_CALIBRATION;
  if (!calibrated) {
    return {
      calibrated,
      sessionsCounted: counted.length,
      sessionsNeeded: SESSIONS_FOR_CALIBRATION,
      mean,
      sd,
      poorBelow: DEFAULT_POOR,
      goodAbove: DEFAULT_GOOD,
      level: counted.length > 0 ? skillLevel(mean) : "Calibrating",
    };
  }
  return {
    calibrated,
    sessionsCounted: counted.length,
    sessionsNeeded: SESSIONS_FOR_CALIBRATION,
    mean,
    sd,
    poorBelow: mean - 0.6 * sd,
    goodAbove: mean + 0.6 * sd,
    level: skillLevel(mean),
  };
}

export function tierFor(pct: number, b: Baseline): Tier {
  if (pct < b.poorBelow) return "poor";
  if (pct > b.goodAbove) return "good";
  return "average";
}

/* ------------------------------------------------------------------ */
/* Day aggregation for the calendar                                    */
/* ------------------------------------------------------------------ */

export interface DayAgg {
  date: string;
  attempts: number;
  makes: number;
  pct: number;
  sessions: SessionSummaryRow[];
}

export function aggregateDays(sessions: SessionSummaryRow[]): Record<string, DayAgg> {
  const map: Record<string, DayAgg> = {};
  for (const s of sessions) {
    const d = (map[s.localDate] ??= {
      date: s.localDate,
      attempts: 0,
      makes: 0,
      pct: 0,
      sessions: [],
    });
    d.attempts += s.summary.overall.attempts;
    d.makes += s.summary.overall.makes;
    d.sessions.push(s);
  }
  for (const d of Object.values(map)) {
    d.pct = d.attempts > 0 ? Math.round((d.makes / d.attempts) * 1000) / 10 : 0;
    d.sessions.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  }
  return map;
}

export function fmtPct(p: number | null | undefined, digits = 0): string {
  if (p === null || p === undefined) return "—";
  return `${p.toFixed(digits)}%`;
}
