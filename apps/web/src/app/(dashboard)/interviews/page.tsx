"use client";
import { useCallback, useEffect, useState, Suspense} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { apiGet, apiPost, apiDelete, fmtDate, fmtScheduled, prettyStatus, attendanceInfo, type AttendanceKind } from "@/lib/client";
import { PageHeader, Card, Field, TextInput, SelectInput, FormError, EmptyState, Loading, SearchBar, btnPrimary, btnSecondary, btnDanger, Badge, ScoreBadge, AttendanceBadge, Alert, CopyButton } from "@/components/ui";
import InviteDialog from "@/components/InviteDialog";

const STATUSES = ["", "DRAFT","PENDING","INVITATION_SENT","LINK_GENERATED","NOT_STARTED","STARTED","IN_PROGRESS","COMPLETED","EXPIRED","CANCELLED","REVIEWED"];
const TYPES: Record<string, string> = { EMBASSY_MOCK: "Embassy Mock", AGENCY: "Agency", LIVE: "Live (staff)", EMPLOYER: "Employer", TECHNICAL: "Technical (occupation)", COMMUNICATION: "Communication", PRACTICE: "Practice" };

function InterviewsPage() {
  const params = useSearchParams();
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [attendance, setAttendance] = useState<"" | AttendanceKind>("");
  const [err, setErr] = useState("");
  const [linkNotice, setLinkNotice] = useState<{ reference: string; link: string } | null>(null);
  const [inviteFor, setInviteFor] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: "25", ...(q ? { q } : {}), ...(status ? { status } : {}) });
      const d = await apiGet(`/api/interviews?${sp}`);
      setItems(d.items); setTotal(d.total);
    } catch (e: any) { setErr(e.message); }
    setLoading(false);
  }, [page, q, status]);

  const visibleItems = attendance ? items.filter((i: any) => attendanceInfo(i).kind === attendance) : items;
  const attendanceCounts = items.reduce((acc: Record<string, number>, i: any) => {
    const k = attendanceInfo(i).kind;
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);
  useEffect(() => { load(); }, [load]);

  async function deleteInterview(i: any) {
    if (!confirm(`PERMANENTLY DELETE interview ${i.reference}?\n\nThis removes the interview, its questions, answers, evaluations, report and recording files. This cannot be undone (the applicant record itself is kept).`)) return;
    try { await apiDelete(`/api/interviews/${i.id}`); load(); } catch (e: any) { setErr(e.message); }
  }

  return (
    <div>
      <PageHeader title="Interviews" subtitle="Reference format FCEI-DDMMYYYY-000125 · secure token links with expiry"
        actions={<>
          <SearchBar value={q} onChange={v => { setQ(v); setPage(1); }} placeholder="Search reference / applicant…" />
          <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            {STATUSES.map(s => <option key={s} value={s}>{s ? prettyStatus(s) : "All statuses"}</option>)}
          </select>
          <select value={attendance} onChange={e => setAttendance(e.target.value as "" | AttendanceKind)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" title="Filter by attendance">
            <option value="">All attendance</option>
            <option value="attended">🟢 Attended</option>
            <option value="inprogress">🔵 In progress</option>
            <option value="awaiting">🟡 Awaiting</option>
            <option value="notattended">🟠 Not attended / skipped</option>
            <option value="cancelled">🔴 Cancelled mid-way</option>
          </select>
          <Link href="/interviews/new" className={btnPrimary}>+ New Interview</Link>
        </>} />
      <FormError msg={err} />
      {linkNotice && (
        <Alert tone="success">
          <span className="font-semibold">{linkNotice.reference}</span> created. Send this secure link to the applicant through a private channel (it contains their one-time token):
          <span className="mt-1 flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-white/70 px-2 py-1 text-xs">{linkNotice.link}</code>
            <CopyButton text={linkNotice.link} />
          </span>
        </Alert>
      )}
      {params.get("created") && <Alert>Interview created — open it from the list to copy/regenerate its secure link.</Alert>}
      <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs">
        <span className="mr-1 font-semibold uppercase tracking-wide text-slate-400">Attendance:</span>
        {(["attended", "inprogress", "awaiting", "notattended", "cancelled"] as AttendanceKind[]).map((k) => {
          const sample = attendanceInfo({ status: k === "attended" ? "COMPLETED" : k === "inprogress" ? "IN_PROGRESS" : k === "awaiting" ? "LINK_GENERATED" : k === "cancelled" ? "CANCELLED" : "EXPIRED", startedAt: k === "cancelled" ? new Date().toISOString() : null });
          return (
            <button key={k} type="button" onClick={() => setAttendance(attendance === k ? "" : k)} title={`Filter: ${sample.longLabel}`} className={attendance === k ? "rounded-full ring-2 ring-brand-600 ring-offset-1" : ""}>
              <AttendanceBadge info={sample} />{attendanceCounts[k] ? <span className="ml-1 font-bold text-slate-600">({attendanceCounts[k]})</span> : null}
            </button>
          );
        })}
        {attendance && <span className="ml-1 text-slate-500">Showing filtered by attendance — clear via the dropdown above.</span>}
      </div>
      {loading ? <Loading /> : items.length === 0 ? (
        <EmptyState title="No interviews found" hint="Create an interview for an applicant to generate a secure AI interview link." action={<Link href="/interviews/new" className={btnPrimary}>+ New Interview</Link>} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead><tr className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-4 py-3">Reference</th><th className="px-4 py-3">Applicant</th><th className="px-4 py-3">Employer / Country / Job</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Scheduled</th><th className="px-4 py-3">Attendance</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Score</th><th className="px-4 py-3">Actions</th>
            </tr></thead>
            <tbody>
              {visibleItems.map(i => (
                <tr key={i.id} className="border-b last:border-0 hover:bg-slate-50">
                  <td className="px-4 py-3"><Link href={`/interviews/${i.id}`} className="font-semibold text-brand-700 hover:underline">{i.reference}</Link><span className="block text-xs text-slate-400">{i.mode === "PRACTICE" ? "Practice" : "Assessment"} · {i.language}</span></td>
                  <td className="px-4 py-3">{i.applicant?.fullName}<span className="block text-xs text-slate-400">{i.applicant?.applicantCode}</span></td>
                  <td className="px-4 py-3 text-slate-600">{i.employer?.companyName || "—"}<span className="block text-xs text-slate-400">{i.country?.name || ""} · {i.occupationName || i.job?.title || ""}</span></td>
                  <td className="px-4 py-3">{TYPES[i.type] || i.type}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-500">{fmtScheduled(i.scheduledAt)}</td>
                  <td className="px-4 py-3"><AttendanceBadge info={attendanceInfo(i)} /></td>
                  <td className="px-4 py-3"><Badge value={i.status} /></td>
                  <td className="px-4 py-3"><ScoreBadge score={i.overallScore} /></td>
                  <td className="px-4 py-3"><span className="flex gap-1.5">{i.type === "LIVE" && <Link href={`/interviews/${i.id}/live`} target="_blank" className={btnSecondary + " px-2.5 py-1 text-xs"}>🎥 Live</Link>}{(i.startedAt || i.status === "STARTED" || i.status === "IN_PROGRESS") && !["COMPLETED", "REVIEWED", "CANCELLED", "EXPIRED"].includes(i.status) && <Link href={`/interviews/${i.id}/watch`} className={"inline-flex items-center rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-500"} title="Staff-only silent watch: applicant cannot see you">👁️ Watch live</Link>}<button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => setInviteFor(i)}>✉️ Invite</button><button className={btnDanger + " px-2.5 py-1 text-xs"} onClick={() => deleteInterview(i)}>🗑️ Delete</button></span></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-slate-500">
            <span>{attendance ? `${visibleItems.length} of ${total} interview(s) match the attendance filter` : `${total} interview(s)`}</span>
            <span className="flex gap-2">
              <button className={btnSecondary} disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Prev</button>
              <button className={btnSecondary} disabled={items.length < 25} onClick={() => setPage(p => p + 1)}>Next →</button>
            </span>
          </div>
        </Card>
      )}
      <InviteDialog interview={inviteFor} open={!!inviteFor} onClose={() => setInviteFor(null)} />
    </div>
  );
}

export default function Page() { return <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Loading…</div>}><InterviewsPage /></Suspense>; }
