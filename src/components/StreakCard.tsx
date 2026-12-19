"use client";

import { fireStage, type StreakInfo } from "@/lib/stats";
import { FireIcon } from "./FireIcon";

const DOW = ["S", "M", "T", "W", "T", "F", "S"];

function dowOf(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).getDay();
}

export function StreakCard({ streak }: { streak: StreakInfo }) {
  const stage = fireStage(streak.current);
  const lit = streak.current > 0;
  const toNext = stage.nextAt ? stage.nextAt - streak.current : null;

  return (
    <section className="glass rounded-[28px] p-5">
      <div className="flex items-center gap-4">
        <div
          className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-[24px]"
          style={{
            background: lit
              ? `radial-gradient(circle at 50% 70%, ${stage.glow}, transparent 70%)`
              : "rgba(255,255,255,0.04)",
          }}
        >
          <FireIcon size={58} from={stage.from} to={stage.to} glow={stage.glow} lit={lit} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Shooting streak</p>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span
              className="text-[44px] font-semibold leading-none tracking-tight"
              style={{
                backgroundImage: lit ? `linear-gradient(180deg, ${stage.from}, ${stage.to})` : undefined,
                WebkitBackgroundClip: lit ? "text" : undefined,
                backgroundClip: lit ? "text" : undefined,
                color: lit ? "transparent" : "#8e8e93",
              }}
            >
              {streak.current}
            </span>
            <span className="text-[15px] font-medium text-white/60">
              {streak.current === 1 ? "day" : "days"}
            </span>
          </div>
          <p className="mt-1 text-[13px] text-white/55">
            {stage.label}
            {toNext !== null && streak.current > 0 ? ` · ${toNext} to next flame` : ""}
          </p>
        </div>
        <div className="text-right">
          <p className="eyebrow">Best</p>
          <p className="text-[22px] font-semibold leading-tight">{streak.best}</p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-1 rounded-2xl bg-white/[0.04] px-3 py-2.5">
        {streak.last7.map((d, i) => {
          const isToday = i === 6;
          return (
            <div key={d.date} className="flex flex-1 flex-col items-center gap-1.5">
              <span className={`text-[10px] font-semibold ${isToday ? "text-white" : "text-white/40"}`}>
                {DOW[dowOf(d.date)]}
              </span>
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full"
                style={{
                  background: d.shot ? `linear-gradient(160deg, ${stage.from}, ${stage.to})` : "rgba(255,255,255,0.07)",
                  boxShadow: d.shot ? `0 0 10px ${stage.glow}` : undefined,
                  outline: isToday && !d.shot ? "1.5px dashed rgba(255,255,255,0.35)" : undefined,
                  outlineOffset: 2,
                }}
              >
                {d.shot && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                    <path d="M5 12.5l4.5 4.5L19 7.5" stroke="#000" strokeOpacity="0.75" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </span>
            </div>
          );
        })}
      </div>
      {!streak.shotToday && streak.current > 0 && (
        <p className="mt-3 text-center text-[12.5px] text-white/50">
          Shoot today to keep your {streak.current}-day streak alive.
        </p>
      )}
    </section>
  );
}
