import { SHOT_TYPE_LABEL, type ShotRecord, type ShotType } from "./types";

type ShotLike = Pick<ShotRecord, "made" | "zone" | "shotType">;

export interface Insight {
  key: string;
  kind: "type" | "zone";
  label: string;
  attempts: number; // all-time incl. this session
  makes: number;
  pct: number;
  sessionAttempts: number;
  sessionMakes: number;
  sessionPct: number | null;
  baselinePct: number;
  delta: number; // shrunk pct - baseline (points)
  severity: "weak" | "steady" | "strong";
  tip: string;
  drills: string[];
}

export interface Analysis {
  headline: string;
  subline: string;
  baselinePct: number;
  totalShots: number;
  confidence: "low" | "medium" | "high";
  items: Insight[];
  weakest: Insight | null;
  strongest: Insight | null;
}

const COACHING: Record<string, { tip: string; drills: string[] }> = {
  catch_and_shoot: {
    tip: "Your feet and hands need to be ready before the ball arrives. Hips down, shot pocket loaded, one smooth motion.",
    drills: [
      "Spot-up from 5 spots: 5 makes per spot, partner or wall passes",
      "Hop-step catch: land on both feet already square to the rim",
    ],
  },
  pull_up_1: {
    tip: "One-dribble pull-ups break down when the gather is rushed. Plant hard on the last dribble and rise straight up.",
    drills: [
      "1-dribble pull-up from the elbows, left and right, 10 each",
      "Hesitation + 1 dribble stop: focus on balance before shooting",
    ],
  },
  pull_up_2: {
    tip: "Off-the-dribble shots need a quicker, lower gather. Keep the ball tight and finish with a balanced base.",
    drills: [
      "2-dribble pull-up from the wings, 8 makes each side",
      "Dribble-to-stop, no hop: land on a one-two step and rise",
    ],
  },
  floater: {
    tip: "Floaters are touch shots. Release high and soft, off one foot, and let it arc over the rim instead of pushing it.",
    drills: [
      "Running floaters from 6–10 ft, both sides, 10 each",
      "Tear-drop touch: finish over a chair with a soft high arc",
    ],
  },
  layup: {
    tip: "Near-basket misses are usually pace and angle. Use the backboard, shoot high off the glass, and finish through contact.",
    drills: [
      "Mikan drill: 20 makes alternating hands",
      "Angle layups from both wings using the top corner of the square",
    ],
  },
  three: {
    tip: "Behind the arc, consistency comes from legs and follow-through. Keep your elbow under the ball and hold the finish.",
    drills: [
      "Around-the-arc: 5 spots, move on after 2 makes in a row",
      "Form shooting from 8 ft, then step back a foot every 5 makes",
    ],
  },
  mid: {
    tip: "Mid-range rewards a repeatable base. Pick a spot, square your shoulders and shoot the same shot every time.",
    drills: [
      "Elbow-to-elbow series: 10 shots each at 5 mid-range spots",
      "Make 5 in a row from the free-throw line, then step to the wing",
    ],
  },
};

const K = 6; // shrinkage strength

function labelFor(key: string): string {
  if (key === "three") return "3-Pointers";
  if (key === "mid") return "Mid-Range";
  return SHOT_TYPE_LABEL[key as ShotType] ?? key;
}

export function analyze(session: ShotLike[], history: ShotLike[]): Analysis {
  const combined = [...history, ...session];
  const total = combined.length;
  const baseMk = combined.filter((s) => s.made).length;
  const p0 = total > 0 ? baseMk / total : 0;

  const cats: { key: string; kind: "type" | "zone"; match: (s: ShotLike) => boolean }[] = [
    { key: "catch_and_shoot", kind: "type", match: (s) => s.shotType === "catch_and_shoot" },
    { key: "pull_up_1", kind: "type", match: (s) => s.shotType === "pull_up_1" },
    { key: "pull_up_2", kind: "type", match: (s) => s.shotType === "pull_up_2" },
    { key: "floater", kind: "type", match: (s) => s.shotType === "floater" },
    { key: "layup", kind: "type", match: (s) => s.shotType === "layup" },
    { key: "three", kind: "zone", match: (s) => s.zone === "three" },
    { key: "mid", kind: "zone", match: (s) => s.zone === "mid" },
  ];

  const items: Insight[] = [];
  for (const c of cats) {
    const all = combined.filter(c.match);
    const ses = session.filter(c.match);
    if (ses.length === 0 || all.length === 0) continue;
    const mk = all.filter((s) => s.made).length;
    const shrunk = (mk + K * p0) / (all.length + K);
    const delta = (shrunk - p0) * 100;
    let severity: Insight["severity"] = "steady";
    if (all.length >= 4 && delta <= -5) severity = "weak";
    else if (all.length >= 4 && delta >= 5) severity = "strong";
    const sesMk = ses.filter((s) => s.made).length;
    const coach = COACHING[c.key];
    items.push({
      key: c.key,
      kind: c.kind,
      label: labelFor(c.key),
      attempts: all.length,
      makes: mk,
      pct: Math.round((mk / all.length) * 1000) / 10,
      sessionAttempts: ses.length,
      sessionMakes: sesMk,
      sessionPct: Math.round((sesMk / ses.length) * 1000) / 10,
      baselinePct: Math.round(p0 * 1000) / 10,
      delta: Math.round(delta * 10) / 10,
      severity,
      tip: coach.tip,
      drills: coach.drills,
    });
  }
  items.sort((a, b) => a.delta - b.delta);

  const weakest = items.find((i) => i.severity === "weak") ?? null;
  const strongest =
    [...items].reverse().find((i) => i.severity === "strong") ?? null;
  const confidence: Analysis["confidence"] =
    total >= 120 ? "high" : total >= 40 ? "medium" : "low";

  let headline: string;
  let subline: string;
  if (weakest) {
    headline = `Weak spot: ${weakest.label}`;
    subline = `You shoot ${weakest.pct.toFixed(0)}% on these (${weakest.makes}/${weakest.attempts}) versus ${(p0 * 100).toFixed(0)}% overall, about ${Math.abs(weakest.delta).toFixed(0)} points below your normal.`;
  } else if (strongest) {
    headline = `No glaring weakness. ${strongest.label} is your edge`;
    subline = `${strongest.pct.toFixed(0)}% (${strongest.makes}/${strongest.attempts}) versus ${(p0 * 100).toFixed(0)}% overall.`;
  } else if (items.length > 0) {
    headline = "Balanced session";
    subline =
      "Every shot type is tracking close to your overall average. Keep logging sessions and patterns will sharpen.";
  } else {
    headline = "Keep shooting";
    subline = "I need a few classified shots to find patterns in your game.";
  }

  return {
    headline,
    subline,
    baselinePct: Math.round(p0 * 1000) / 10,
    totalShots: total,
    confidence,
    items,
    weakest,
    strongest,
  };
}
