"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { apiGet, apiPost, apiPut, apiDelete, fmtDate, parseList, DOCUMENT_TYPES, REQUIRED_DOCUMENT_TYPES, docTypeLabel } from "@/lib/client";
import { PageHeader, Card, Field, TextInput, TextArea, SelectInput, FormError, Loading, Alert, Badge, ScoreBadge, btnPrimary, btnSecondary, btnDanger } from "@/components/ui";

export default function ApplicantDetailPage() {
  const { id } = useParams() as { id: string };
  const router = useRouter();
  const searchParams = useSearchParams();
  const [a, setA] = useState<any>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({});
  const [docType, setDocType] = useState("CV");
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [lookups, setLookups] = useState<any>({ employers: [], countries: [], jobs: [] });

  const load = useCallback(async () => {
    try { setA(await apiGet(`/api/applicants/${id}`)); }
    catch (e: any) { setErr(e.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    Promise.all([
      apiGet("/api/employers?pageSize=100").catch(() => ({ items: [] })),
      apiGet("/api/countries?pageSize=100").catch(() => ({ items: [] })),
      apiGet("/api/jobs?pageSize=100").catch(() => ({ items: [] })),
    ]).then(([e, c, j]) => setLookups({ employers: e.items || [], countries: c.items || [], jobs: j.items || [] }));
  }, []);

  useEffect(() => {
    if (a && searchParams.get("edit") === "1" && !editing) {
      setForm({ ...a });
      setEditing(true);
    }
    // Runs when the applicant record arrives; edit deep-link from the list lands here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a?.id]);

  if (err) return <FormError msg={err} />;
  if (!a) return <Loading label="Loading applicant…" />;

  async function saveProfile(ev: React.FormEvent) {
    ev.preventDefault(); setErr(""); setMsg("");
    try { const updated = await apiPut(`/api/applicants/${id}`, form); setA(updated); setEditing(false); setMsg("Profile saved."); }
    catch (e: any) { setErr(e.message); }
  }
  async function reExtract() {
    setErr(""); setMsg("");
    try {
      const r = await apiPost(`/api/applicants/${id}/extract`, {});
      const f = r.fields || {};
      // Fill only empty fields from the re-extraction (never overwrite typed data silently).
      setForm(prev => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(f)) {
          if (v && !String(next[k] || "").trim()) next[k] = v;
        }
        if (r.matches?.employerId && !next.employerId) next.employerId = r.matches.employerId;
        if (r.matches?.countryId && !next.countryId) next.countryId = r.matches.countryId;
        if (r.matches?.jobId && !next.jobId) next.jobId = r.matches.jobId;
        return next;
      });
      setEditing(true);
      setMsg(`Recognised ${Object.keys(f).length} field(s) from the uploaded documents and filled the empty ones — please verify, then Save profile.`);
    } catch (e: any) { setErr(e.message); }
  }
  async function deleteApplicant() {
    const interviews = a.interviews?.length ?? 0;
    const documents = a.documents?.length ?? 0;
    const recordings = (a.interviews || []).reduce((n: number, i: any) => n + (i.recordings?.length || 0), 0);
    const impact = [
      interviews ? `${interviews} interview(s)` : null,
      documents ? `${documents} document(s)` : null,
      recordings ? `${recordings} recording(s)` : null,
    ].filter(Boolean).join(", ");
    if (!window.confirm(`PERMANENTLY DELETE ${a.fullName} (${a.applicantCode})?\n\nThis cannot be undone.${impact ? `\n\nAlso removed: ${impact}.` : ""}`)) return;
    if (!window.confirm(`Confirm permanent deletion of ${a.fullName}?`)) return;
    setErr(""); setMsg("");
    try {
      await apiDelete(`/api/applicants/${id}`);
      router.push("/applicants");
      router.refresh();
    } catch (e: any) { setErr(e.message); }
  }
  async function uploadDoc() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setUploading(true); setErr("");
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("type", docType);
      const res = await fetch(`/api/applicants/${id}/documents`, { method: "POST", body: fd, credentials: "same-origin" });
      const j = await res.json();
      if (!res.ok || j.success === false) throw new Error(j.error || "Upload failed");
      setMsg(`Document "${file.name}" uploaded securely.`); if (fileRef.current) fileRef.current.value = "";
      load();
    } catch (e: any) { setErr(e.message); } finally { setUploading(false); }
  }
  const set = (k: string, v: any) => setForm({ ...form, [k]: v });
  const startEdit = () => { setForm({ ...a }); setEditing(true); };

  const Row = ({ label, value }: any) => (
    <div className="border-b py-2.5 last:border-0"><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p><p className="mt-0.5 whitespace-pre-wrap text-sm">{value || "—"}</p></div>
  );

  return (
    <div>
      <Link href="/applicants" className="text-sm font-semibold text-brand-600 hover:underline">← Applicants</Link>
      <PageHeader title={a.fullName} subtitle={`${a.applicantCode} · ${a.applyingPosition || a.job?.title || ""}`}
        actions={<>
          <Link href={`/interviews/new?applicantId=${a.id}`} className={btnPrimary}>🎙️ New interview</Link>
          {!editing && <button className={btnSecondary} onClick={startEdit} title="Edit / modify applicant details">✏️ Edit / Modify</button>}
          {!editing && <button className={btnSecondary} onClick={() => void reExtract()} title="Re-read the uploaded passport/CV/contract and auto-fill empty fields">✨ Auto-fill from documents</button>}
          <button className={btnDanger} onClick={() => void deleteApplicant()} title="Permanently delete this applicant and related records">🗑️ Delete applicant</button>
        </>} />
      <FormError msg={err} />
      {msg && <Alert tone="success">{msg}</Alert>}

      {editing ? (
        <Card className="p-6">
          <form onSubmit={saveProfile}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full Name"><TextInput value={form.fullName || ""} onChange={e => set("fullName", e.target.value)} /></Field>
              <Field label="Telephone"><TextInput value={form.telephone || ""} onChange={e => set("telephone", e.target.value)} /></Field>
              <Field label="Email"><TextInput type="email" value={form.email || ""} onChange={e => set("email", e.target.value)} /></Field>
              <Field label="Date of Birth"><TextInput type="date" value={form.dateOfBirth || ""} onChange={e => set("dateOfBirth", e.target.value)} /></Field>
              <Field label="Gender"><TextInput value={form.gender || ""} onChange={e => set("gender", e.target.value)} /></Field>
              <Field label="Nationality"><TextInput value={form.nationality || ""} onChange={e => set("nationality", e.target.value)} /></Field>
              <Field label="Passport Number" hint="Only roles with applicants:passport can change this."><TextInput value={form.passportNumber || ""} onChange={e => set("passportNumber", e.target.value)} /></Field>
              <Field label="Passport Expiry"><TextInput type="date" value={form.passportExpiryDate || ""} onChange={e => set("passportExpiryDate", e.target.value)} /></Field>
              <Field label="Applying Position"><TextInput value={form.applyingPosition || ""} onChange={e => set("applyingPosition", e.target.value)} /></Field>
              <Field label="Job"><SelectInput value={form.jobId || ""} onChange={e => set("jobId", e.target.value)}><option value="">—</option>{lookups.jobs.map((j: any) => <option key={j.id} value={j.id}>{j.title}</option>)}</SelectInput></Field>
              <Field label="Employer"><SelectInput value={form.employerId || ""} onChange={e => set("employerId", e.target.value)}><option value="">—</option>{lookups.employers.map((x: any) => <option key={x.id} value={x.id}>{x.companyName}</option>)}</SelectInput></Field>
              <Field label="Country"><SelectInput value={form.countryId || ""} onChange={e => set("countryId", e.target.value)}><option value="">—</option>{lookups.countries.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</SelectInput></Field>
              <div className="sm:col-span-2"><Field label="Address"><TextArea value={form.address || ""} onChange={e => set("address", e.target.value)} /></Field></div>
              <div className="sm:col-span-2"><Field label="Work Experience"><TextArea value={form.workExperience || ""} onChange={e => set("workExperience", e.target.value)} /></Field></div>
              <Field label="Previous Employment"><TextArea value={form.previousEmployment || ""} onChange={e => set("previousEmployment", e.target.value)} /></Field>
              <Field label="Current Employment"><TextArea value={form.currentEmployment || ""} onChange={e => set("currentEmployment", e.target.value)} /></Field>
              <Field label="Skills"><TextArea value={form.skills || ""} onChange={e => set("skills", e.target.value)} /></Field>
              <Field label="Qualifications"><TextArea value={form.qualifications || ""} onChange={e => set("qualifications", e.target.value)} /></Field>
            </div>
            <div className="mt-5 flex gap-2">
              <button className={btnPrimary}>Save profile</button>
              <button type="button" className={btnSecondary} onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </form>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-6">
            <h3 className="mb-2 font-bold text-brand-900">Personal & passport <span className="ml-2"><Badge value={a.status} /></span></h3>
            <Row label="Date of birth / Gender / Nationality" value={`${a.dateOfBirth || "—"} · ${a.gender || "—"} · ${a.nationality || "—"}`} />
            <Row label="Telephone" value={a.telephone} /><Row label="Email" value={a.email} /><Row label="Address" value={a.address} />
            <Row label="Passport number (restricted)" value={a.passportNumber} />
            <Row label="Passport issue / expiry / country" value={`${a.passportIssueDate || "—"} → ${a.passportExpiryDate || "—"} · ${a.passportCountry || "—"}`} />
            <h3 className="mb-2 mt-6 font-bold text-brand-900">Employment</h3>
            <Row label="Applying position" value={a.applyingPosition || a.job?.title} />
            <Row label="Employer / Country" value={`${a.employer?.companyName || "—"} · ${a.country?.name || "—"}`} />
            <Row label="Work experience" value={a.workExperience} />
            <Row label="Previous employment" value={a.previousEmployment} />
            <Row label="Current employment" value={a.currentEmployment} />
            <Row label="Skills" value={a.skills} /><Row label="Qualifications" value={a.qualifications} />
          </Card>

          <div className="space-y-6">
            <Card className="p-6">
              <h3 className="mb-3 font-bold text-brand-900">Documents <span className="text-xs font-normal text-slate-400">(private storage, staff download only)</span></h3>
              <div className="mb-3">
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">Required documents checklist</p>
                <div className="flex flex-wrap gap-1.5">
                  {REQUIRED_DOCUMENT_TYPES.map((t) => {
                    const present = (a.documents || []).some((d: any) => d.type === t);
                    return <span key={t} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${present ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{present ? "✓ " : "○ "}{docTypeLabel(t)}</span>;
                  })}
                </div>
              </div>
              {(a.documents || []).length === 0 ? <p className="text-sm text-slate-400">No documents uploaded yet.</p> : (
                <ul className="divide-y text-sm">
                  {(a.documents || []).map((d: any) => (
                    <li key={d.id} className="flex items-center justify-between py-2.5">
                      <span><span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold">{docTypeLabel(d.type)}</span> <a className="font-medium text-brand-700 hover:underline" href={`/api/applicants/${a.id}/documents/${d.id}`}>{d.fileName}</a><span className="block text-xs text-slate-400">{fmtDate(d.createdAt)} · {d.sizeBytes ? `${Math.round(d.sizeBytes / 1024)} KB` : ""}</span></span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4 flex flex-wrap items-end gap-2 border-t pt-4">
                <Field label="Document type">
                  <SelectInput value={docType} onChange={e => setDocType(e.target.value)}>
                    {DOCUMENT_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </SelectInput>
                </Field>
                <input ref={fileRef} type="file" className="text-sm" />
                <button className={btnSecondary} disabled={uploading} onClick={uploadDoc}>{uploading ? "Uploading…" : "Upload securely"}</button>
              </div>
            </Card>

            <Card className="p-6">
              <h3 className="mb-3 font-bold text-brand-900">Interview history</h3>
              {(a.interviews || []).length === 0 ? <p className="text-sm text-slate-400">No interviews yet.</p> : (
                <ul className="divide-y text-sm">
                  {(a.interviews || []).map((i: any) => (
                    <li key={i.id} className="flex items-center justify-between py-2.5">
                      <span><Link href={`/interviews/${i.id}`} className="font-semibold text-brand-700 hover:underline">{i.reference}</Link><span className="block text-xs text-slate-400">{fmtDate(i.createdAt)} · {i.occupationName || ""} · {i.mode}</span></span>
                      <span className="flex items-center gap-2"><ScoreBadge score={i.overallScore} /><Badge value={i.status} /></span>
                    </li>
                  ))}
                </ul>
              )}
              <button className={btnPrimary + " mt-4"} onClick={async () => {
                setErr("");
                try {
                  const created = await apiPost("/api/interviews/create", { applicantId: a.id });
                  setMsg(`Interview ${created.reference} created. Secure link (share once, via a private channel): ${created.link}`);
                  load();
                } catch (e: any) { setErr(e.message); }
              }}>🎙️ Create interview & link</button>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
