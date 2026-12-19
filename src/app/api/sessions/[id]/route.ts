import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth/server";
import { sessions, shots } from "@/db/schema";
import {
  listSessionSummaries,
  rowToShot,
  sessionToSummaryRow,
} from "@/lib/server/queries";
import { computeBaseline } from "@/lib/stats";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const user = await getAuthenticatedUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id: rawId } = await ctx.params;
  const id = Number(rawId);
  if (!Number.isInteger(id)) return Response.json({ error: "Bad id" }, { status: 400 });

  const [session] = await db.select().from(sessions).where(and(eq(sessions.id, id), eq(sessions.userId, user.id)));
  if (!session) return Response.json({ error: "Not found" }, { status: 404 });

  const rows = await db
    .select()
    .from(shots)
    .where(eq(shots.sessionId, id))
    .orderBy(asc(shots.takenAtMs), asc(shots.id));
  const shotList = rows.map(rowToShot);
  const all = await listSessionSummaries(user.id);
  // baseline built from every OTHER session so this one is judged fairly
  const baseline = computeBaseline(all.filter((s) => s.id !== id));

  return Response.json({
    session: sessionToSummaryRow(session, shotList),
    shots: shotList,
    baseline,
    baselineWithSession: computeBaseline(all),
  });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const user = await getAuthenticatedUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id: rawId } = await ctx.params;
  const id = Number(rawId);
  if (!Number.isInteger(id)) return Response.json({ error: "Bad id" }, { status: 400 });
  await db.delete(sessions).where(and(eq(sessions.id, id), eq(sessions.userId, user.id)));
  return Response.json({ ok: true });
}
