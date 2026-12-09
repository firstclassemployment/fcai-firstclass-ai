"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiGet, fmtDate, prettyStatus } from "@/lib/client";
import { PageHeader, Card, FormError, Loading, SearchBar, btnSecondary, Badge, ScoreBadge, EmptyState } from "@/components/ui";
// Reuse the interviews API filtered to completed, so reports always reflect live data.
export default function ReportsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [completed, reviewed] = await Promise.all([
        apiGet(`/api/interviews?status=COMPLETED&pageSize=100${q ? `&q=${encodeURIComponent(q)}` : ""}`),
        apiGet(`/api/interviews?status=REVIEWED&pageSize=100${q ? `&q=${encodeURIComponent(q)}` : ""}`),
      ]);
      setItems([...(reviewed.items || []), ...(completed.items || [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
    } catch (e: any) { setErr(e.message); }
    setLoading(false);
  }, [q]);
  useEffect(() => { load(); }, [load]);
  return (
    <div>
      <PageHeader title="Interview Reports" subtitle="Completed evaluations. Open a report to print/save as PDF (browser print → Save as PDF). AI assessments are advisory." actions={<SearchBar value={q} onChange={setQ} placeholder="Search reference / applicant…" />} />
      <FormError msg={err} />
      {loading ? <Loading /> : items.length === 0 ? (
        <EmptyState title="No completed interviews yet" hint="Reports appear here once an applicant completes an interview with Sarah." action={<Link href="/interviews/new" className={btnSecondary}>Create interview</Link>} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead><tr className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><th className="px-4 py-3">Reference</th><th className="px-4 py-3">Applicant</th><th className="px-4 py-3">Employer / Country</th><th className="px-4 py-3">Completed</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Score</th><th className="px-4 py-3">Report</th></tr></thead>
            <tbody>{items.map(i => (
              <tr key={i.id} className="border-b last:border-0 hover:bg-slate-50">
                <td className="px-4 py-3 font-semibold text-brand-700">{i.reference}</td>
                <td className="px-4 py-3">{i.applicant?.fullName}<span className="block text-xs text-slate-400">{i.occupationName || ""}</span></td>
                <td className="px-4 py-3 text-slate-600">{i.employer?.companyName || "—"} · {i.country?.name || ""}</td>
                <td className="px-4 py-3 text-slate-500">{fmtDate(i.completedAt)}</td>
                <td className="px-4 py-3"><Badge value={i.status} />{i.result && <span className="ml-1"><Badge value={i.result} /></span>}</td>
                <td className="px-4 py-3"><ScoreBadge score={i.overallScore} /></td>
                <td className="px-4 py-3"><Link href={`/interviews/${i.id}`} className="font-semibold text-brand-700 hover:underline">Open report →</Link></td>
              </tr>))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
