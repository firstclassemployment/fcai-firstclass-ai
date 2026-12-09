"use client";
import { useCallback, useEffect, useState } from "react";
import { apiGet, fmtDate } from "@/lib/client";
import { PageHeader, Card, FormError, Loading, SearchBar, btnSecondary } from "@/components/ui";
export default function AuditPage() {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try { const d = await apiGet(`/api/audit?page=${page}&pageSize=25${q ? `&q=${encodeURIComponent(q)}` : ""}`); setItems(d.items); setTotal(d.total); }
    catch (e: any) { setErr(e.message); }
    setLoading(false);
  }, [page, q]);
  useEffect(() => { load(); }, [load]);
  return (
    <div>
      <PageHeader title="Audit Log" subtitle="Important staff actions are recorded (Super Admin / Admin)." actions={<SearchBar value={q} onChange={v => { setQ(v); setPage(1); }} placeholder="Search action / entity…" />} />
      <FormError msg={err} />
      {loading ? <Loading /> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead><tr className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><th className="px-4 py-3">Time</th><th className="px-4 py-3">User</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Entity</th><th className="px-4 py-3">Details</th></tr></thead>
            <tbody>{items.map(a => (
              <tr key={a.id} className="border-b last:border-0 hover:bg-slate-50">
                <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fmtDate(a.createdAt)}</td>
                <td className="px-4 py-3">{a.user?.fullName || "—"}<span className="block text-xs text-slate-400">{a.user?.email || ""}</span></td>
                <td className="px-4 py-3 font-mono text-xs font-semibold">{a.action}</td>
                <td className="px-4 py-3 text-slate-600">{a.entity || "—"}<span className="block font-mono text-[11px] text-slate-400">{a.entityId || ""}</span></td>
                <td className="max-w-[320px] px-4 py-3 text-xs text-slate-500">{a.details || ""}</td>
              </tr>))}
              {items.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">No audit entries.</td></tr>}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-slate-500"><span>{total} entr(ies)</span>
            <span className="flex gap-2"><button className={btnSecondary} disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Prev</button><button className={btnSecondary} disabled={items.length < 25} onClick={() => setPage(p => p + 1)}>Next →</button></span></div>
        </Card>
      )}
    </div>
  );
}
