"use client";

import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";

export default function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signingUp = mode === "sign-up";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = signingUp
        ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
        : await authClient.signIn.email({ email: email.trim(), password });
      if (result.error) {
        setError(result.error.message || "Could not authenticate. Check your details and try again.");
        return;
      }
      window.location.assign("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center px-5 py-12">
      <section className="glass w-full rounded-[32px] p-7">
        <p className="eyebrow">SWISH PLAYER ACCOUNT</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight">{signingUp ? "Create account" : "Welcome back"}</h1>
        <p className="mt-2 text-sm text-white/55">
          {signingUp ? "Save your workouts privately and track your progress." : "Sign in to see your shooting history."}
        </p>
        <form onSubmit={submit} className="mt-8 flex flex-col gap-4">
          {signingUp && (
            <label className="flex flex-col gap-2 text-sm text-white/65">
              Name
              <input
                required
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-white outline-none focus:border-white/35"
                placeholder="Your name"
              />
            </label>
          )}
          <label className="flex flex-col gap-2 text-sm text-white/65">
            Email
            <input
              required
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-white outline-none focus:border-white/35"
              placeholder="you@example.com"
            />
          </label>
          <label className="flex flex-col gap-2 text-sm text-white/65">
            Password
            <input
              required
              minLength={8}
              type="password"
              autoComplete={signingUp ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-white outline-none focus:border-white/35"
              placeholder="At least 8 characters"
            />
          </label>
          {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
          <button
            disabled={busy}
            className="press mt-2 rounded-2xl bg-white px-5 py-3.5 font-semibold text-black disabled:opacity-50"
          >
            {busy ? "Please wait…" : signingUp ? "Create account" : "Sign in"}
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-white/50">
          {signingUp ? "Already have an account? " : "New to Swish? "}
          <Link className="font-semibold text-white underline underline-offset-4" href={signingUp ? "/auth/sign-in" : "/auth/sign-up"}>
            {signingUp ? "Sign in" : "Create one"}
          </Link>
        </p>
      </section>
    </main>
  );
}
