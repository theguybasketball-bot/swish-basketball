"use client";

import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";

export default function ForgotPasswordPage(){
 const [email,setEmail]=useState("");const [message,setMessage]=useState("");const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");setMessage("");try{const r=await authClient.requestPasswordReset({email:email.trim().toLowerCase(),redirectTo:"/auth/reset-password"});if(r.error)throw new Error(r.error.message||"Could not send reset email");setMessage("If the account exists, a password-reset email has been sent.");}catch(err){setError(err instanceof Error?err.message:"Could not send reset email");}finally{setBusy(false);}}
 return <main className="flex min-h-screen items-center justify-center bg-black px-6 text-white"><form onSubmit={submit} className="glass w-full max-w-sm rounded-[28px] p-6"><p className="eyebrow">ARQOS ACCOUNT</p><h1 className="mt-2 text-3xl font-bold">Reset password.</h1><label className="mt-6 block text-sm text-white/70">Email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3"/></label>{error&&<p className="mt-4 text-sm text-red-300">{error}</p>}{message&&<p className="mt-4 text-sm text-green-300">{message}</p>}<button disabled={busy} className="mt-6 w-full rounded-full bg-white py-3 font-semibold text-black">{busy?"Sending…":"Send reset email"}</button><Link href="/auth/sign-in" className="mt-4 block text-center text-sm text-white/50">Back to sign in</Link></form></main>;
}
