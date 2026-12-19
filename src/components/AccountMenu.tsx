"use client";

import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth/client";

type Player = { name?: string | null; email?: string | null };

export default function AccountMenu() {
  const [player, setPlayer] = useState<Player | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    authClient.getSession().then(({ data }) => {
      if (active) setPlayer(data?.user ?? null);
    }).catch(() => {
      if (active) setPlayer(null);
    });
    return () => { active = false; };
  }, []);

  async function signOut() {
    setBusy(true);
    try {
      await authClient.signOut();
      window.location.assign("/auth/sign-in");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-1 flex items-center gap-2">
      <span className="max-w-[120px] truncate text-[11px] text-white/45">
        {player?.name || player?.email || "Player"}
      </span>
      <button
        onClick={signOut}
        disabled={busy}
        className="rounded-full border border-white/15 px-3 py-2 text-[11px] font-medium text-white/70 disabled:opacity-50"
      >
        {busy ? "…" : "Sign out"}
      </button>
    </div>
  );
}
