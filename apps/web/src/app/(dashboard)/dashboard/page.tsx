"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { apiGet, fmtDate, fmtScheduled, prettyStatus } from "@/lib/client";
import { PageHeader, Card, Loading, FormError, Badge, ScoreBadge, btnPrimary, btnSecondary } from "@/components/ui";

/** Line icons matching the sidebar (DashboardShell NAV icons), tinted per stat. */
function StatIcon({ kind, className = "h-6 w-6" }: { kind: string; className?: string }) {
  const paths: Record<string, React.ReactNode> = {
    applicants: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
    interviews: <><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><path d="M12 19v3" /></>,
    pending: <><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></>,
    inprogress: <><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></>,
    completed: <><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><path d="m9 11 3 3L22 4" /></>,
    successful: <><circle cx="12" cy="8" r="6" /><path d="M15.3 13 17 22l-5-3-5 3 1.7-9" /></>,
    review: <><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></>,
    average: <><path d="M3 3v18h18" /><path d="M7 15v3M12 10v8M17 6v12" /></>,
    employers: <><path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16" /><path d="M16 9h4a1 1 0 0 1 1 1v11" /><path d="M2 21h20" /><path d="M7 7h2M7 11h2M7 15h2M11 7h2M11 11h2M11 15h2" /></>,
    countries: <><circle cx="12" cy="12" r="10" /><path d="M2 12h20" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></>,
    jobs: <><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {paths[kind] || paths.interviews}
    </svg>
  );
}

export default function DashboardPage() {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState("");
  useEffect(() => { apiGet("/api/dashboard/stats").then(setD).catch((e: any) => setErr(e.message)); }, []);
  if (err) return <FormError msg={err} />;
  if (!d) return <Loading label="Loading dashboard…" />;

  const stats = [
    { label: "Total Applicants", value: d.applicants, icon: "applicants", tint: "bg-emerald-100 text-emerald-700 ring-emerald-200", href: "/applicants" },
    { label: "Total Interviews", value: d.interviews, icon: "interviews", tint: "bg-brand-100 text-brand-700 ring-brand-200", href: "/interviews" },
    { label: "Pending Interviews", value: d.pending, icon: "pending", tint: "bg-amber-100 text-amber-700 ring-amber-200", href: "/interviews" },
    { label: "In Progress", value: d.inProgress, icon: "inprogress", tint: "bg-sky-100 text-sky-700 ring-sky-200", href: "/interviews" },
    { label: "Completed", value: d.completed, icon: "completed", tint: "bg-emerald-100 text-emerald-700 ring-emerald-200", href: "/reports" },
    { label: "Successful Mock (≥60)", value: d.successfulMock, icon: "successful", tint: "bg-yellow-100 text-yellow-700 ring-yellow-200", href: "/reports" },
    { label: "Requiring Review", value: d.needingReview, icon: "review", tint: "bg-violet-100 text-violet-700 ring-violet-200", href: "/interviews" },
    { label: "Average Score", value: d.averageScore ?? "—", icon: "average", tint: "bg-indigo-100 text-indigo-700 ring-indigo-200", href: "/reports" },
    { label: "Active Employers", value: d.employers, icon: "employers", tint: "bg-cyan-100 text-cyan-700 ring-cyan-200", href: "/employers" },
    { label: "Active Countries", value: d.countries, icon: "countries", tint: "bg-teal-100 text-teal-700 ring-teal-200", href: "/countries" },
    { label: "Open Jobs", value: d.jobs, icon: "jobs", tint: "bg-rose-100 text-rose-700 ring-rose-200", href: "/jobs" },
  ];
  const maxStatus = Math.max(1, ...(d.byStatus || []).map((s: any) => s._count?._all || 0));

  return (
    <div>
      <PageHeader title="Dashboard" subtitle="First Class Employment · FCAI overview"
        actions={<>
          <Link href="/interviews/new" className={btnPrimary}>+ New Interview</Link>
          <Link href="/applicants" className={btnSecondary}>Applicants</Link>
        </>} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {stats.map(s => (
          <Link key={s.label} href={s.href} className="fcai-glass fcai-glass-stat group rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <span className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl ring-1 ${s.tint}`}>
                <StatIcon kind={s.icon} />
              </span>
              <span aria-hidden="true" className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600">→</span>
            </div>
            <p className="mt-3 text-3xl font-black text-brand-900">{s.value}</p>
            <p className="text-sm font-medium text-slate-600">{s.label}</p>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-2">
          <h3 className="mb-4 font-bold text-brand-900">Interviews by status</h3>
          {(d.byStatus || []).length === 0 ? <p className="text-sm text-slate-400">No interviews yet.</p> : (
            <div className="space-y-3">
              {(d.byStatus || []).map((s: any) => (
                <div key={s.status}>
                  <div className="mb-1 flex justify-between text-xs"><span className="font-semibold text-slate-600">{prettyStatus(s.status)}</span><span className="text-slate-400">{s._count?._all}</span></div>
                  <div className="h-2.5 rounded-full bg-slate-100"><div className="h-2.5 rounded-full bg-brand-600" style={{ width: `${Math.round(((s._count?._all || 0) / maxStatus) * 100)}%` }} /></div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-6">
            <h4 className="mb-2 text-sm font-bold text-slate-700">Upcoming interviews</h4>
            {(d.upcoming || []).length === 0 ? <p className="text-sm text-slate-400">None scheduled.</p> : (
              <ul className="space-y-2 text-sm">
                {(d.upcoming || []).map((i: any) => (
                  <li key={i.id} className="flex justify-between border-b pb-2 last:border-0">
                    <Link href={`/interviews/${i.id}`} className="font-medium text-brand-700 hover:underline">{i.reference}</Link>
                    <span className="text-slate-500">{i.applicant?.fullName} · {fmtScheduled(i.scheduledAt)} (SL)</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card className="p-5 lg:col-span-3">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-bold text-brand-900">Recent interviews</h3>
            <Link href="/interviews" className="text-sm font-semibold text-brand-600 hover:underline">View all →</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b text-xs uppercase text-slate-400"><th className="py-2 pr-3">Reference</th><th className="py-2 pr-3">Applicant</th><th className="py-2 pr-3">Employer / Country</th><th className="py-2 pr-3">Status</th><th className="py-2">Score</th></tr></thead>
              <tbody>
                {(d.recent || []).map((i: any) => (
                  <tr key={i.id} className="border-b last:border-0 hover:bg-slate-50">
                    <td className="py-2.5 pr-3"><Link href={`/interviews/${i.id}`} className="font-semibold text-brand-700 hover:underline">{i.reference}</Link><span className="block text-xs text-slate-400">{fmtDate(i.createdAt)}</span></td>
                    <td className="py-2.5 pr-3">{i.applicant?.fullName}</td>
                    <td className="py-2.5 pr-3 text-slate-500">{i.employer?.companyName || "—"} · {i.country?.name || ""}</td>
                    <td className="py-2.5 pr-3"><Badge value={i.status} /></td>
                    <td className="py-2.5"><ScoreBadge score={i.overallScore} /></td>
                  </tr>
                ))}
                {(d.recent || []).length === 0 && <tr><td colSpan={5} className="py-6 text-center text-slate-400">No interviews yet — create one from Interviews.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="mt-5">
            <h4 className="mb-2 text-sm font-bold text-slate-700">Recent applicants</h4>
            <div className="flex flex-wrap gap-2">
              {(d.recentApplicants || []).map((a: any) => (
                <Link key={a.id} href={`/applicants/${a.id}`} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-brand-50 hover:text-brand-700">{a.fullName} · {a.applicantCode}</Link>
              ))}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
