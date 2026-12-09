"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { apiGet, fmtDate, fmtDateOnly, prettyStatus } from "@/lib/client";
import { PageHeader, Card, Loading, FormError, Badge, ScoreBadge, btnPrimary, btnSecondary } from "@/components/ui";

export default function DashboardPage() {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState("");
  useEffect(() => { apiGet("/api/dashboard/stats").then(setD).catch((e: any) => setErr(e.message)); }, []);
  if (err) return <FormError msg={err} />;
  if (!d) return <Loading label="Loading dashboard…" />;

  const stats = [
    { label: "Total Applicants", value: d.applicants, icon: "👥", href: "/applicants" },
    { label: "Total Interviews", value: d.interviews, icon: "🎙️", href: "/interviews" },
    { label: "Pending Interviews", value: d.pending, icon: "⏳", href: "/interviews" },
    { label: "In Progress", value: d.inProgress, icon: "🔴", href: "/interviews" },
    { label: "Completed", value: d.completed, icon: "✅", href: "/reports" },
    { label: "Successful Mock (≥60)", value: d.successfulMock, icon: "🏆", href: "/reports" },
    { label: "Requiring Review", value: d.needingReview, icon: "🔍", href: "/interviews" },
    { label: "Average Score", value: d.averageScore ?? "—", icon: "📊", href: "/reports" },
    { label: "Active Employers", value: d.employers, icon: "🏢", href: "/employers" },
    { label: "Active Countries", value: d.countries, icon: "🌍", href: "/countries" },
    { label: "Open Jobs", value: d.jobs, icon: "💼", href: "/jobs" },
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
          <Link key={s.label} href={s.href} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
            <div className="flex items-center justify-between"><span className="text-2xl">{s.icon}</span></div>
            <p className="mt-2 text-3xl font-black text-brand-900">{s.value}</p>
            <p className="text-sm font-medium text-slate-500">{s.label}</p>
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
                    <span className="text-slate-500">{i.applicant?.fullName} · {fmtDateOnly(i.scheduledAt)}</span>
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
