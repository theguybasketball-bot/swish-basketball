"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";

export default function SignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const result = await authClient.signIn.email({ email: email.trim().toLowerCase(), password });
      if (result.error) throw new Error(result.error.message || "Sign-in failed");
      const access = await fetch("/api/access/me", { cache: "no-store" });
      if (!access.ok) {
        await authClient.signOut();
        throw new Error("This account doesn't currently have Arqos beta access. Ask the owner for an invitation.");
      }
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't sign in. Check your details and try again.");
    } finally { setBusy(false); }
  }

  return <main className="flex min-h-screen items-center justify-center bg-black px-6 text-white"><form onSubmit={submit} className="glass w-full max-w-sm rounded-[28px] p-6"><p className="eyebrow">ARQOS PRIVATE BETA</p><h1 className="mt-2 text-3xl font-bold">Welcome back.</h1><p className="mt-2 text-sm text-white/50">Sign in to your shooting dashboard.</p><label className="mt-6 block text-sm text-white/70">Email<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white" /></label><label className="mt-4 block text-sm text-white/70">Password<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white" /></label>{error && <p role="alert" className="mt-4 rounded-xl bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}<button disabled={busy} className="mt-6 w-full rounded-full bg-white py-3 font-semibold text-black disabled:opacity-50">{busy?"Signing in…":"Sign in"}</button><div className="mt-4 flex justify-between text-sm text-white/50"><Link href="/auth/forgot-password">Forgot password?</Link><Link href="/auth/sign-up">Create account</Link></div></form></main>;
}
