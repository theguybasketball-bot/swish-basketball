import { redirect } from "next/navigation";
import SessionRecorder from "@/components/SessionRecorder";
import { requireAccess } from "@/lib/auth/access";

export const metadata = { title: "New session — Arqos" };

export default async function SessionPage() {
  const access = await requireAccess();
  if (!access.ok) redirect("/auth/sign-in");
  return <SessionRecorder />;
}
