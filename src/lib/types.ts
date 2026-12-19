export type Zone = "near" | "mid" | "three" | "unknown";

export type ShotType =
  | "catch_and_shoot"
  | "pull_up_1"
  | "pull_up_2"
  | "layup"
  | "floater"
  | "unknown";

export const SHOT_TYPES: ShotType[] = [
  "catch_and_shoot",
  "pull_up_1",
  "pull_up_2",
  "floater",
  "layup",
];

export const SHOT_TYPE_LABEL: Record<ShotType, string> = {
  catch_and_shoot: "Catch & Shoot",
  pull_up_1: "1-Dribble Pull-up",
  pull_up_2: "Off the Dribble (2+)",
  layup: "Layup / Near Basket",
  floater: "Floater",
  unknown: "Unclassified",
};

export const SHOT_TYPE_SHORT: Record<ShotType, string> = {
  catch_and_shoot: "Catch & Shoot",
  pull_up_1: "1-Dribble",
  pull_up_2: "2+ Dribble",
  layup: "Layup",
  floater: "Floater",
  unknown: "Other",
};

export const ZONE_LABEL: Record<Zone, string> = {
  near: "Layup / Near Basket",
  mid: "Mid-Range",
  three: "3-Point",
  unknown: "Unknown",
};

export interface ShotRecord {
  id?: number;
  sessionId?: number;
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

export type Tier = "poor" | "average" | "good";

export const TIER_LABEL: Record<Tier, string> = {
  poor: "Poor",
  average: "Average",
  good: "Better than average",
};

export const TIER_COLOR: Record<Tier, string> = {
  poor: "#FF453A",
  average: "#FF9F0A",
  good: "#30D158",
};

export interface Tally {
  attempts: number;
  makes: number;
  pct: number | null; // 0-100
}

export interface Summary {
  overall: Tally;
  near: Tally;
  mid: Tally;
  three: Tally;
  twoPt: Tally;
  byType: Record<ShotType, Tally>;
}

export interface SessionSummaryRow {
  id: number;
  startedAt: string;
  endedAt: string | null;
  localDate: string;
  durationSec: number;
  cameraFacing: string;
  isDemo: boolean;
  summary: Summary;
}
