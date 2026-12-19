import { SHOT_TYPE_LABEL, SHOT_TYPES, type ShotRecord, type ShotType } from "./types";

type ShotLike = Pick<ShotRecord, "made" | "zone" | "shotType">;

export interface Insight {
  key: string;
  kind: "type" | "zone";
  label: string;
  attempts: number;
  makes: number;
  pct: number;
  sessionAttempts: number;
  sessionMakes: number;
  sessionPct: number | null;
  baselinePct: number;
  delta: number;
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

type CoachPlan = { tip: string; drills: string[] };

// Three practical drills per category. Detailed movement labels are user-confirmed
// in the shot log; the camera does not pretend to identify moves it cannot see.
const COACHING: Partial<Record<ShotType | "three" | "mid", CoachPlan>> = {
  catch_and_shoot: {
    tip: "Prepare before the pass arrives: show your hands, get your feet organised early and flow straight into the release.",
    drills: ["5-spot catch-and-shoot: make 5 from each spot; track left and right sides separately.", "Quick-trigger partner or wall passes: 5 sets of 6 shots, balanced landing and consistent release.", "Relocation shooting: pass, move to a new window, catch and shoot for 3 rounds of 8."],
  },
  pull_up_1: {
    tip: "Your one-dribble pull-up needs a clean last dribble and controlled stop. Keep the ball tight and rise without drifting.",
    drills: ["Elbow one-dribble pull-ups: 10 attempts going left and 10 going right.", "Wing pull-up series: alternate a 1-2 stop and a hop stop for 3 sets of 6.", "Game-speed closeout read: attack one dribble, stop behind the elbow and shoot for 2 sets of 8."],
  },
  pull_up_2: {
    tip: "Build rhythm through multiple dribbles without letting the gather get loose. Decelerate before you rise.",
    drills: ["Two-dribble pull-ups from both wings: 8 attempts per side.", "Change-of-pace into pull-up: alternate hesitation and crossover entries for 3 sets of 6.", "Retreat-to-attack series: retreat dribble, re-attack and pull up for 2 sets of 8."],
  },
  stepback: {
    tip: "Create space while keeping your base underneath you. Prioritise balance and a repeatable landing over jumping farther back.",
    drills: ["Stationary stepback footwork into a balanced shot: 3 sets of 5 each direction.", "One-dribble stepback from both wings: 8 attempts per side, record makes and misses.", "Stepback decision drill: alternate stepback and straight-drive reads for 3 rounds of 6."],
  },
  side_step: {
    tip: "Keep your shoulders and hips aligned after moving laterally. Avoid fading away from the target.",
    drills: ["One-step lateral shot prep: 3 sets of 6 moving each direction.", "Corner-to-wing side-step shots: 10 attempts each side.", "Closeout escape drill: catch, one side-step and shoot for 3 rounds of 5."],
  },
  off_screen: {
    tip: "Your footwork coming off the screen should bring you into the catch ready to shoot, without extra adjustment steps.",
    drills: ["Curl-cut into a catch-and-shoot: 3 sets of 6 from each side.", "Flare-cut shooting: 10 shots drifting away from the screen on each side.", "Pin-down footwork reps: 2 sets of 8, focus on arriving balanced and showing a target hand."],
  },
  relocation: {
    tip: "Move into open space after the pass or drive, then get your feet set before the ball reaches you.",
    drills: ["Pass-and-relocate 5-spot series: 3 rounds of 5 shots.", "Drive-and-kick simulation: drift to the corner or lift to the wing, then shoot 8 from each spot.", "Relocation sprint-to-set: move between two spots and shoot on the catch for 3 sets of 6."],
  },
  transition_pullup: {
    tip: "Control your speed before the pull-up. A clean deceleration lets you get into your normal shooting mechanics in transition.",
    drills: ["Full-court push into a free-throw-line pull-up: 8 attempts from each side.", "Change-of-speed transition pull-up: alternate fast and controlled approaches for 3 sets of 6.", "Transition decision series: alternate pull-up and rim finish based on a visual cue for 2 rounds of 8."],
  },
  layup: {
    tip: "Improve your approach angle, take-off footwork and soft touch. Practise both hands so defenders cannot force you to one side.",
    drills: ["Mikan drill: 20 makes alternating sides and hands.", "Full-speed layups: 10 right-hand and 10 left-hand finishes from the wings.", "Stride-stop and finish: 3 sets of 6, alternating one-foot and two-foot take-offs."],
  },
  reverse_layup: {
    tip: "Use the rim as protection and focus on a soft finish with the outside hand as you move underneath the basket.",
    drills: ["Baseline reverse finishes: 8 attempts from each side.", "Reverse Mikan: 3 sets of 10 alternating hands.", "Under-rim footwork series: approach from both wings and finish reverse for 2 sets of 8."],
  },
  euro_step: {
    tip: "Make the two steps distinct and controlled. Sell the first direction, then change direction without travelling.",
    drills: ["Slow Euro-step footwork without a finish: 3 sets of 5 each side.", "Euro-step layups from both elbows: 8 attempts each direction.", "Cone-read Euro step: attack either side of a marker and finish for 3 rounds of 6."],
  },
  floater: {
    tip: "Develop touch and a high release. Use a soft arc rather than pushing the ball hard toward the rim.",
    drills: ["One-foot floaters from 5–10 feet: 10 makes from each side.", "Two-foot stop floaters: 3 sets of 6 from the middle lane.", "Runner-to-floater progression: start close and gradually move back while keeping the same soft touch, 15 total attempts."],
  },
  finger_roll: {
    tip: "Extend through your fingers and keep the release soft. Focus on touch and choosing the correct side of the rim.",
    drills: ["Stationary finger rolls from both sides: 10 makes each hand.", "Walking finger-roll series: 3 sets of 6 from alternating angles.", "High-glass touch finishes: 10 attempts each side, aiming for a soft finish."],
  },
  power_finish: {
    tip: "Gather securely, stay balanced through the take-off and finish strongly without rushing the release.",
    drills: ["Two-foot jump-stop finishes: 3 sets of 6 from both sides.", "Strong-hand and weak-hand power layups: 8 attempts each hand.", "Pad-free controlled contact simulation with a partner holding a pool noodle only if supervised: 2 sets of 6 each side."],
  },
  fadeaway: {
    tip: "Create separation without losing your line to the basket. Keep your upper body controlled and land balanced.",
    drills: ["Short-range fadeaway form reps: 3 sets of 5 each shoulder.", "One-dribble turnaround fadeaways from both elbows: 8 attempts per side.", "Fadeaway footwork into a balanced landing: 2 sets of 8, alternating directions."],
  },
  turnaround: {
    tip: "Get your pivot and shoulder turn organised before elevating. Keep your eyes on the target through the turn.",
    drills: ["Pivot-and-square footwork: 3 sets of 6 each direction.", "Elbow turnaround jumpers: 10 attempts turning over each shoulder.", "Catch, pivot and shoot series: 2 sets of 8 from both blocks."],
  },
  hook: {
    tip: "Create space with your body position and release the hook high with a soft wrist action.",
    drills: ["Close-range hook shots: 10 makes from each block.", "One-step jump hooks: 3 sets of 6 using both hands.", "Mikan-to-hook progression: alternate regular Mikan finishes and hooks for 20 total reps."],
  },
  post_fade: {
    tip: "Use a strong post seal and controlled pivot to create room. Keep the fade consistent rather than drifting unpredictably.",
    drills: ["Post catch, pivot and fade: 8 attempts from each block.", "Baseline post fade footwork: 3 sets of 5 each shoulder.", "One-bump simulation into a balanced fade: 2 sets of 6 each side."],
  },
  free_throw: {
    tip: "Build a repeatable routine and keep your breathing, set point and follow-through consistent on every attempt.",
    drills: ["Routine sets: 5 rounds of 4 free throws, record each round.", "Pressure free throws: make 2 in a row before moving on, up to 20 attempts.", "Fatigue-free consistency test: 10 free throws at the end of each workout and track the trend."],
  },
  putback: {
    tip: "Work on timing, quick reactions and controlling the ball before the finish. Secure the rebound first, then use a soft touch.",
    drills: ["Self-toss rebound and finish: 3 sets of 6 from both sides.", "Tip-in touch series: 10 controlled attempts with each hand.", "Rebound, land and power-finish sequence: 2 sets of 8, focusing on balance."],
  },
  three: {
    tip: "Your three-point results need a repeatable base and enough leg drive. Keep the release smooth and avoid changing mechanics as you move farther out.",
    drills: ["5-spot three-point shooting: 5 attempts from each spot, repeat for 3 rounds.", "Form-to-range progression: start close, move back only while your mechanics stay consistent, 20 shots.", "Catch-and-shoot under a light closeout: 3 sets of 6, prioritising balance and quick preparation."],
  },
  mid: {
    tip: "Build a dependable mid-range base. Get your feet organised, stop under control and use the same release from each spot.",
    drills: ["Elbow-to-elbow series: 10 attempts from each elbow.", "One-dribble pull-ups from five mid-range spots: 3 rounds of 5.", "Short-corner and baseline jumpers: 8 attempts from each side."],
  },
};

const K = 6;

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
    ...SHOT_TYPES.filter((type) => type !== "unknown").map((type) => ({
      key: type, kind: "type" as const, match: (s: ShotLike) => s.shotType === type,
    })),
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
    if (all.length >= 5 && delta <= -5) severity = "weak";
    else if (all.length >= 5 && delta >= 5) severity = "strong";
    const sesMk = ses.filter((s) => s.made).length;
    const coach = COACHING[c.key as keyof typeof COACHING];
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
      tip: coach?.tip ?? "Keep practising this shot type and make sure your attempts are tagged correctly.",
      drills: coach?.drills ?? ["Record 10 controlled attempts and track makes.", "Repeat from both sides of the court and compare results."],
    });
  }
  items.sort((a, b) => a.delta - b.delta);

  const weakest = items.find((i) => i.severity === "weak") ?? null;
  const strongest = [...items].reverse().find((i) => i.severity === "strong") ?? null;
  const confidence: Analysis["confidence"] = total >= 120 ? "high" : total >= 40 ? "medium" : "low";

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
    subline = "No clear outlier yet. Keep logging and correcting shot labels so the coach can identify reliable patterns.";
  } else {
    headline = "Keep shooting";
    subline = "I need a few classified shots to find patterns in your game.";
  }

  return {
    headline, subline, baselinePct: Math.round(p0 * 1000) / 10,
    totalShots: total, confidence, items, weakest, strongest,
  };
}
