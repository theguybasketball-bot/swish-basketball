import { eq } from "drizzle-orm";
import { db } from "@/db";
import { sessions, shots } from "@/db/schema";
import { requireAccess } from "@/lib/auth/access";
import { addDays } from "@/lib/stats";
import type { ShotType, Zone } from "@/lib/types";

export const dynamic = "force-dynamic";

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(r: () => number, items: [T, number][]): T {
  const total = items.reduce((a, [, w]) => a + w, 0);
  let x = r() * total;
  for (const [v, w] of items) {
    x -= w;
    if (x <= 0) return v;
  }
  return items[items.length - 1][0];
}

const MAKE_P: Record<ShotType, number> = {
  catch_and_shoot: 0.5,
  pull_up_1: 0.33,
  pull_up_2: 0.3,
  stepback: 0.29,
  side_step: 0.32,
  off_screen: 0.42,
  relocation: 0.44,
  transition_pullup: 0.31,
  layup: 0.68,
  reverse_layup: 0.56,
  euro_step: 0.58,
  floater: 0.36,
  finger_roll: 0.6,
  power_finish: 0.62,
  fadeaway: 0.34,
  turnaround: 0.37,
  hook: 0.45,
  post_fade: 0.36,
  free_throw: 0.72,
  putback: 0.6,
  unknown: 0.4,
};

export async function POST(req: Request) {
  const access = await requireAccess();
  if (!access.ok) return access.response;
  let body: { today?: string; tzOffset?: number } = {};
  try {
    body = await req.json();
  } catch {
    /* defaults */
  }
  const today = /^\d{4}-\d{2}-\d{2}$/.test(body.today ?? "")
    ? (body.today as string)
    : new Date().toISOString().slice(0, 10);
  const tzOffset = Number.isFinite(body.tzOffset) ? Number(body.tzOffset) : 0;

  // day offsets back from today: a current 6-day streak, then gaps
  const offsets = [0, 1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 15, 16, 19, 21, 22, 25];
  const r = rng(20260211);

  await db.transaction(async (tx) => {
    // wipe previous demo data first so it never stacks
    await tx.delete(sessions).where(eq(sessions.ownerId, access.user.id));
    await tx.delete(sessions).where(eq(sessions.isDemo, true));

    for (let idx = 0; idx < offsets.length; idx++) {
      const off = offsets[idx];
      const date = addDays(today, -off);
      const [y, m, d] = date.split("-").map(Number);
      const started = new Date(Date.UTC(y, m - 1, d, 18, 0) + tzOffset * 60000);
      const nShots = 18 + Math.floor(r() * 18);
      // improving trend (older sessions slightly worse) + daily form
      const trend = -0.002 * off;
      const form = (r() - 0.5) * 0.24;

      const [row] = await tx
        .insert(sessions)
        .values({
          startedAt: started,
          endedAt: new Date(started.getTime() + nShots * 40000),
          localDate: date,
          durationSec: nShots * 40,
          cameraFacing: "environment",
          isDemo: true,
          ownerId: access.user.id,
        })
        .returning({ id: sessions.id });

      const list = [];
      let t = 8000;
      for (let i = 0; i < nShots; i++) {
        const zone: Zone = pick<Zone>(r, [["near", 22], ["mid", 38], ["three", 40]]);
        let shotType: ShotType;
        let dist: number;
        let dribbles = 0;
        let zoneAdj = 0;
        if (zone === "near") {
          shotType = "layup";
          dist = 2 + r() * 4;
          dribbles = 1 + Math.floor(r() * 2);
        } else if (zone === "mid") {
          shotType = pick<ShotType>(r, [
            ["catch_and_shoot", 36],
            ["pull_up_1", 26],
            ["pull_up_2", 14],
            ["floater", 24],
          ]);
          dist = 7 + r() * 13;
          dribbles = shotType === "catch_and_shoot" ? 0 : shotType === "pull_up_1" ? 1 : shotType === "floater" ? 1 + Math.floor(r() * 2) : 2 + Math.floor(r() * 2);
          zoneAdj = 0.02;
        } else {
          shotType = pick<ShotType>(r, [
            ["catch_and_shoot", 62],
            ["pull_up_1", 25],
            ["pull_up_2", 13],
          ]);
          dist = 22.5 + r() * 4.5;
          dribbles = shotType === "catch_and_shoot" ? 0 : shotType === "pull_up_1" ? 1 : 2 + Math.floor(r() * 2);
          zoneAdj = -0.1;
        }
        const p = Math.min(0.92, Math.max(0.08, MAKE_P[shotType] + zoneAdj + form + trend));
        t += 12000 + Math.floor(r() * 30000);
        list.push({
          sessionId: row.id,
          made: r() < p,
          zone,
          shotType,
          distanceFt: Math.round(dist * 10) / 10,
          dribbles,
          releaseX: Math.round((0.2 + r() * 0.6) * 1000) / 1000,
          releaseY: Math.round((0.45 + r() * 0.3) * 1000) / 1000,
          takenAtMs: t,
          confidence: 0.85,
          source: "auto",
        });
      }
      await tx.insert(shots).values(list);
    }
  });

  return Response.json({ ok: true });
}

export async function DELETE() {
  const access = await requireAccess();
  if (!access.ok) return access.response;
  await db.delete(sessions).where(eq(sessions.ownerId, access.user.id));
  await db.delete(sessions).where(eq(sessions.isDemo, true));
  return Response.json({ ok: true });
}
