"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Analysis, Insight } from "@/lib/insights";
import { fmtPct, tierFor, summarize, type Baseline } from "@/lib/stats";
import {
  SHOT_TYPE_LABEL,
  SHOT_TYPE_SHORT,
  SHOT_TYPES,
  TIER_COLOR,
  TIER_LABEL,
  ZONE_LABEL,
  type SessionSummaryRow,
  type ShotRecord,
  type ShotType,
  type Tally,
} from "@/lib/types";
import { ChevronIcon, SparkIcon } from "./icons";
import { Ring } from "./Ring";

interface SessionPayload {
  session: SessionSummaryRow;
  shots: ShotRecord[];
  baseline: Baseline;
}

interface InsightPayload {
  analysis: Analysis | null;
  narrative: string | null;
  engine: string;
}

const TYPE_ORDER: ShotType[] = SHOT_TYPES;

export default function SummaryClient({ id }: { id: number }) {
  const router = useRouter();
  const [data, setData] = useState<SessionPayload | null>(null);
  const [missing, setMissing] = useState(false);
  const [insights, setInsights] = useState<InsightPayload | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const loadInsights = useCallback(async () => {
    try {
      const r = await fetch(`/api/insights?sessionId=${id}`, { cache: "no-store" });
      setInsights((await r.json()) as InsightPayload);
    } catch {
      setInsights(null);
    } finally {
      setInsightsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const res = await fetch(`/api/sessions/${id}`, { cache: "no-store" });
      if (!alive) return;
      if (res.status === 404) {
        setMissing(true);
        return;
      }
      setData((await res.json()) as SessionPayload);
    })();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadInsights();
    return () => {
      alive = false;
    };
  }, [id, loadInsights]);

  const shots = useMemo(() => data?.shots ?? [], [data]);
  const summary = useMemo(() => summarize(shots), [shots]);

  const toggleShot = async (s: ShotRecord) => {
    if (!s.id || !data) return;
    setData({
      ...data,
      shots: data.shots.map((x) => (x.id === s.id ? { ...x, made: !x.made } : x)),
    });
    await fetch(`/api/shots/${s.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ made: !s.made }),
    });
    void loadInsights();
  };

  const updateShotType = async (s: ShotRecord, shotType: ShotType) => {
    if (!s.id || !data) return;
    setData({
      ...data,
      shots: data.shots.map((x) => (x.id === s.id ? { ...x, shotType } : x)),
    });
    await fetch(`/api/shots/${s.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shotType }),
    });
    void loadInsights();
  };

  const removeShot = async (s: ShotRecord) => {
    if (!s.id || !data) return;
    setSelectedId(null);
    setData({ ...data, shots: data.shots.filter((x) => x.id !== s.id) });
    await fetch(`/api/shots/${s.id}`, { method: "DELETE" });
    void loadInsights();
  };

  const deleteSession = async () => {
    if (!window.confirm("Delete this session permanently?")) return;
    await fetch(`/api/sessions/${id}`, { method: "DELETE" });
    router.replace("/");
  };

  if (missing) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-[20px] font-semibold">Session not found</p>
        <Link href="/" className="press rounded-full bg-white px-6 py-3 text-[15px] font-semibold text-black">
          Back home
        </Link>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/15 border-t-white/70" />
      </main>
    );
  }

  const { session, baseline } = data;
  const pct = summary.overall.pct;
  const tier = pct === null ? null : tierFor(pct, baseline);
  const color = tier ? TIER_COLOR[tier] : "#8e8e93";
  const delta = pct !== null && baseline.calibrated ? pct - baseline.mean : null;
  const started = new Date(session.startedAt);
  const analysis = insights?.analysis ?? null;
  const weakest = analysis?.weakest ?? null;
  const selShot = shots.find((s) => s.id === selectedId) ?? null;
  const insightByKey = new Map<string, Insight>((analysis?.items ?? []).map((i) => [i.key, i]));

  return (
    <main className="mx-auto max-w-md px-5 pb-20">
      <header className="safe-top flex items-center justify-between pb-4 pt-2">
        <Link
          href="/"
          className="press flex items-center gap-0.5 text-[16px] font-medium text-[#0A84FF]"
        >
          <ChevronIcon dir="left" size={20} /> Home
        </Link>
        <p className="text-[13px] font-medium text-white/50">
          {started.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })} ·{" "}
          {started.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
        </p>
      </header>

      <h1 className="text-[34px] font-bold leading-tight tracking-tight">Workout summary</h1>
      <p className="mt-1 text-[14px] text-white/50">
        {summary.overall.attempts} shots
        {session.durationSec > 0 ? ` · ${Math.max(1, Math.round(session.durationSec / 60))} min` : ""}
        {session.isDemo ? " · sample data" : ""}
      </p>

      <div className="mt-5 flex flex-col gap-4">
        {/* Hero */}
        <section className="glass relative overflow-hidden rounded-[32px] p-6">
          <div
            className="pointer-events-none absolute inset-x-0 -top-24 h-64 opacity-60 blur-3xl"
            style={{ background: `radial-gradient(closest-side, ${color}40, transparent)` }}
          />
          <div className="relative flex items-center gap-6">
            <Ring value={pct} size={150} stroke={13} color={color}>
              <span className="text-[44px] font-semibold leading-none tracking-tight">
                {pct === null ? "—" : Math.round(pct)}
                <span className="text-[19px] font-medium text-white/50">%</span>
              </span>
              <span className="mt-1 text-[12px] font-medium text-white/50">
                {summary.overall.makes}/{summary.overall.attempts} made
              </span>
            </Ring>
            <div className="min-w-0 flex-1">
              <p className="eyebrow">Overall shooting</p>
              {tier && (
                <span
                  className="mt-2 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[13px] font-semibold"
                  style={{ background: `${color}22`, color }}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: color }} />
                  {TIER_LABEL[tier]}
                </span>
              )}
              <p className="mt-2.5 text-[13px] leading-snug text-white/55">
                {delta !== null
                  ? `${delta >= 0 ? "+" : ""}${delta.toFixed(1)} pts vs your ${baseline.mean.toFixed(0)}% baseline.`
                  : `Judged on typical benchmarks until your baseline is calibrated (${baseline.sessionsCounted}/${baseline.sessionsNeeded} sessions).`}
              </p>
            </div>
          </div>
        </section>

        {/* Zone cards */}
        <div className="grid grid-cols-3 gap-3">
          <ZoneCard label="Layup / Near" tally={summary.near} color="#0A84FF" colorTo="#64D2FF" />
          <ZoneCard label="Mid-range" tally={summary.mid} color="#FF9F0A" colorTo="#FFD60A" />
          <ZoneCard label="3-Point" tally={summary.three} color="#BF5AF2" colorTo="#FF6BD6" />
        </div>

        {/* AI coach */}
        <section className="glass rounded-[28px] p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#BF5AF2]">
              <SparkIcon size={16} />
              <p className="eyebrow !text-[#BF5AF2]">AI shot coach</p>
            </div>
            {analysis && (
              <span className="text-[11px] text-white/35">
                {insights?.engine} · {analysis.confidence} confidence
              </span>
            )}
          </div>

          {insightsLoading && <p className="mt-3 text-[14px] text-white/50">Analysing your shot types…</p>}

          {analysis && (
            <>
              <h2 className="mt-3 text-[22px] font-semibold leading-snug tracking-tight">{analysis.headline}</h2>
              <p className="mt-1.5 text-[14px] leading-snug text-white/60">{analysis.subline}</p>

              {insights?.narrative && (
                <p className="mt-4 rounded-2xl bg-white/[0.05] p-4 text-[14px] leading-relaxed text-white/80">
                  {insights.narrative}
                </p>
              )}

              {weakest && (
                <div className="mt-4 rounded-2xl border border-[#FF453A]/25 bg-[#FF453A]/[0.08] p-4">
                  <p className="text-[12px] font-semibold uppercase tracking-wider text-[#FF6961]">
                    How to fix it
                  </p>
                  <p className="mt-1.5 text-[14px] leading-snug text-white/80">{weakest.tip}</p>
                  <ul className="mt-3 space-y-1.5">
                    {weakest.drills.map((d) => (
                      <li key={d} className="flex gap-2 text-[13.5px] text-white/65">
                        <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#FF6961]" />
                        {d}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
          {!insightsLoading && !analysis && (
            <p className="mt-3 text-[14px] text-white/50">Not enough data to analyse yet.</p>
          )}
        </section>

        {/* Shot type breakdown */}
        <section className="glass rounded-[28px] p-5">
          <p className="eyebrow">Shot type breakdown</p>
          <div className="mt-4 space-y-4">
            {TYPE_ORDER.filter((t) => summary.byType[t].attempts > 0).map((t) => {
              const tally = summary.byType[t];
              const ins = insightByKey.get(t);
              const sev = ins?.severity;
              const barColor = sev === "weak" ? "#FF453A" : sev === "strong" ? "#30D158" : "#0A84FF";
              return (
                <div key={t}>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="flex items-center gap-2 text-[15px] font-medium">
                      {SHOT_TYPE_LABEL[t]}
                      {sev === "weak" && (
                        <span className="rounded-md bg-[#FF453A]/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#FF6961]">
                          Weak
                        </span>
                      )}
                      {sev === "strong" && (
                        <span className="rounded-md bg-[#30D158]/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#30D158]">
                          Strong
                        </span>
                      )}
                    </p>
                    <p className="text-[14px] tabular-nums text-white/70">
                      <span className="font-semibold text-white">{fmtPct(tally.pct)}</span>{" "}
                      <span className="text-white/40">
                        {tally.makes}/{tally.attempts}
                      </span>
                    </p>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(3, tally.pct ?? 0)}%`,
                        background: `linear-gradient(90deg, ${barColor}aa, ${barColor})`,
                        transition: "width 0.8s cubic-bezier(0.22,1,0.36,1)",
                      }}
                    />
                  </div>
                  {ins && (
                    <p className="mt-1.5 text-[12px] text-white/40">
                      All-time {fmtPct(ins.pct)} ({ins.makes}/{ins.attempts}) ·{" "}
                      {ins.delta >= 0 ? "+" : ""}
                      {ins.delta.toFixed(1)} pts vs your average
                    </p>
                  )}
                </div>
              );
            })}
            {summary.overall.attempts === 0 && (
              <p className="text-[14px] text-white/45">No shots in this session.</p>
            )}
          </div>
        </section>

        {/* Shot log */}
        <section className="glass rounded-[28px] p-5">
          <div className="flex items-center justify-between">
            <p className="eyebrow">Shot log</p>
            <p className="text-[11.5px] text-white/35">Tap a shot to review or correct it</p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {shots.map((s, i) => {
              const c = s.made ? "#30D158" : "#FF453A";
              const sel = s.id === selectedId;
              return (
                <button
                  key={s.id ?? i}
                  onClick={() => setSelectedId(sel ? null : (s.id ?? null))}
                  aria-label={`Shot ${i + 1} ${s.made ? "made" : "missed"}`}
                  className="press flex h-9 w-9 items-center justify-center rounded-full text-[12px] font-semibold"
                  style={{
                    background: `${c}26`,
                    border: `1.6px solid ${c}`,
                    color: c,
                    boxShadow: sel ? "0 0 0 3px rgba(255,255,255,0.9)" : undefined,
                  }}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          {selShot && (
            <div className="pop-in mt-4 rounded-2xl bg-white/[0.06] p-4">
              <p className="text-[15px] font-semibold">
                {selShot.made ? "Made" : "Missed"} ·{" "}
                {selShot.zone !== "unknown" ? ZONE_LABEL[selShot.zone] : "Zone unknown"}
              </p>
              <p className="mt-1 text-[13px] text-white/55">
                {SHOT_TYPE_SHORT[selShot.shotType]}
                {selShot.distanceFt ? ` · ~${selShot.distanceFt.toFixed(0)} ft` : ""}
                {selShot.shotType !== "unknown" ? ` · ${selShot.dribbles} dribble${selShot.dribbles === 1 ? "" : "s"}` : ""}
                {selShot.source === "manual" ? " · added manually" : ""}
              </p>
              <label className="mt-3 block text-[12px] font-medium text-white/50">
                Shot classification
                <select
                  value={selShot.shotType}
                  onChange={(e) => void updateShotType(selShot, e.target.value as ShotType)}
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#242428] px-3 py-3 text-[14px] text-white"
                >
                  {TYPE_ORDER.map((type) => (
                    <option key={type} value={type}>{SHOT_TYPE_LABEL[type]}</option>
                  ))}
                </select>
              </label>
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() => toggleShot(selShot)}
                  className="press rounded-full bg-white/12 px-4 py-2 text-[13px] font-semibold"
                  style={{ background: "rgba(255,255,255,0.12)" }}
                >
                  Mark as {selShot.made ? "missed" : "made"}
                </button>
                <button
                  onClick={() => removeShot(selShot)}
                  className="press rounded-full bg-[#FF453A]/15 px-4 py-2 text-[13px] font-semibold text-[#FF6961]"
                >
                  Remove
                </button>
              </div>
            </div>
          )}
        </section>

        <div className="flex flex-col items-center gap-4 pt-2">
          <Link
            href="/"
            className="press w-full rounded-full bg-white py-4 text-center text-[16px] font-semibold text-black"
          >
            Done
          </Link>
          <button onClick={deleteSession} className="press text-[13px] font-medium text-[#FF6961]/80">
            Delete session
          </button>
        </div>
      </div>
    </main>
  );
}

function ZoneCard({
  label,
  tally,
  color,
  colorTo,
}: {
  label: string;
  tally: Tally;
  color: string;
  colorTo: string;
}) {
  return (
    <div className="glass flex flex-col items-center rounded-[24px] px-2 py-4">
      <Ring value={tally.pct} size={78} stroke={7} color={color} colorTo={colorTo}>
        <span className="text-[19px] font-semibold">
          {tally.pct === null ? "—" : Math.round(tally.pct)}
          {tally.pct !== null && <span className="text-[10px] text-white/50">%</span>}
        </span>
      </Ring>
      <p className="mt-2.5 text-center text-[12px] font-semibold leading-tight">{label}</p>
      <p className="mt-0.5 text-[11.5px] text-white/45">
        {tally.attempts > 0 ? `${tally.makes}/${tally.attempts}` : "no shots"}
      </p>
    </div>
  );
}
