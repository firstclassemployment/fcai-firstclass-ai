"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiPost } from "@/lib/client";
import BrandLogo from "@/components/BrandLogo";

function MailIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-10 6L2 7" />
    </svg>
  );
}
function PhoneIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="7" y="2" width="10" height="20" rx="2" />
      <path d="M12 18h.01" />
    </svg>
  );
}

const inputCls = "w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 sm:py-2.5 sm:text-sm";
const labelCls = "mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500";
const submitCls = "min-h-[48px] w-full rounded-lg bg-brand-600 py-3 text-base font-bold text-white hover:bg-brand-500 disabled:opacity-50 sm:py-2.5 sm:text-sm";

export default function LoginPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"email" | "mobile">("email");
  const [email, setEmail] = useState("admin@firstclassemployment.com");
  const [password, setPassword] = useState("");
  const [mobile, setMobile] = useState("");
  const [otpEmail, setOtpEmail] = useState("");
  const [channel, setChannel] = useState<"sms" | "email">("sms");
  const [otpStep, setOtpStep] = useState(false);
  const [otp, setOtp] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  async function submitEmail(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setMsg(""); setBusy(true);
    try {
      await apiPost("/api/auth/login", { email, password });
      router.push("/dashboard"); router.refresh();
    } catch (ex: any) { setErr(ex.message || "Sign-in failed"); } finally { setBusy(false); }
  }

  async function requestOtp(ev?: React.FormEvent) {
    if (ev) ev.preventDefault();
    setErr(""); setMsg(""); setBusy(true);
    try {
      const r = await apiPost("/api/auth/otp/request", channel === "email" ? { email: otpEmail, channel } : { mobile, channel });
      setOtpStep(true);
      setCooldown(30);
      setMsg(r.message || "If this number is registered, a 6-digit code has been sent.");
      if (r.sent === false) setErr(r.message || "Could not send the code. Please try again.");
    } catch (ex: any) { setErr(ex.message || "Could not send the code."); } finally { setBusy(false); }
  }

  async function verifyOtp(ev: React.FormEvent) {
    ev.preventDefault(); setErr(""); setMsg(""); setBusy(true);
    try {
      await apiPost("/api/auth/otp/verify", channel === "email" ? { email: otpEmail, otp } : { mobile, otp });
      router.push("/dashboard"); router.refresh();
    } catch (ex: any) { setErr(ex.message || "Invalid code. Please try again."); } finally { setBusy(false); }
  }

  function switchTab(next: "email" | "mobile") {
    setTab(next); setErr(""); setMsg(""); setOtpStep(false); setOtp("");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-900 bg-gradient-to-br from-brand-900 via-brand-800 to-slate-900 p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center text-white">
          <div className="mb-3 flex justify-center"><BrandLogo wide size={220} /></div>
          <h1 className="text-2xl font-bold">First Class AI</h1>
          <p className="mt-1 text-sm text-brand-100">First Class Employment (Private) Limited · Sri Lanka</p>
          <p className="text-xs text-brand-100/70">AI Interview &amp; Recruitment Management Platform</p>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-2xl">
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Sign-in method">
            <button type="button" role="tab" aria-selected={tab === "email"} onClick={() => switchTab("email")}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-bold ${tab === "email" ? "bg-white text-brand-800 shadow" : "text-slate-500 hover:text-slate-700"}`}>
              <MailIcon className="h-4 w-4 text-brand-600" /> Email + Password
            </button>
            <button type="button" role="tab" aria-selected={tab === "mobile"} onClick={() => switchTab("mobile")}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-bold ${tab === "mobile" ? "bg-white text-brand-800 shadow" : "text-slate-500 hover:text-slate-700"}`}>
              <PhoneIcon className="h-4 w-4 text-emerald-600" /> Mobile OTP
            </button>
          </div>

          {err && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}
          {msg && !err && <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg}</div>}

          {tab === "email" ? (
            <form onSubmit={submitEmail}>
              <h2 className="mb-4 text-lg font-bold text-brand-900">Staff sign in</h2>
              <label className="mb-3 block">
                <span className={labelCls}>Email</span>
                <input type="email" required value={email} onChange={e => setEmail(e.target.value)} className={inputCls} autoComplete="username" inputMode="email" />
              </label>
              <label className="mb-5 block">
                <span className={labelCls}>Password</span>
                <input type="password" required value={password} onChange={e => setPassword(e.target.value)} className={inputCls} autoComplete="current-password" />
              </label>
              <button disabled={busy} className={submitCls}>
                {busy ? "Signing in…" : "Sign in to FCAI"}
              </button>
            </form>
          ) : !otpStep ? (
            <form onSubmit={requestOtp}>
              <h2 className="mb-4 text-lg font-bold text-brand-900">Sign in with OTP</h2>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Get the 6-digit code by</p>
              <div className="mb-4 grid grid-cols-2 gap-2">
                <label className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold ${channel === "sms" ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-300 text-slate-600"}`}>
                  <input type="radio" name="otp-channel" checked={channel === "sms"} onChange={() => setChannel("sms")} className="h-4 w-4" />
                  <PhoneIcon className="h-4 w-4 text-emerald-600" /> SMS
                </label>
                <label className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold ${channel === "email" ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-300 text-slate-600"}`}>
                  <input type="radio" name="otp-channel" checked={channel === "email"} onChange={() => setChannel("email")} className="h-4 w-4" />
                  <MailIcon className="h-4 w-4 text-brand-600" /> Email
                </label>
              </div>
              {channel === "sms" ? (
                <label className="mb-3 block">
                  <span className={labelCls}>Registered mobile number</span>
                  <input type="tel" required value={mobile} onChange={e => setMobile(e.target.value)} className={inputCls} autoComplete="tel" inputMode="tel" placeholder="0771234567" />
                </label>
              ) : (
                <label className="mb-3 block">
                  <span className={labelCls}>Registered email address</span>
                  <input type="email" required value={otpEmail} onChange={e => setOtpEmail(e.target.value)} className={inputCls} autoComplete="email" inputMode="email" placeholder="you@firstclassemployment.com" />
                </label>
              )}
              <p className="mb-3 text-xs text-slate-400">
                {channel === "sms"
                  ? "We’ll SMS a 6-digit code to your registered number from “FIRST CLASS” (Dialog eSMS)."
                  : "We’ll email a 6-digit code from our admin mailbox to this registered email address."}
              </p>
              <button disabled={busy || (channel === "sms" ? !mobile.trim() : !otpEmail.trim())} className={submitCls}>
                {busy ? "Sending code…" : "Get 6-digit code"}
              </button>
            </form>
          ) : (
            <form onSubmit={verifyOtp}>
              <h2 className="mb-2 text-lg font-bold text-brand-900">Enter your code</h2>
              <p className="mb-4 text-sm text-slate-500">Code sent via {channel === "sms" ? "SMS" : "email"} to {channel === "sms" ? mobile : otpEmail}. It expires in 10 minutes.</p>
              <label className="mb-4 block">
                <span className={labelCls}>6-digit code</span>
                <input type="text" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/[^\d]/g, ""))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-3 text-center text-2xl font-bold tracking-[0.5em] outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100" placeholder="------" />
              </label>
              <button disabled={busy || otp.length !== 6} className={submitCls}>
                {busy ? "Verifying…" : "Verify & sign in"}
              </button>
              <div className="mt-3 flex items-center justify-between text-sm">
                <button type="button" disabled={busy || cooldown > 0} onClick={() => void requestOtp()} className="font-semibold text-brand-700 hover:underline disabled:text-slate-400">
                  {cooldown > 0 ? `Resend code (${cooldown}s)` : "Resend code"}
                </button>
                <button type="button" onClick={() => { setOtpStep(false); setOtp(""); setErr(""); setMsg(""); }} className="font-semibold text-slate-500 hover:underline">
                  Change number
                </button>
              </div>
            </form>
          )}

          <p className="mt-4 text-center text-xs font-semibold text-slate-500">Sign-In Restricted to Authorized Staff Only</p>
        </div>
      </div>
    </main>
  );
}
