"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";

export default function SignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [mode, setMode] = useState<"password" | "otp">("otp");
  const [otpSent, setOtpSent] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const clean = email.trim().toLowerCase();
      if (mode === "otp" && !otpSent) {
        const sent = await authClient.emailOtp.sendVerificationOtp({ email: clean, type: "sign-in" });
        if (sent.error) throw new Error(sent.error.message || "Could not send a sign-in code.");
        setOtpSent(true);
        setMessage("Check your inbox for the one-time code.");
        return;
      }

      const result = mode === "otp"
        ? await authClient.signIn.emailOtp({ email: clean, otp })
        : await authClient.signIn.email({ email: clean, password, rememberMe: true });
      if (result.error) throw new Error(result.error.message || "Sign-in failed.");

      const access = await fetch("/api/access/me", { cache: "no-store" });
      if (!access.ok) {
        await authClient.signOut();
        throw new Error("This account doesn't currently have Arqos access. The beta may be paused or access may have been revoked.");
      }
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't sign in. Check your details and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-black px-6 text-white">
      <form onSubmit={submit} className="glass w-full max-w-sm rounded-[28px] p-6">
        <p className="eyebrow">ARQOS BETA</p>
        <h1 className="mt-2 text-3xl font-bold">Welcome back.</h1>
        <p className="mt-2 text-sm text-white/50">Sign in to your personal shooting dashboard.</p>
        <label className="mt-6 block text-sm text-white/70">
          Email
          <input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white" />
        </label>
        <div className="mt-4 flex rounded-xl bg-white/10 p-1">
          <button type="button" onClick={() => { setMode("otp"); setOtpSent(false); setMessage(""); }} className={`flex-1 rounded-lg py-2 text-sm ${mode === "otp" ? "bg-white text-black" : "text-white/70"}`}>Email code</button>
          <button type="button" onClick={() => { setMode("password"); setMessage(""); }} className={`flex-1 rounded-lg py-2 text-sm ${mode === "password" ? "bg-white text-black" : "text-white/70"}`}>Password</button>
        </div>
        {mode === "password"
          ? <label className="mt-4 block text-sm text-white/70">Password<input required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white" /></label>
          : otpSent
            ? <label className="mt-4 block text-sm text-white/70">One-time code<input required inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={e => setOtp(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white" /></label>
            : <p className="mt-3 text-xs text-white/45">We’ll send a one-time code to your email address.</p>}
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
        {message && <p className="mt-4 text-sm text-green-300">{message}</p>}
        <button disabled={busy} className="mt-6 w-full rounded-full bg-white py-3 font-semibold text-black disabled:opacity-50">
          {busy ? "Please wait…" : mode === "otp" && !otpSent ? "Send code" : "Sign in"}
        </button>
        <div className="mt-4 flex justify-between text-sm text-white/50">
          <Link href="/auth/forgot-password">Reset password</Link>
          <Link href="/auth/sign-up">Create account</Link>
        </div>
      </form>
    </main>
  );
}
