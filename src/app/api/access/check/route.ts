import { isInvitedEmail } from "@/lib/auth/access";

export async function GET(req: Request) {
  const email = new URL(req.url).searchParams.get("email") ?? "";
  const invited = await isInvitedEmail(email);
  return Response.json({ invited });
}
