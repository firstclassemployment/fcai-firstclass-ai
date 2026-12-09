"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiGet, apiPost } from "@/lib/client";
import { PageHeader, Card, Modal, Field, TextInput, TextArea, SelectInput, FormError, EmptyState, Loading, SearchBar, btnPrimary, btnSecondary, Badge } from "@/components/ui";

export default function ApplicantsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({ status: "ACTIVE" });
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
    try { await apiPost("/api/applicants", form); setModal(false); setForm({ status: "ACTIVE" }); load(); }
    catch (e: any) { setErr(e.message); } finally { setSaving(false); }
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
            <thead><tr className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><th className="px-4 py-3">Applicant</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3">Position / Employer</th><th className="px-4 py-3">Passport</th><th className="px-4 py-3">Interviews</th><th className="px-4 py-3">Status</th></tr></thead>
            <tbody>
              {items.map(a => (
                <tr key={a.id} className="border-b last:border-0 hover:bg-slate-50">
                  <td className="px-4 py-3"><Link href={`/applicants/${a.id}`} className="font-semibold text-brand-700 hover:underline">{a.fullName}</Link><span className="block text-xs text-slate-400">{a.applicantCode} · {a.nationality || ""} {a.dateOfBirth ? `· DOB ${a.dateOfBirth}` : ""}</span></td>
                  <td className="px-4 py-3 text-slate-600">{a.telephone || "—"}<span className="block text-xs text-slate-400">{a.email || ""}</span></td>
                  <td className="px-4 py-3">{a.applyingPosition || a.job?.title || "—"}<span className="block text-xs text-slate-400">{a.employer?.companyName || ""} {a.country?.name ? `· ${a.country.name}` : ""}</span></td>
                  <td className="px-4 py-3 font-mono text-xs">{a.passportNumber || "—"}</td>
                  <td className="px-4 py-3">{a._count?.interviews ?? 0}</td>
                  <td className="px-4 py-3"><Badge value={a.status} /></td>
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

      <Modal open={modal} title="New Applicant" onClose={() => setModal(false)} wide>
        <form onSubmit={save}>
          <FormError msg={err} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full Name *"><TextInput required value={form.fullName || ""} onChange={e => set("fullName", e.target.value)} /></Field>
            <Field label="Applicant Code (blank = auto)"><TextInput value={form.applicantCode || ""} onChange={e => set("applicantCode", e.target.value)} placeholder="APP-000001" /></Field>
            <Field label="Date of Birth"><TextInput type="date" value={form.dateOfBirth || ""} onChange={e => set("dateOfBirth", e.target.value)} /></Field>
            <Field label="Gender"><SelectInput value={form.gender || ""} onChange={e => set("gender", e.target.value)}><option value="">—</option><option>Male</option><option>Female</option><option>Other</option></SelectInput></Field>
            <Field label="Nationality"><TextInput value={form.nationality || ""} onChange={e => set("nationality", e.target.value)} /></Field>
            <Field label="Telephone"><TextInput value={form.telephone || ""} onChange={e => set("telephone", e.target.value)} /></Field>
            <Field label="Email"><TextInput type="email" value={form.email || ""} onChange={e => set("email", e.target.value)} /></Field>
            <Field label="Passport Number" hint="Restricted. Applicants verify identity with this number."><TextInput value={form.passportNumber || ""} onChange={e => set("passportNumber", e.target.value)} /></Field>
            <Field label="Passport Issue Date"><TextInput type="date" value={form.passportIssueDate || ""} onChange={e => set("passportIssueDate", e.target.value)} /></Field>
            <Field label="Passport Expiry Date"><TextInput type="date" value={form.passportExpiryDate || ""} onChange={e => set("passportExpiryDate", e.target.value)} /></Field>
            <Field label="Passport Issuing Country"><TextInput value={form.passportCountry || ""} onChange={e => set("passportCountry", e.target.value)} /></Field>
            <Field label="Applying Position (free text)"><TextInput value={form.applyingPosition || ""} onChange={e => set("applyingPosition", e.target.value)} placeholder="e.g. Electrician" /></Field>
            <Field label="Job (recommended — drives Sarah's questions)"><SelectInput value={form.jobId || ""} onChange={e => set("jobId", e.target.value)}><option value="">— Select job —</option>{lookups.jobs.map((j: any) => <option key={j.id} value={j.id}>{j.title} ({j.occupation?.name || j.occupationCategory || ""})</option>)}</SelectInput></Field>
            <Field label="Employer"><SelectInput value={form.employerId || ""} onChange={e => set("employerId", e.target.value)}><option value="">—</option>{lookups.employers.map((x: any) => <option key={x.id} value={x.id}>{x.companyName}</option>)}</SelectInput></Field>
            <Field label="Country"><SelectInput value={form.countryId || ""} onChange={e => set("countryId", e.target.value)}><option value="">—</option>{lookups.countries.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</SelectInput></Field>
            <div className="sm:col-span-2"><Field label="Residential Address"><TextArea value={form.address || ""} onChange={e => set("address", e.target.value)} /></Field></div>
            <div className="sm:col-span-2"><Field label="Work Experience"><TextArea value={form.workExperience || ""} onChange={e => set("workExperience", e.target.value)} /></Field></div>
            <Field label="Previous Employment"><TextArea value={form.previousEmployment || ""} onChange={e => set("previousEmployment", e.target.value)} /></Field>
            <Field label="Current Employment"><TextArea value={form.currentEmployment || ""} onChange={e => set("currentEmployment", e.target.value)} /></Field>
            <Field label="Skills"><TextArea value={form.skills || ""} onChange={e => set("skills", e.target.value)} /></Field>
            <Field label="Qualifications"><TextArea value={form.qualifications || ""} onChange={e => set("qualifications", e.target.value)} /></Field>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className={btnSecondary} onClick={() => setModal(false)}>Cancel</button>
            <button disabled={saving} className={btnPrimary}>{saving ? "Saving…" : "Create applicant"}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
