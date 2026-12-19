import { db } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth/server";
import { sessions, shots } from "@/db/schema";
import { listSessionSummaries, sanitizeShot } from "@/lib/server/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const list = await listSessionSummaries(user.id);
  return Response.json({ sessions: list });
}

export async function POST(req: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const startedAt = new Date(String(body.startedAt ?? ""));
  const endedAt = new Date(String(body.endedAt ?? ""));
  const localDate = String(body.localDate ?? "");
  if (Number.isNaN(startedAt.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(localDate)) {
    return Response.json({ error: "Invalid session payload" }, { status: 400 });
  }
  const rawShots = Array.isArray(body.shots) ? body.shots : [];
  const clean = rawShots
    .map(sanitizeShot)
    .filter((s): s is NonNullable<ReturnType<typeof sanitizeShot>> => s !== null);

  const facing = body.cameraFacing === "user" ? "user" : "environment";
  const durationSec = Math.max(0, Math.round(Number(body.durationSec) || 0));

  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(sessions)
      .values({
        userId: user.id,
        startedAt,
        endedAt: Number.isNaN(endedAt.getTime()) ? new Date() : endedAt,
        localDate,
        durationSec,
        cameraFacing: facing,
        isDemo: false,
      })
      .returning({ id: sessions.id });
    if (clean.length > 0) {
      await tx.insert(shots).values(clean.map((s) => ({ ...s, sessionId: row.id })));
    }
    return row.id;
  });

  return Response.json({ id }, { status: 201 });
}
