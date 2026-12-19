"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";

type Tester = { email: string; isActive: boolean; createdAt: string };

export default function AdminPage() {
  const router = useRouter();
  const [testers, setTesters] = useState<Tester[]>([]);
  const [beta, setBeta] = useState(false);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await fetch("/api/admin/testers", { cache: "no-store" });
    if (response.status === 401 || response.status === 403) {
      router.replace("/");
      return;
    }
    const data = await response.json();
    setTesters(data.testers ?? []);
    setBeta(!!data.betaEnabled);
  }

  useEffect(() => {
    void load();
  }, []);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/testers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not invite tester");
      setEmail("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invite failed");
    } finally {
      setBusy(false);
    }
  }

  async function updateAccess(body: object) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/testers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Update failed");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await authClient.signOut();
    router.replace("/auth/sign-in");
  }

  return (
    <main className="mx-auto min-h-screen max-w-xl px-5 py-8 text-white">
      <header className="flex items-center justify-between">
        <div>
          <p className="eyebrow">ARQOS OWNER CONSOLE</p>
          <h1 className="mt-1 text-3xl font-bold">Beta access</h1>
        </div>
        <button onClick={signOut} className="rounded-full bg-white/10 px-4 py-2 text-sm">
          Sign out
        </button>
      </header>

      <section className="glass mt-6 rounded-[26px] p-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="font-semibold">Global beta access</p>
            <p className="mt-1 text-sm text-white/50">
              Turn this off to block every tester. Your owner account remains active.
            </p>
          </div>
          <button
            disabled={busy}
            onClick={() => void updateAccess({ betaEnabled: !beta })}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${beta ? "bg-green-400 text-black" : "bg-red-400 text-black"}`}
          >
            {beta ? "Enabled" : "Disabled"}
          </button>
        </div>
      </section>

      <section className="glass mt-4 rounded-[26px] p-5">
        <h2 className="font-semibold">Invite a tester</h2>
        <p className="mt-1 text-sm text-white/50">
          Add the email address they will use to create their Arqos account.
        </p>
        <form onSubmit={add} className="mt-4 flex gap-2">
          <input
            required
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="friend@example.com"
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm"
          />
          <button disabled={busy} className="rounded-xl bg-white px-4 py-3 text-sm font-semibold text-black">
            Invite
          </button>
        </form>
        {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
      </section>

      <section className="glass mt-4 rounded-[26px] p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Testers</h2>
          <span className="text-xs text-white/40">{testers.length} invited</span>
        </div>
        <div className="mt-3 divide-y divide-white/10">
          {testers.map((tester) => (
            <div key={tester.email} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm">{tester.email}</p>
                <p className={`mt-1 text-xs ${tester.isActive ? "text-green-300" : "text-white/35"}`}>
                  {tester.isActive ? "Access active" : "Access revoked"}
                </p>
              </div>
              <button
                disabled={busy}
                onClick={() => void updateAccess({ email: tester.email, isActive: !tester.isActive })}
                className="shrink-0 rounded-full bg-white/10 px-3 py-2 text-xs font-semibold"
              >
                {tester.isActive ? "Revoke" : "Restore"}
              </button>
            </div>
          ))}
          {testers.length === 0 && (
            <p className="py-4 text-sm text-white/40">No testers invited yet.</p>
          )}
        </div>
      </section>

      <Link href="/" className="mt-6 block text-center text-sm text-white/50">
        Back to Arqos
      </Link>
    </main>
  );
}
