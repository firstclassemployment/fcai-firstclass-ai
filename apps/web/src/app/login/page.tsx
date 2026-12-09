"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiPost } from "@/lib/client";
import BrandLogo from "@/components/BrandLogo";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("admin@firstclassemployment.com");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      await apiPost("/api/auth/login", { email, password });
      router.push("/dashboard"); router.refresh();
    } catch (ex: any) { setErr(ex.message || "Sign-in failed"); } finally { setBusy(false); }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-900 bg-gradient-to-br from-brand-900 via-brand-800 to-slate-900 p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center text-white">
          <div className="mb-3 flex justify-center"><BrandLogo size={64} tileClassName="flex items-center justify-center rounded-2xl bg-gold font-black text-brand-900 shadow-lg" /></div>
          <h1 className="text-2xl font-bold">FCAI – First Class AI</h1>
          <p className="mt-1 text-sm text-brand-100">First Class Employment (Private) Limited · Sri Lanka</p>
          <p className="text-xs text-brand-100/70">AI Embassy Mock Interview &amp; Recruitment Management Platform</p>
        </div>
        <form onSubmit={submit} className="rounded-2xl bg-white p-6 shadow-2xl">
          <h2 className="mb-4 text-lg font-bold text-brand-900">Staff sign in</h2>
          {err && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}
          <label className="mb-3 block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Email</span>
            <input type="email" required value={email} onChange={e => setEmail(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100" autoComplete="username" />
          </label>
          <label className="mb-5 block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Password</span>
            <input type="password" required value={password} onChange={e => setPassword(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100" autoComplete="current-password" />
          </label>
          <button disabled={busy} className="w-full rounded-lg bg-brand-600 py-2.5 text-sm font-bold text-white hover:bg-brand-500 disabled:opacity-50">
            {busy ? "Signing in…" : "Sign in to FCAI"}
          </button>
          <div className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
            <strong className="text-slate-700">Staff accounts:</strong> admin@firstclassemployment.com · superadmin@firstclass.lk · admin@firstclass.lk · manager@firstclass.lk · interviewer@firstclass.lk — passwords are set at install via <code className="rounded bg-white px-1">SEED_ADMIN_PASSWORD</code>; change them immediately in production.
          </div>
          <p className="mt-3 text-center text-xs text-slate-400">Applicants: open your secure interview link from First Class Employment (e.g. /ai-interview/FCEI-…).</p>
        </form>
      </div>
    </main>
  );
}
