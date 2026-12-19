"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { CalendarCard } from "@/components/CalendarCard";
import { ChevronIcon, PlusIcon, SparkIcon } from "@/components/icons";
import { Ring } from "@/components/Ring";
import { StreakCard } from "@/components/StreakCard";
import type { Analysis } from "@/lib/insights";
import {
  addDays,
  aggregateDays,
  computeBaseline,
  computeStreak,
  fmtPct,
  localDateString,
  tierFor,
} from "@/lib/stats";
import {
  TIER_COLOR,
  TIER_LABEL,
  type SessionSummaryRow,
  type Tally,
} from "@/lib/types";

function parseLocal(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function dayLabel(date: string, today: string) {
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  return parseLocal(date).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function sumTally(list: Tally[]): Tally {
  const attempts = list.reduce((a, t) => a + t.attempts, 0);
  const makes = list.reduce((a, t) => a + t.makes, 0);
  return { attempts, makes, pct: attempts ? Math.round((makes / attempts) * 1000) / 10 : null };
}

export default function Home() {
  const router = useRouter();
  const [role, setRole] = useState<"owner" | "tester" | null>(null);
  const [sessions, setSessions] = useState<SessionSummaryRow[] | null>(null);
  const [today, setToday] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [coach, setCoach] = useState<{ sessionId: number; analysis: Analysis } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const accessRes = await fetch("/api/access/me", { cache: "no-store" });
      if (!accessRes.ok) { router.replace("/auth/sign-in"); return; }
      const accessJson = await accessRes.json() as { role: "owner" | "tester" };
      setRole(accessJson.role);
      const res = await fetch("/api/sessions", { cache: "no-store" });
      const json = (await res.json()) as { sessions: SessionSummaryRow[] };
      setToday(localDateString());
      setSessions(json.sessions);
      if (json.sessions.length > 0) {
        const r = await fetch("/api/insights", { cache: "no-store" });
        const j = (await r.json()) as { sessionId: number | null; analysis: Analysis | null };
        setCoach(j.analysis && j.sessionId ? { sessionId: j.sessionId, analysis: j.analysis } : null);
      } else {
        setCoach(null);
      }
    } catch {
      setToday(localDateString());
      setSessions([]);
    }
  }, [router]);

  useEffect(() => {
    // initial data fetch on mount; state is only set after the awaited requests resolve
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const days = useMemo(() => aggregateDays(sessions ?? []), [sessions]);
  const baseline = useMemo(() => computeBaseline(sessions ?? []), [sessions]);
  const streak = useMemo(
    () => (today ? computeStreak(Object.keys(days), today) : null),
    [days, today],
  );

  const loadDemo = async () => {
    setBusy(true);
    await fetch("/api/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ today: localDateString(), tzOffset: new Date().getTimezoneOffset() }),
    });
    await load();
    setBusy(false);
  };
  const clearDemo = async () => {
    setBusy(true);
    await fetch("/api/demo", { method: "DELETE" });
    setSelected(null);
    await load();
    setBusy(false);
  };

  if (!sessions || !today || !streak) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md items-center justify-center px-5">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/15 border-t-white/70" />
      </main>
    );
  }

  const dayKeys = Object.keys(days).sort();
  const heroDate = dayKeys[dayKeys.length - 1] ?? null;
  const hero = heroDate ? days[heroDate] : null;
  const heroTier = hero ? tierFor(hero.pct, baseline) : null;
  const heroColor = heroTier ? TIER_COLOR[heroTier] : "#8e8e93";
  const heroNear = hero ? sumTally(hero.sessions.map((s) => s.summary.near)) : null;
  const heroThree = hero ? sumTally(hero.sessions.map((s) => s.summary.three)) : null;

  const weekStart = addDays(today, -6);
  const weekShots = Object.values(days)
    .filter((d) => d.date >= weekStart && d.date <= today)
    .reduce((a, d) => a + d.attempts, 0);

  const selDay = selected ? days[selected] : null;
  const hasDemo = sessions.some((s) => s.isDemo);
  const dateHeader = parseLocal(today).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <main className="mx-auto max-w-md px-5 pb-16">
      {/* Header */}
      <header className="safe-top flex items-start justify-between pb-5 pt-2">
        <div>
          <p className="eyebrow">{dateHeader}</p>
          <h1 className="mt-1 text-[36px] font-bold leading-none tracking-tight">Arqos</h1>
        </div>
        <div className="flex items-center gap-2">
        {role === "owner" && <Link href="/admin" className="rounded-full bg-white/10 px-3 py-2 text-[12px] font-semibold">Admin</Link>}
        <button onClick={async () => { await authClient.signOut(); router.replace("/auth/sign-in"); }} className="rounded-full bg-white/10 px-3 py-2 text-[12px] font-semibold">Sign out</button>
        <Link
          href="/session"
          aria-label="Start a shooting session"
          className="press mt-1 flex h-10 w-10 items-center justify-center rounded-full bg-white text-black shadow-[0_6px_24px_-6px_rgba(255,255,255,0.45)]"
        >
          <PlusIcon size={20} />
        </Link>
        </div>
      </header>

      <div className="flex flex-col gap-4">
        {/* Hero (Whoop-style rings) */}
        <section className="glass relative overflow-hidden rounded-[32px] p-5 pb-6">
          <div
            className="pointer-events-none absolute inset-x-0 -top-24 h-64 opacity-60 blur-3xl"
            style={{ background: `radial-gradient(closest-side, ${heroColor}40, transparent)` }}
          />
          <div className="relative flex items-center justify-between">
            <p className="eyebrow">Shooting score</p>
            {hero && heroDate && (
              <p className="text-[12px] font-medium text-white/50">{dayLabel(heroDate, today)}</p>
            )}
          </div>

          <div className="relative mt-4 flex items-center justify-between">
            <div className="flex flex-col items-center gap-2">
              <Ring value={heroNear?.pct ?? null} size={76} stroke={7} color="#0A84FF" colorTo="#64D2FF">
                <span className="text-[18px] font-semibold">
                  {heroNear?.pct != null ? Math.round(heroNear.pct) : "—"}
                  {heroNear?.pct != null && <span className="text-[10px] text-white/50">%</span>}
                </span>
              </Ring>
              <span className="text-[11px] font-medium text-white/55">Near basket</span>
            </div>

            <div className="flex flex-col items-center">
              <Ring
                value={hero ? hero.pct : null}
                size={156}
                stroke={13}
                color={heroColor}
                colorTo={heroTier === "good" ? "#A8FF78" : heroTier === "poor" ? "#FF9F7A" : "#FFD60A"}
              >
                {hero ? (
                  <>
                    <span className="text-[46px] font-semibold leading-none tracking-tight">
                      {Math.round(hero.pct)}
                      <span className="text-[20px] font-medium text-white/50">%</span>
                    </span>
                    <span className="mt-1 text-[12px] font-medium text-white/50">
                      {hero.makes}/{hero.attempts} made
                    </span>
                  </>
                ) : (
                  <span className="px-4 text-center text-[13px] font-medium text-white/45">
                    No shots yet
                  </span>
                )}
              </Ring>
            </div>

            <div className="flex flex-col items-center gap-2">
              <Ring value={heroThree?.pct ?? null} size={76} stroke={7} color="#BF5AF2" colorTo="#FF6BD6">
                <span className="text-[18px] font-semibold">
                  {heroThree?.pct != null ? Math.round(heroThree.pct) : "—"}
                  {heroThree?.pct != null && <span className="text-[10px] text-white/50">%</span>}
                </span>
              </Ring>
              <span className="text-[11px] font-medium text-white/55">3-Point</span>
            </div>
          </div>

          <div className="relative mt-5 flex flex-col items-center gap-1.5">
            {heroTier ? (
              <>
                <span
                  className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-semibold"
                  style={{ background: `${heroColor}22`, color: heroColor }}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: heroColor }} />
                  {TIER_LABEL[heroTier]}
                </span>
                <p className="text-[12px] text-white/45">
                  {baseline.calibrated
                    ? `Your baseline is ${baseline.mean.toFixed(0)}% FG`
                    : `Calibrating baseline · ${baseline.sessionsCounted}/${baseline.sessionsNeeded} sessions`}
                </p>
              </>
            ) : (
              <>
                <p className="text-[15px] font-medium text-white/80">Tap + to start your first session</p>
                <p className="text-[12.5px] text-white/45">Point your camera at the hoop. Arqos does the counting.</p>
                <button
                  onClick={loadDemo}
                  disabled={busy}
                  className="press mt-3 rounded-full bg-white/[0.09] px-4 py-2 text-[13px] font-medium text-white/80 disabled:opacity-50"
                >
                  {busy ? "Loading…" : "Preview with sample data"}
                </button>
              </>
            )}
          </div>
        </section>

        {/* Stat tiles */}
        <div className="grid grid-cols-3 gap-3">
          <Tile label="Level" value={baseline.sessionsCounted ? baseline.level : "—"} />
          <Tile label="Baseline" value={baseline.sessionsCounted ? fmtPct(baseline.mean) : "—"} />
          <Tile label="7-day shots" value={String(weekShots)} />
        </div>

        {/* Streak then calendar */}
        <StreakCard streak={streak} />
        <CalendarCard
          days={days}
          baseline={baseline}
          today={today}
          selected={selected}
          onSelect={setSelected}
        />

        {selDay && selected && (
          <section className="glass pop-in rounded-[28px] p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="eyebrow">{dayLabel(selected, today)}</p>
                <p className="mt-0.5 text-[20px] font-semibold tracking-tight">
                  {Math.round(selDay.pct)}% · {selDay.makes}/{selDay.attempts}
                </p>
              </div>
              <span
                className="rounded-full px-3 py-1 text-[12px] font-semibold"
                style={{
                  background: `${TIER_COLOR[tierFor(selDay.pct, baseline)]}22`,
                  color: TIER_COLOR[tierFor(selDay.pct, baseline)],
                }}
              >
                {TIER_LABEL[tierFor(selDay.pct, baseline)]}
              </span>
            </div>
            <div className="mt-3 divide-y divide-white/[0.07]">
              {selDay.sessions.map((s) => (
                <SessionRow key={s.id} s={s} baseline={baseline} />
              ))}
            </div>
          </section>
        )}

        {/* AI coach teaser */}
        {coach && coach.analysis.items.length > 0 && (
          <Link
            href={`/summary/${coach.sessionId}`}
            className="glass press relative block overflow-hidden rounded-[28px] p-5"
          >
            <div className="flex items-center gap-2 text-[#BF5AF2]">
              <SparkIcon size={16} />
              <p className="eyebrow !text-[#BF5AF2]">AI coach</p>
            </div>
            <p className="mt-2 text-[19px] font-semibold leading-snug tracking-tight">
              {coach.analysis.headline}
            </p>
            <p className="mt-1.5 text-[13.5px] leading-snug text-white/55">{coach.analysis.subline}</p>
            <p className="mt-3 flex items-center gap-1 text-[13px] font-medium text-white/80">
              See full breakdown <ChevronIcon size={14} />
            </p>
          </Link>
        )}

        {/* Recent */}
        {sessions.length > 0 && (
          <section className="glass rounded-[28px] p-5">
            <p className="eyebrow">Recent sessions</p>
            <div className="mt-2 divide-y divide-white/[0.07]">
              {sessions.slice(0, 6).map((s) => (
                <SessionRow key={s.id} s={s} baseline={baseline} showDate today={today} />
              ))}
            </div>
          </section>
        )}

        {/* Demo data controls */}
        <div className="flex justify-center pt-2">
          {hasDemo ? (
            <button
              onClick={clearDemo}
              disabled={busy}
              className="press text-[12.5px] font-medium text-white/40 underline-offset-4 hover:underline disabled:opacity-50"
            >
              {busy ? "Clearing…" : "Clear sample data"}
            </button>
          ) : null}
        </div>
      </div>
    </main>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="glass rounded-[22px] px-3.5 py-3.5">
      <p className="eyebrow !text-[10px]">{label}</p>
      <p className="mt-1.5 truncate text-[19px] font-semibold leading-none tracking-tight">{value}</p>
    </div>
  );
}

function SessionRow({
  s,
  baseline,
  showDate,
  today,
}: {
  s: SessionSummaryRow;
  baseline: ReturnType<typeof computeBaseline>;
  showDate?: boolean;
  today?: string;
}) {
  const pct = s.summary.overall.pct ?? 0;
  const color = TIER_COLOR[tierFor(pct, baseline)];
  return (
    <Link href={`/summary/${s.id}`} className="press flex items-center gap-3 py-3">
      <span
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold"
        style={{ background: `${color}22`, color, border: `1.5px solid ${color}` }}
      >
        {Math.round(pct)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium">
          {showDate && today ? `${dayLabel(s.localDate, today)} · ` : ""}
          {timeLabel(s.startedAt)}
          {s.isDemo && <span className="ml-2 rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] text-white/50">SAMPLE</span>}
        </p>
        <p className="text-[12.5px] text-white/45">
          {s.summary.overall.makes}/{s.summary.overall.attempts} made · 3PT {fmtPct(s.summary.three.pct)} ·
          Near {fmtPct(s.summary.near.pct)}
        </p>
      </div>
      <ChevronIcon className="text-white/30" size={16} />
    </Link>
  );
}
