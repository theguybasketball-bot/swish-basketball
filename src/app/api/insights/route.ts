import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth/server";
import { sessions, shots } from "@/db/schema";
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
              "You are an elite basketball shooting coach. Given a player's shot-type statistics, write a short, encouraging, specific coaching note (max 70 words, no bullet points, no markdown). Name their weakest shot type and give one concrete fix.",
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
  const user = await getAuthenticatedUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const raw = url.searchParams.get("sessionId");
  let sessionId: number;
  if (raw === null) {
    // no id given: analyse the most recent session
    const [latest] = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, user.id))
      .orderBy(desc(sessions.startedAt))
      .limit(1);
    if (!latest) return Response.json({ analysis: null, narrative: null, sessionId: null });
    sessionId = latest.id;
  } else {
    sessionId = Number(raw);
    if (!Number.isInteger(sessionId))
      return Response.json({ error: "Bad sessionId" }, { status: 400 });
  }

  const [ownedSession] = await db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.userId, user.id)));
  if (!ownedSession) return Response.json({ error: "Not found" }, { status: 404 });
  const userSessions = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, user.id));
  const userSessionIds = userSessions.map((s) => s.id);
  const [sessionRows, historyRows] = await Promise.all([
    db.select().from(shots).where(eq(shots.sessionId, sessionId)),
    userSessionIds.length ? db.select().from(shots).where(and(ne(shots.sessionId, sessionId), inArray(shots.sessionId, userSessionIds))) : Promise.resolve([]),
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
