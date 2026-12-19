import { notFound } from "next/navigation";
import SummaryClient from "@/components/SummaryClient";

export const metadata = { title: "Workout summary — Arqos" };

export default async function SummaryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) notFound();
  return <SummaryClient id={n} />;
}
