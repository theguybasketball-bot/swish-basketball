import { eq, or } from "drizzle-orm";
import { db } from "@/db";
import { arqosAccess } from "@/db/schema";
import { auth } from "@/lib/auth/server";

export type AccessUser = {
  id: string;
  email: string;
  name?: string | null;
};

export type AccessResult =
  | { ok: true; user: AccessUser; role: "owner" | "tester" }
  | { ok: false; response: Response };

export async function requireAccess(): Promise<AccessResult> {
  const { data: session } = await auth.getSession();
  const user = session?.user;
  if (!user?.id || !user.email) {
    return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const email = user.email.trim().toLowerCase();
  const [row] = await db
    .select()
    .from(arqosAccess)
    .where(or(eq(arqosAccess.userId, user.id), eq(arqosAccess.email, email)))
    .limit(1);

  const ownerEmail = (process.env.ARQOS_OWNER_EMAIL ?? "").trim().toLowerCase();
  if (email === ownerEmail || row?.role === "owner") {
    if (row && row.userId !== user.id) {
      await db.update(arqosAccess).set({ userId: user.id }).where(eq(arqosAccess.userId, row.userId));
    }
    return { ok: true, user: { id: user.id, email, name: user.name }, role: "owner" };
  }

  const [settings] = await db
    .select()
    .from(arqosAccess)
    .where(eq(arqosAccess.userId, "__settings__"))
    .limit(1);

  if (!settings?.isActive || (row && (!row.isActive || row.role !== "tester"))) {
    return { ok: false, response: Response.json({ error: "Arqos beta access is disabled or this account has been revoked" }, { status: 403 }) };
  }

  // Open registration: create a tester record for each authenticated new user.
  // Existing inactive records remain blocked, so the owner can revoke access.
  if (!row) {
    await db.insert(arqosAccess).values({
      userId: user.id,
      email,
      role: "tester",
      isActive: true,
    }).onConflictDoNothing();
  } else if (row.userId !== user.id) {
    await db.update(arqosAccess).set({ userId: user.id }).where(eq(arqosAccess.userId, row.userId));
  }

  return { ok: true, user: { id: user.id, email, name: user.name }, role: "tester" };
}

export async function requireOwner() {
  const access = await requireAccess();
  if (!access.ok) return access;
  if (access.role !== "owner") {
    return { ok: false as const, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return access;
}

export async function isInvitedEmail(rawEmail: string) {
  const email = rawEmail.trim().toLowerCase();
  if (!email || !email.includes("@")) return false;
  if (email === (process.env.ARQOS_OWNER_EMAIL ?? "").trim().toLowerCase()) return true;
  const [row] = await db.select().from(arqosAccess).where(eq(arqosAccess.email, email)).limit(1);
  const [settings] = await db.select().from(arqosAccess).where(eq(arqosAccess.userId, "__settings__")).limit(1);
  return !!settings?.isActive && (!row || (row.role === "tester" && row.isActive));
}
