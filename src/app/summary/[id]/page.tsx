import { notFound, redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth/access";
import SummaryClient from "@/components/SummaryClient";

export const metadata = { title: "Workout summary — Arqos" };

export default async function SummaryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const access = await requireAccess();
  if (!access.ok) redirect("/auth/sign-in");
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) notFound();
  return <SummaryClient id={n} />;
}
