export type Zone = "near" | "mid" | "three" | "unknown";

// Detailed shot labels are coachable categories. The camera only auto-assigns
// broad types it can reliably infer; players can refine labels in the shot log.
export type ShotType =
  | "catch_and_shoot" | "pull_up_1" | "pull_up_2" | "stepback" | "side_step"
  | "off_screen" | "relocation" | "transition_pullup" | "layup" | "reverse_layup"
  | "euro_step" | "floater" | "finger_roll" | "power_finish" | "fadeaway"
  | "turnaround" | "hook" | "post_fade" | "free_throw" | "putback" | "unknown";

export const SHOT_TYPES: ShotType[] = [
  "catch_and_shoot", "pull_up_1", "pull_up_2", "stepback", "side_step",
  "off_screen", "relocation", "transition_pullup", "layup", "reverse_layup",
  "euro_step", "floater", "finger_roll", "power_finish", "fadeaway",
  "turnaround", "hook", "post_fade", "free_throw", "putback", "unknown",
];

export const SHOT_TYPE_LABEL: Record<ShotType, string> = {
  catch_and_shoot: "Catch & Shoot", pull_up_1: "1-Dribble Pull-up",
  pull_up_2: "2+ Dribble Pull-up", stepback: "Stepback",
  side_step: "Side-step Jumper", off_screen: "Off-screen Shot",
  relocation: "Relocation Catch & Shoot", transition_pullup: "Transition Pull-up",
  layup: "Standard Layup", reverse_layup: "Reverse Layup",
  euro_step: "Euro Step Finish", floater: "Floater", finger_roll: "Finger Roll",
  power_finish: "Power Finish", fadeaway: "Fadeaway", turnaround: "Turnaround Jumper",
  hook: "Hook Shot", post_fade: "Post Fadeaway", free_throw: "Free Throw",
  putback: "Putback / Tip-in", unknown: "Unclassified",
};

export const SHOT_TYPE_SHORT: Record<ShotType, string> = {
  catch_and_shoot: "Catch & Shoot", pull_up_1: "1-Dribble", pull_up_2: "2+ Dribble",
  stepback: "Stepback", side_step: "Side-step", off_screen: "Off-screen",
  relocation: "Relocation", transition_pullup: "Transition Pull-up",
  layup: "Layup", reverse_layup: "Reverse", euro_step: "Euro Step",
  floater: "Floater", finger_roll: "Finger Roll", power_finish: "Power Finish",
  fadeaway: "Fadeaway", turnaround: "Turnaround", hook: "Hook",
  post_fade: "Post Fade", free_throw: "Free Throw", putback: "Putback",
  unknown: "Other",
};

export const ZONE_LABEL: Record<Zone, string> = {
  near: "Layup / Near Basket", mid: "Mid-Range", three: "3-Point", unknown: "Unknown",
};

export interface ShotRecord {
  id?: number; sessionId?: number; made: boolean; zone: Zone; shotType: ShotType;
  distanceFt: number | null; dribbles: number; releaseX: number | null;
  releaseY: number | null; takenAtMs: number; confidence: number;
  source: "auto" | "manual";
}
export type Tier = "poor" | "average" | "good";
export const TIER_LABEL: Record<Tier, string> = {
  poor: "Poor", average: "Average", good: "Better than average",
};
export const TIER_COLOR: Record<Tier, string> = {
  poor: "#FF453A", average: "#FF9F0A", good: "#30D158",
};
export interface Tally { attempts: number; makes: number; pct: number | null; }
export interface Summary {
  overall: Tally; near: Tally; mid: Tally; three: Tally; twoPt: Tally;
  byType: Record<ShotType, Tally>;
}
export interface SessionSummaryRow {
  id: number; startedAt: string; endedAt: string | null; localDate: string;
  durationSec: number; cameraFacing: string; isDemo: boolean; summary: Summary;
}
