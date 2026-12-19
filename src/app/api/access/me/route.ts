import { requireAccess } from "@/lib/auth/access";

export async function GET() {
  const access = await requireAccess();
  if (!access.ok) return access.response;
  return Response.json({ user: access.user, role: access.role });
}
