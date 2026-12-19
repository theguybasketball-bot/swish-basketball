"use client";

import { useId } from "react";

const FLAME =
  "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z";

export function FireIcon({
  size = 64,
  from,
  to,
  glow,
  animate = true,
  lit = true,
}: {
  size?: number;
  from: string;
  to: string;
  glow: string;
  animate?: boolean;
  lit?: boolean;
}) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={animate && lit ? "flame" : undefined}
      style={{ filter: lit ? `drop-shadow(0 0 ${size * 0.22}px ${glow})` : undefined, overflow: "visible" }}
      aria-hidden
    >
      <defs>
        <linearGradient id={`${id}-o`} x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stopColor={from} />
          <stop offset="100%" stopColor={to} />
        </linearGradient>
        <linearGradient id={`${id}-i`} x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="100%" stopColor={from} stopOpacity="0.9" />
        </linearGradient>
      </defs>
      <path d={FLAME} fill={`url(#${id}-o)`} stroke={`url(#${id}-o)`} strokeWidth="1" strokeLinejoin="round" />
      <path
        d={FLAME}
        fill={`url(#${id}-i)`}
        opacity={lit ? 0.85 : 0.25}
        transform="translate(12 21.2) scale(0.5) translate(-12 -21.2)"
      />
    </svg>
  );
}
