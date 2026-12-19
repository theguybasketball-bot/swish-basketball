"use client";

import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { authClient } from "@/lib/auth/client";

function VerifyForm(){
 const params=useSearchParams();const router=useRouter();const email=params.get("email")??"";
 const [otp,setOtp]=useState("");const [error,setError]=useState("");const [busy,setBusy]=useState(false);const [sent,setSent]=useState(false);
 async function verify(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");try{const r=await authClient.emailOtp.verifyEmail({email,otp});if(r.error)throw new Error(r.error.message||"Invalid verification code");setSent(true);setTimeout(()=>router.replace("/auth/sign-in"),1200);}catch(err){setError(err instanceof Error?err.message:"Verification failed");}finally{setBusy(false);}}
 async function resend(){setBusy(true);setError("");try{const r=await authClient.emailOtp.sendVerificationOtp({email,type:"email-verification"});if(r.error)throw new Error(r.error.message||"Could not resend code");setSent(true);}catch(err){setError(err instanceof Error?err.message:"Could not resend code");}finally{setBusy(false);}}
 return <main className="flex min-h-screen items-center justify-center bg-black px-6 text-white"><form onSubmit={verify} className="glass w-full max-w-sm rounded-[28px] p-6"><p className="eyebrow">ARQOS EMAIL VERIFICATION</p><h1 className="mt-2 text-3xl font-bold">Check your inbox.</h1><p className="mt-2 text-sm text-white/50">Enter the verification code sent to {email}.</p><input required inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={e=>setOtp(e.target.value)} className="mt-6 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-4 text-center text-xl tracking-[0.3em]"/>{error&&<p className="mt-4 text-sm text-red-300">{error}</p>}{sent&&<p className="mt-4 text-sm text-green-300">Email verified. You can now sign in.</p>}<button disabled={busy||sent} className="mt-5 w-full rounded-full bg-white py-3 font-semibold text-black">{busy?"Checking…":"Verify email"}</button><button type="button" disabled={busy} onClick={resend} className="mt-3 w-full py-2 text-sm text-white/50">Resend code</button><Link href="/auth/sign-in" className="mt-3 block text-center text-sm text-white/50">Back to sign in</Link></form></main>;
}
export default function VerifyEmailPage(){return <Suspense><VerifyForm/></Suspense>;}
