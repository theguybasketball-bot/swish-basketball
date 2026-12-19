"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";

export default function SignUpPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const clean = email.trim().toLowerCase();
      if (password.length < 8) throw new Error("Use a password with at least 8 characters.");
      const result = await authClient.signUp.email({
        email: clean, password, name: name.trim() || clean.split("@")[0],
      });
      if (result.error) throw new Error(result.error.message || "Couldn't create account.");
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create account.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="flex min-h-screen items-center justify-center bg-black px-6 text-white"><form onSubmit={submit} className="glass w-full max-w-sm rounded-[28px] p-6"><p className="eyebrow">ARQOS</p><h1 className="mt-2 text-3xl font-bold">Create account.</h1><p className="mt-2 text-sm text-white/50">Create your free Arqos account to start tracking your shooting.</p><label className="mt-6 block text-sm text-white/70">Name<input value={name} onChange={e=>setName(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3" /></label><label className="mt-4 block text-sm text-white/70">Email<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3" /></label><label className="mt-4 block text-sm text-white/70">Password<input required minLength={8} type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3" /></label>{error&&<p role="alert" className="mt-4 rounded-xl bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}<button disabled={busy} className="mt-6 w-full rounded-full bg-white py-3 font-semibold text-black disabled:opacity-50">{busy?"Creating…":"Create account"}</button><p className="mt-4 text-center text-sm text-white/50">Already registered? <Link href="/auth/sign-in" className="text-white">Sign in</Link></p></form></main>;
}
