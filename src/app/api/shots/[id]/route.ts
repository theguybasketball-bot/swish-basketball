import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { shots, sessions } from "@/db/schema";
import { requireAccess } from "@/lib/auth/access";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const ZONES = new Set(["near", "mid", "three", "unknown"]);
const TYPES = new Set([
  "catch_and_shoot", "pull_up_1", "pull_up_2", "stepback", "side_step",
  "off_screen", "relocation", "transition_pullup", "layup", "reverse_layup",
  "euro_step", "floater", "finger_roll", "power_finish", "fadeaway",
  "turnaround", "hook", "post_fade", "free_throw", "putback", "unknown",
]);

export async function PATCH(req: Request, ctx: Ctx) {
  const access = await requireAccess();
  if (!access.ok) return access.response;
  const { id: rawId } = await ctx.params;
  const id = Number(rawId);
  if (!Number.isInteger(id)) return Response.json({ error: "Bad id" }, { status: 400 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const patch: Partial<{ made: boolean; zone: string; shotType: string; source: string }> = {};
  if (typeof body.made === "boolean") patch.made = body.made;
  if (typeof body.zone === "string" && ZONES.has(body.zone)) patch.zone = body.zone;
  if (typeof body.shotType === "string" && TYPES.has(body.shotType)) patch.shotType = body.shotType;
  if (Object.keys(patch).length === 0)
    return Response.json({ error: "Nothing to update" }, { status: 400 });

  const [owned] = await db.select({ id: shots.id }).from(shots).innerJoin(sessions, eq(shots.sessionId, sessions.id)).where(and(eq(shots.id, id), eq(sessions.ownerId, access.user.id)));
  if (!owned) return Response.json({ error: "Not found" }, { status: 404 });
  await db.update(shots).set(patch).where(eq(shots.id, id));
  return Response.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const access = await requireAccess();
  if (!access.ok) return access.response;
  const { id: rawId } = await ctx.params;
  const id = Number(rawId);
  if (!Number.isInteger(id)) return Response.json({ error: "Bad id" }, { status: 400 });
  const [owned] = await db.select({ id: shots.id }).from(shots).innerJoin(sessions, eq(shots.sessionId, sessions.id)).where(eq(shots.id, id)).where(eq(sessions.ownerId, access.user.id));
  if (!owned) return Response.json({ error: "Not found" }, { status: 404 });
  await db.delete(shots).where(eq(shots.id, id));
  return Response.json({ ok: true });
}
