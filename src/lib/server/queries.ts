import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { sessions, shots, type ShotRow, type SessionRow } from "@/db/schema";
import { summarize } from "@/lib/stats";
import type {
  SessionSummaryRow,
  ShotRecord,
  ShotType,
  Zone,
} from "@/lib/types";

export function rowToShot(r: ShotRow): ShotRecord {
  return {
    id: r.id,
    sessionId: r.sessionId,
    made: r.made,
    zone: r.zone as Zone,
    shotType: r.shotType as ShotType,
    distanceFt: r.distanceFt,
    dribbles: r.dribbles,
    releaseX: r.releaseX,
    releaseY: r.releaseY,
    takenAtMs: r.takenAtMs,
    confidence: r.confidence,
    source: r.source === "manual" ? "manual" : "auto",
  };
}

export function sessionToSummaryRow(
  s: SessionRow,
  sessionShots: ShotRecord[],
): SessionSummaryRow {
  return {
    id: s.id,
    startedAt: s.startedAt.toISOString(),
    endedAt: s.endedAt ? s.endedAt.toISOString() : null,
    localDate: s.localDate,
    durationSec: s.durationSec,
    cameraFacing: s.cameraFacing,
    isDemo: s.isDemo,
    summary: summarize(sessionShots),
  };
}

export async function listSessionSummaries(ownerId: string): Promise<SessionSummaryRow[]> {
  const [allSessions, allShots] = await Promise.all([
    db.select().from(sessions).where(eq(sessions.ownerId, ownerId)).orderBy(desc(sessions.startedAt)),
    db.select().from(shots),
  ]);
  const bySession = new Map<number, ShotRecord[]>();
  for (const r of allShots) {
    const arr = bySession.get(r.sessionId) ?? [];
    arr.push(rowToShot(r));
    bySession.set(r.sessionId, arr);
  }
  return allSessions.map((s) => sessionToSummaryRow(s, bySession.get(s.id) ?? []));
}

export async function allShotRecords(): Promise<ShotRecord[]> {
  const rows = await db.select().from(shots);
  return rows.map(rowToShot);
}

const ZONES = new Set(["near", "mid", "three", "unknown"]);
const TYPES = new Set([
  "catch_and_shoot", "pull_up_1", "pull_up_2", "stepback", "side_step",
  "off_screen", "relocation", "transition_pullup", "layup", "reverse_layup",
  "euro_step", "floater", "finger_roll", "power_finish", "fadeaway",
  "turnaround", "hook", "post_fade", "free_throw", "putback", "unknown",
]);

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function sanitizeShot(raw: unknown): Omit<ShotRecord, "id" | "sessionId"> | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.made !== "boolean") return null;
  const zone = typeof r.zone === "string" && ZONES.has(r.zone) ? (r.zone as Zone) : "unknown";
  const shotType =
    typeof r.shotType === "string" && TYPES.has(r.shotType)
      ? (r.shotType as ShotType)
      : "unknown";
  return {
    made: r.made,
    zone,
    shotType,
    distanceFt: num(r.distanceFt),
    dribbles: Math.max(0, Math.min(20, Math.round(num(r.dribbles) ?? 0))),
    releaseX: num(r.releaseX),
    releaseY: num(r.releaseY),
    takenAtMs: Math.max(0, Math.round(num(r.takenAtMs) ?? 0)),
    confidence: Math.max(0, Math.min(1, num(r.confidence) ?? 0.8)),
    source: r.source === "manual" ? "manual" : "auto",
  };
}
