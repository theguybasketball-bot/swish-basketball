import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { sessions, shots } from "@/db/schema";
import { requireAccess } from "@/lib/auth/access";
import { analyze, type Analysis } from "@/lib/insights";
import { rowToShot } from "@/lib/server/queries";
import { summarize } from "@/lib/stats";

export const dynamic = "force-dynamic";

async function narrate(analysis: Analysis, sessionSummary: unknown): Promise<string | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const base = process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1";
  const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.6,
        max_tokens: 220,
        messages: [
          {
            role: "system",
            content:
              "You are an elite basketball shooting coach. Given a player's shot-type statistics, write a short, encouraging, specific coaching note (max 70 words, no bullet points, no markdown). Name the most important weakness and give one concrete technical cue. Be honest when sample sizes are small. The app separately displays a 3-drill plan, so do not invent drills.",
          },
          {
            role: "user",
            content: JSON.stringify({
              session: sessionSummary,
              baselinePct: analysis.baselinePct,
              weakest: analysis.weakest,
              strongest: analysis.strongest,
              breakdown: analysis.items.map((i) => ({
                shot: i.label,
                allTime: `${i.makes}/${i.attempts}`,
                thisSession: `${i.sessionMakes}/${i.sessionAttempts}`,
                delta: i.delta,
              })),
            }),
          },
        ],
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return json.choices?.[0]?.message?.content?.trim() ?? null;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const access = await requireAccess();
  if (!access.ok) return access.response;
  const url = new URL(req.url);
  const raw = url.searchParams.get("sessionId");
  let sessionId: number;
  if (raw === null) {
    // no id given: analyse the most recent session
    const [latest] = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.ownerId, access.user.id))
      .orderBy(desc(sessions.startedAt))
      .limit(1);
    if (!latest) return Response.json({ analysis: null, narrative: null, sessionId: null });
    sessionId = latest.id;
  } else {
    sessionId = Number(raw);
    if (!Number.isInteger(sessionId))
      return Response.json({ error: "Bad sessionId" }, { status: 400 });
  }

  const [ownedSession] = await db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.ownerId, access.user.id))).limit(1);
  if (!ownedSession) return Response.json({ error: "Not found" }, { status: 404 });
  const ownedSessions = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.ownerId, access.user.id));
  const ownedIds = ownedSessions.map((s) => s.id);
  const historyIds = ownedIds.filter((id) => id !== sessionId);
  const [sessionRows, historyRows] = await Promise.all([
    db.select().from(shots).where(eq(shots.sessionId, sessionId)),
    historyIds.length ? db.select().from(shots).where(inArray(shots.sessionId, historyIds)) : Promise.resolve([]),
  ]);
  const sessionShots = sessionRows.map(rowToShot);
  const history = historyRows.map(rowToShot);

  const analysis = analyze(sessionShots, history);
  const narrative = await narrate(analysis, summarize(sessionShots).overall);

  return Response.json({
    sessionId,
    analysis,
    narrative,
    engine: narrative ? "Shot IQ + LLM coach" : "Shot IQ",
  });
}
