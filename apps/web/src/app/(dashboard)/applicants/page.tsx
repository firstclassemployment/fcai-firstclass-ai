"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiGet, apiPost, apiDelete } from "@/lib/client";
import { PageHeader, Card, Modal, Field, TextInput, TextArea, SelectInput, FormError, EmptyState, Loading, SearchBar, btnPrimary, btnSecondary, btnDanger, Badge } from "@/components/ui";
import ApplicantIntakeWizard, { intakePayload, type ApplicantIntakeDocState } from "@/components/ApplicantIntakeWizard";

export default function ApplicantsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({ status: "ACTIVE" });
  const [intakeDocs, setIntakeDocs] = useState<ApplicantIntakeDocState[]>([]);
  const [saving, setSaving] = useState(false);
  const [lookups, setLookups] = useState<any>({ employers: [], countries: [], jobs: [] });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiGet(`/api/applicants?page=${page}&pageSize=25${q ? `&q=${encodeURIComponent(q)}` : ""}`);
      setItems(d.items); setTotal(d.total);
    } catch (e: any) { setErr(e.message); }
    setLoading(false);
  }, [page, q]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    Promise.all([
      apiGet("/api/employers?pageSize=100").catch(() => ({ items: [] })),
      apiGet("/api/countries?pageSize=100").catch(() => ({ items: [] })),
      apiGet("/api/jobs?pageSize=100").catch(() => ({ items: [] })),
    ]).then(([e, c, j]) => setLookups({ employers: e.items || [], countries: c.items || [], jobs: j.items || [] }));
  }, []);

  async function save(ev: React.FormEvent) {
    ev.preventDefault(); setSaving(true); setErr("");
    try {
      const payload = { ...form, ...intakePayload(intakeDocs) };
      await apiPost("/api/applicants", payload);
      setModal(false); setForm({ status: "ACTIVE" }); setIntakeDocs([]); load();
    }
    catch (e: any) { setErr(e.message); } finally { setSaving(false); }
  }
  async function removeApplicant(a: any) {
    const interviews = a._count?.interviews ?? 0;
    const documents = a._count?.documents ?? 0;
    const impact = [
      interviews ? `${interviews} interview(s) and their recordings/evaluations` : null,
      documents ? `${documents} uploaded document(s)` : null,
    ].filter(Boolean).join(", ");
    if (!confirm(`PERMANENTLY DELETE ${a.fullName} (${a.applicantCode})?\n\nThis cannot be undone.${impact ? `\n\nAlso removed: ${impact}.` : ""}\n\nType OK in the next prompt to confirm.`)) return;
    if (!confirm(`Confirm permanent deletion of ${a.fullName}?`)) return;
    setErr("");
    try { await apiDelete(`/api/applicants/${a.id}`); load(); }
    catch (e: any) { setErr(e.message); }
  }
  const set = (k: string, v: any) => setForm({ ...form, [k]: v });

  return (
    <div>
      <PageHeader title="Applicants" subtitle="Passport numbers are masked unless your role permits applicants:passport."
        actions={<><SearchBar value={q} onChange={v => { setQ(v); setPage(1); }} placeholder="Search name, code, phone, position…" /><button className={btnPrimary} onClick={() => setModal(true)}>+ New Applicant</button></>} />
      <FormError msg={err} />
      {loading ? <Loading /> : items.length === 0 ? (
        <EmptyState title="No applicants yet" hint="Add an applicant, or create one from WordPress/JobApp.lk via the FCAI plugin." action={<button className={btnPrimary} onClick={() => setModal(true)}>+ New Applicant</button>} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead><tr className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><th className="px-4 py-3">Applicant</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3">Position / Employer</th><th className="px-4 py-3">Passport</th><th className="px-4 py-3">Interviews</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody>
              {items.map(a => (
                <tr key={a.id} className="border-b last:border-0 hover:bg-slate-50">
                  <td className="px-4 py-3"><Link href={`/applicants/${a.id}`} className="font-semibold text-brand-700 hover:underline">{a.fullName}</Link><span className="block text-xs text-slate-400">{a.applicantCode} · {a.nationality || ""} {a.dateOfBirth ? `· DOB ${a.dateOfBirth}` : ""}</span></td>
                  <td className="px-4 py-3 text-slate-600">{a.telephone || "—"}<span className="block text-xs text-slate-400">{a.email || ""}</span></td>
                  <td className="px-4 py-3">{a.applyingPosition || a.job?.title || "—"}<span className="block text-xs text-slate-400">{a.employer?.companyName || ""} {a.country?.name ? `· ${a.country.name}` : ""}</span></td>
                  <td className="px-4 py-3 font-mono text-xs">{a.passportNumber || "—"}</td>
                  <td className="px-4 py-3">{a._count?.interviews ?? 0}</td>
                  <td className="px-4 py-3"><Badge value={a.status} /></td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <Link href={`/applicants/${a.id}?edit=1`} className={btnSecondary + " px-2.5 py-1 text-xs"} title="Edit / modify this applicant">✏️ Edit</Link>{" "}
                    <button className={btnDanger + " px-2.5 py-1 text-xs"} onClick={() => void removeApplicant(a)} title="Permanently delete this applicant and related records">🗑️ Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-slate-500">
            <span>{total} applicant(s)</span>
            <span className="flex gap-2">
              <button className={btnSecondary} disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Prev</button>
              <button className={btnSecondary} disabled={items.length < 25} onClick={() => setPage(p => p + 1)}>Next →</button>
            </span>
          </div>
        </Card>
      )}

      <Modal open={modal} title="New Applicant — document-first intake" onClose={() => setModal(false)} wide>
        <form onSubmit={save}>
          <FormError msg={err} />
          <ApplicantIntakeWizard
            form={form}
            setForm={(updater) => setForm((prev: any) => updater(prev))}
            lookups={lookups}
            onDocsChange={setIntakeDocs}
          />
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className={btnSecondary} onClick={() => setModal(false)}>Cancel</button>
            <button disabled={saving} className={btnPrimary}>{saving ? "Saving…" : "Create applicant"}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
