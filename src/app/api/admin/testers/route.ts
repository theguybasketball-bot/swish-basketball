import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { arqosAccess } from "@/db/schema";
import { requireOwner } from "@/lib/auth/access";

export async function GET() {
  const owner = await requireOwner();
  if (!owner.ok) return owner.response;
  const testers = await db.select({
    email: arqosAccess.email,
    isActive: arqosAccess.isActive,
    createdAt: arqosAccess.createdAt,
  }).from(arqosAccess).where(eq(arqosAccess.role, "tester")).orderBy(asc(arqosAccess.createdAt));
  const [settings] = await db.select().from(arqosAccess).where(eq(arqosAccess.userId, "__settings__")).limit(1);
  return Response.json({ testers, betaEnabled: settings?.isActive ?? false });
}

export async function POST(req: Request) {
  const owner = await requireOwner();
  if (!owner.ok) return owner.response;
  let body: { email?: string };
  try { body = await req.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  const email = (body.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: "Enter a valid email address" }, { status: 400 });
  }
  if (email === (process.env.ARQOS_OWNER_EMAIL ?? "").toLowerCase()) {
    return Response.json({ error: "The owner already has permanent access" }, { status: 400 });
  }
  try {
    await db.insert(arqosAccess).values({ userId: `pending:${email}`, email, role: "tester", isActive: true });
  } catch {
    return Response.json({ error: "That email is already on the tester list" }, { status: 409 });
  }
  return Response.json({ ok: true }, { status: 201 });
}

export async function PATCH(req: Request) {
  const owner = await requireOwner();
  if (!owner.ok) return owner.response;
  let body: { email?: string; isActive?: boolean; betaEnabled?: boolean };
  try { body = await req.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (typeof body.betaEnabled === "boolean") {
    await db.update(arqosAccess).set({ isActive: body.betaEnabled }).where(eq(arqosAccess.userId, "__settings__"));
    return Response.json({ ok: true, betaEnabled: body.betaEnabled });
  }
  const email = (body.email ?? "").trim().toLowerCase();
  if (!email || typeof body.isActive !== "boolean") {
    return Response.json({ error: "Email and active status are required" }, { status: 400 });
  }
  await db.update(arqosAccess).set({ isActive: body.isActive }).where(and(eq(arqosAccess.email, email), eq(arqosAccess.role, "tester")));
  return Response.json({ ok: true });
}
