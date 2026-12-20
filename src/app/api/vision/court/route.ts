import { requireAccess } from "@/lib/auth/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL_ID = "basketball-hoop-ball-and-player-5axdt/1";
const MAX_IMAGE_CHARS = 1_200_000;

type RawPrediction = {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  confidence?: number;
  class?: string;
};

export async function POST(req: Request) {
  const access = await requireAccess();
  if (!access.ok) return access.response;

  const apiKey = process.env.ROBOFLOW_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: "Court AI is not configured yet. The app owner must add ROBOFLOW_API_KEY in Vercel." },
      { status: 503 },
    );
  }

  let body: { image?: unknown; width?: unknown; height?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid scan image." }, { status: 400 });
  }

  const image = typeof body.image === "string" ? body.image : "";
  const width = Number(body.width);
  const height = Number(body.height);
  if (
    !image ||
    image.length > MAX_IMAGE_CHARS ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(image) ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 100 ||
    height < 100 ||
    width > 1280 ||
    height > 1280
  ) {
    return Response.json({ error: "The camera frame was invalid or too large." }, { status: 400 });
  }

  try {
    const upstream = await fetch(`https://serverless.roboflow.com/${MODEL_ID}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: image,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });

    const result = (await upstream.json()) as { predictions?: RawPrediction[] };
    if (!upstream.ok) {
      const authFailure = upstream.status === 401 || upstream.status === 403;
      return Response.json(
        { error: authFailure ? "Court AI authentication failed. Check the Roboflow key in Vercel." : "Court AI could not analyse this frame. Try again." },
        { status: authFailure ? 502 : upstream.status },
      );
    }

    const predictions = (Array.isArray(result.predictions) ? result.predictions : [])
      .filter((p) =>
        typeof p.class === "string" &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        Number.isFinite(p.width) &&
        Number.isFinite(p.height) &&
        Number(p.confidence ?? 0) >= 0.35,
      )
      .map((p) => ({
        className: String(p.class),
        confidence: Number(p.confidence ?? 0),
        // Both axes use frame-width units to match Arqos court geometry.
        x: Number(p.x) / width,
        y: Number(p.y) / width,
        w: Number(p.width) / width,
        h: Number(p.height) / width,
      }));

    return Response.json({ predictions, model: MODEL_ID });
  } catch {
    return Response.json({ error: "Court AI timed out or could not be reached. Check the connection and retry." }, { status: 502 });
  }
}
