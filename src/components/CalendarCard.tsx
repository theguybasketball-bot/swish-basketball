"use client";

import { useMemo, useState } from "react";
import { tierFor, type Baseline, type DayAgg } from "@/lib/stats";
import { TIER_COLOR, TIER_LABEL, type Tier } from "@/lib/types";
import { ChevronIcon } from "./icons";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DOW = ["S", "M", "T", "W", "T", "F", "S"];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function CalendarCard({
  days,
  baseline,
  today,
  selected,
  onSelect,
}: {
  days: Record<string, DayAgg>;
  baseline: Baseline;
  today: string;
  selected: string | null;
  onSelect: (date: string | null) => void;
}) {
  const [ty, tm] = today.split("-").map(Number);
  const [view, setView] = useState({ y: ty, m: tm - 1 });

  const cells = useMemo(() => {
    const first = new Date(view.y, view.m, 1).getDay();
    const count = new Date(view.y, view.m + 1, 0).getDate();
    const arr: (number | null)[] = Array(first).fill(null);
    for (let d = 1; d <= count; d++) arr.push(d);
    return arr;
  }, [view]);

  const atCurrent = view.y === ty && view.m === tm - 1;
  const shift = (delta: number) => {
    setView((v) => {
      const d = new Date(v.y, v.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };

  const monthDays = Object.values(days).filter((d) => {
    const [y, m] = d.date.split("-").map(Number);
    return y === view.y && m - 1 === view.m;
  });
  const monthAtt = monthDays.reduce((a, d) => a + d.attempts, 0);
  const monthMk = monthDays.reduce((a, d) => a + d.makes, 0);

  return (
    <section className="glass rounded-[28px] p-5">
      <div className="flex items-center justify-between">
        <div>
          <p className="eyebrow">Calendar</p>
          <h2 className="mt-0.5 text-[22px] font-semibold tracking-tight">
            {MONTHS[view.m]} <span className="text-white/40">{view.y}</span>
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => shift(-1)}
            aria-label="Previous month"
            className="press flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.07] text-white/80"
          >
            <ChevronIcon dir="left" size={16} />
          </button>
          <button
            onClick={() => shift(1)}
            disabled={atCurrent}
            aria-label="Next month"
            className="press flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.07] text-white/80 disabled:opacity-25"
          >
            <ChevronIcon size={16} />
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-7 gap-y-1.5">
        {DOW.map((d, i) => (
          <div key={i} className="pb-1 text-center text-[11px] font-semibold text-white/35">
            {d}
          </div>
        ))}
        {cells.map((d, i) => {
          if (d === null) return <div key={`e${i}`} />;
          const date = `${view.y}-${pad(view.m + 1)}-${pad(d)}`;
          const agg = days[date];
          const isToday = date === today;
          const isSel = selected === date;
          const future = date > today;
          let tier: Tier | null = null;
          let color = "";
          if (agg) {
            tier = tierFor(agg.pct, baseline);
            color = TIER_COLOR[tier];
          }
          return (
            <button
              key={date}
              onClick={() => agg && onSelect(isSel ? null : date)}
              disabled={!agg}
              aria-label={agg ? `${date}: ${Math.round(agg.pct)}% (${tier && TIER_LABEL[tier]})` : date}
              className="flex flex-col items-center gap-1 py-0.5 disabled:cursor-default"
            >
              <span
                className={`text-[10.5px] font-medium leading-none ${
                  isToday ? "text-white" : future ? "text-white/20" : "text-white/45"
                }`}
              >
                {d}
              </span>
              <span
                className="flex h-[38px] w-[38px] items-center justify-center rounded-full text-[13px] font-semibold transition-transform"
                style={
                  agg
                    ? {
                        background: `${color}26`,
                        border: `1.8px solid ${color}`,
                        color,
                        boxShadow: isSel ? `0 0 0 3px rgba(255,255,255,0.9)` : `0 0 14px ${color}30`,
                        transform: isSel ? "scale(1.06)" : undefined,
                      }
                    : {
                        background: isToday ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.035)",
                        border: isToday ? "1.5px dashed rgba(255,255,255,0.4)" : "1.5px solid transparent",
                      }
                }
              >
                {agg ? Math.round(agg.pct) : ""}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-white/60">
          {(["poor", "average", "good"] as Tier[]).map((t) => (
            <span key={t} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: TIER_COLOR[t] }} />
              {t === "poor" ? "Poor" : t === "average" ? "Average" : "Better than avg"}
            </span>
          ))}
        </div>
        {monthAtt > 0 && (
          <span className="text-[12px] text-white/45">
            Month: {monthMk}/{monthAtt} · {Math.round((monthMk / monthAtt) * 100)}%
          </span>
        )}
      </div>
      <p className="mt-2 text-[11.5px] leading-snug text-white/40">
        {baseline.calibrated
          ? `Colours are relative to your own baseline of ${baseline.mean.toFixed(0)}% FG (poor below ${baseline.poorBelow.toFixed(0)}%, better than average above ${baseline.goodAbove.toFixed(0)}%).`
          : `Calibrating your baseline: ${baseline.sessionsCounted}/${baseline.sessionsNeeded} sessions. Until then: poor < ${baseline.poorBelow}%, better than average > ${baseline.goodAbove}%.`}
      </p>
    </section>
  );
}
