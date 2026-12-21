"use client";
import { useRef, useState } from "react";
import { Field, TextInput, TextArea, SelectInput, Alert, btnPrimary, btnSecondary } from "@/components/ui";

export interface IntakeDocState {
  type: "PASSPORT_BIO" | "CV" | "CONTRACT";
  label: string;
  hint: string;
  fileName?: string;
  storedName?: string;
  mimeType?: string;
  sizeBytes?: number;
  status: "idle" | "uploading" | "done" | "error";
  engine?: string;
  notes?: string[];
  fields?: Record<string, string>;
  sources?: Record<string, string>;
  draftId?: string;
}

const DOC_DEFS: { type: IntakeDocState["type"]; label: string; hint: string }[] = [
  { type: "PASSPORT_BIO", label: "Passport bio page", hint: "Full name · DOB · passport no. · issue/expiry" },
  { type: "CV", label: "CV / résumé", hint: "Address · experience · skills · phone · email" },
  { type: "CONTRACT", label: "Contract", hint: "Employer · country · position" },
];

export default function ApplicantIntakeWizard({
  form, setForm, lookups, onDocsChange,
}: {
  form: Record<string, any>;
  setForm: (updater: (prev: Record<string, any>) => Record<string, any>) => void;
  lookups: { employers: any[]; countries: any[]; jobs: any[] };
  onDocsChange?: (docs: IntakeDocState[]) => void;
}) {
  const [docs, setDocs] = useState<IntakeDocState[]>(DOC_DEFS.map(d => ({ ...d, status: "idle" })));
  const [draftId, setDraftId] = useState("");
  const [extracting, setExtracting] = useState("");
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const set = (k: string, v: any) => setForm((prev) => ({ ...prev, [k]: v }));

  function updateDocs(next: IntakeDocState[]) {
    setDocs(next);
    onDocsChange?.(next);
  }

  async function handleFile(def: IntakeDocState, file: File) {
    const type = def.type;
    setExtracting(type);
    updateDocs(docs.map(d => d.type === type ? { ...d, status: "uploading", fileName: file.name, notes: undefined } : d));
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("type", type);
      if (draftId) fd.append("draftId", draftId);
      const res = await fetch("/api/applicants/intake", { method: "POST", body: fd, credentials: "same-origin" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.success === false) throw new Error(j.error || "Upload/extraction failed");
      const data = j.data;
      if (data.draftId && !draftId) setDraftId(data.draftId);
      const fields: Record<string, string> = data.fields || {};
      const sources: Record<string, string> = data.sources || {};
      const matches = data.matches || {};
      applyExtracted(fields, sources, matches);
      updateDocs(docs.map(d => d.type === type ? {
        ...d, status: "done", fileName: data.fileName, storedName: data.storedName, mimeType: file.type, sizeBytes: data.sizeBytes,
        engine: data.engine, notes: data.notes, fields, sources, draftId: data.draftId || draftId,
      } as IntakeDocState : d));
    } catch (e: any) {
      updateDocs(docs.map(d => d.type === type ? { ...d, status: "error", notes: [e.message || "Upload failed"] } : d));
    } finally {
      setExtracting("");
    }
  }

  /** Prefill form fields from extracted values. Existing typed values are kept
   *  unless the field is empty (passport identity fields from a passport upload
   *  always win, since they are the identity source of truth). */
  function applyExtracted(fields: Record<string, string>, sources: Record<string, string>, matches: any) {
    setForm((prev) => {
      const next = { ...prev };
      const put = (key: string, value?: string, force = false) => {
        if (!value) return;
        if (force || !next[key]) next[key] = value;
      };
      const fromPassport = sources.fullName === "passport" || sources.passportNumber === "passport";
      put("fullName", fields.fullName, fromPassport);
      put("dateOfBirth", fields.dateOfBirth, fromPassport);
      put("gender", fields.gender);
      put("nationality", fields.nationality);
      put("passportNumber", fields.passportNumber, true);
      put("passportIssueDate", fields.passportIssueDate, true);
      put("passportExpiryDate", fields.passportExpiryDate, true);
      put("passportCountry", fields.passportCountry);
      put("telephone", fields.telephone);
      put("email", fields.email);
      put("address", fields.address);
      put("workExperience", fields.workExperience);
      put("previousEmployment", fields.previousEmployment);
      put("currentEmployment", fields.currentEmployment);
      put("skills", fields.skills);
      put("qualifications", fields.qualifications);
      put("applyingPosition", fields.applyingPosition || fields.jobTitle);
      if (matches?.employerId && !next.employerId) next.employerId = matches.employerId;
      if (matches?.countryId && !next.countryId) next.countryId = matches.countryId;
      if (matches?.jobId && !next.jobId) next.jobId = matches.jobId;
      return next;
    });
  }

  const sourceBadge = (fieldKeys: string[]) => {
    const hit = docs.find(d => d.status === "done" && d.sources && fieldKeys.some(k => d.sources?.[k]));
    if (!hit) return null;
    const label = hit.type === "PASSPORT_BIO" ? "passport" : hit.type === "CV" ? "CV" : "contract";
    return <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">✓ {label}</span>;
  };

  return (
    <div>
      <div className="mb-4 rounded-2xl border border-brand-100 bg-brand-50 p-4">
        <p className="text-sm font-bold text-brand-900">📄 Step 1 — Upload documents (auto-recognition)</p>
        <p className="mt-1 text-xs text-slate-600">
          Upload the passport, CV and contract first. FCAI reads them and <strong>auto-fills</strong> the details below —
          you only verify and correct. Text-based PDFs/DOCX work best, and scanned passport/CV PDFs or photos are
          also read automatically with built-in OCR (powered by the engine name shown under each file).
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {docs.map((d) => (
            <div key={d.type} className={`rounded-xl border bg-white p-3 ${d.status === "done" ? "border-emerald-300" : d.status === "error" ? "border-red-300" : "border-slate-200"}`}>
              <p className="text-sm font-bold text-brand-900">{d.label}</p>
              <p className="text-xs text-slate-400">{d.hint}</p>
              {d.fileName && <p className="mt-1 truncate text-xs font-medium text-slate-600" title={d.fileName}>{d.fileName}</p>}
              <input
                ref={(el) => { fileRefs.current[d.type] = el; }}
                type="file"
                accept=".pdf,.docx,.txt,.jpg,.jpeg,.png,.webp"
                className="mt-2 w-full text-xs"
                disabled={extracting === d.type}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(d, f); e.target.value = ""; }}
              />
              <p className="mt-1 text-xs">
                {d.status === "uploading" && <span className="font-semibold text-brand-700">Reading & recognising…</span>}
                {d.status === "done" && <span className="font-semibold text-emerald-700">✓ Recognised ({Object.keys(d.fields || {}).length} field(s)) · {d.engine}</span>}
                {d.status === "error" && <span className="font-semibold text-red-600">Failed — {(d.notes || [])[0] || ""}</span>}
              </p>
              {(d.notes || []).map((n, i) => <p key={i} className="mt-1 text-[11px] text-amber-700">{n}</p>)}
            </div>
          ))}
        </div>
        {draftId && <p className="mt-2 text-[11px] text-slate-400">Draft session: files are held privately until you create the applicant, then they move into the applicant’s documents.</p>}
      </div>

      <div className="mb-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <p className="text-sm font-bold text-brand-900">✍️ Step 2 — Verify auto-filled details, then create</p>
        <p className="mt-1 text-xs text-slate-500">Fields marked <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">✓ source</span> were recognised from your uploads. Correct anything before saving — nothing is saved until you press “Create applicant”.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={<span>Full Name *{sourceBadge(["fullName"])}</span>}><TextInput required value={form.fullName || ""} onChange={e => set("fullName", e.target.value)} /></Field>
        <Field label="Applicant Code (blank = auto)"><TextInput value={form.applicantCode || ""} onChange={e => set("applicantCode", e.target.value)} placeholder="APP-000001" /></Field>
        <Field label={<span>Date of Birth{sourceBadge(["dateOfBirth"])}</span>}><TextInput type="date" value={form.dateOfBirth || ""} onChange={e => set("dateOfBirth", e.target.value)} /></Field>
        <Field label={<span>Gender{sourceBadge(["gender"])}</span>}><SelectInput value={form.gender || ""} onChange={e => set("gender", e.target.value)}><option value="">—</option><option>Male</option><option>Female</option><option>Other</option></SelectInput></Field>
        <Field label={<span>Nationality{sourceBadge(["nationality"])}</span>}><TextInput value={form.nationality || ""} onChange={e => set("nationality", e.target.value)} /></Field>
        <Field label={<span>Telephone{sourceBadge(["telephone"])}</span>}><TextInput value={form.telephone || ""} onChange={e => set("telephone", e.target.value)} /></Field>
        <Field label={<span>Email{sourceBadge(["email"])}</span>}><TextInput type="email" value={form.email || ""} onChange={e => set("email", e.target.value)} /></Field>
        <Field label={<span>Passport Number{sourceBadge(["passportNumber"])}</span>} hint="Restricted. Applicants verify identity with this number."><TextInput value={form.passportNumber || ""} onChange={e => set("passportNumber", e.target.value)} /></Field>
        <Field label={<span>Passport Issue Date{sourceBadge(["passportIssueDate"])}</span>}><TextInput type="date" value={form.passportIssueDate || ""} onChange={e => set("passportIssueDate", e.target.value)} /></Field>
        <Field label={<span>Passport Expiry Date{sourceBadge(["passportExpiryDate"])}</span>}><TextInput type="date" value={form.passportExpiryDate || ""} onChange={e => set("passportExpiryDate", e.target.value)} /></Field>
        <Field label={<span>Passport Issuing Country{sourceBadge(["passportCountry"])}</span>}><TextInput value={form.passportCountry || ""} onChange={e => set("passportCountry", e.target.value)} /></Field>
        <Field label={<span>Applying Position (free text){sourceBadge(["applyingPosition", "jobTitle"])}</span>}><TextInput value={form.applyingPosition || ""} onChange={e => set("applyingPosition", e.target.value)} placeholder="e.g. Electrician" /></Field>
        <Field label="Job (recommended — drives Sarah's questions)"><SelectInput value={form.jobId || ""} onChange={e => set("jobId", e.target.value)}><option value="">— Select job —</option>{lookups.jobs.map((j: any) => <option key={j.id} value={j.id}>{j.title} ({j.occupation?.name || j.occupationCategory || ""})</option>)}</SelectInput></Field>
        <Field label={<span>Employer{sourceBadge(["employerName"])}</span>}><SelectInput value={form.employerId || ""} onChange={e => set("employerId", e.target.value)}><option value="">—</option>{lookups.employers.map((x: any) => <option key={x.id} value={x.id}>{x.companyName}</option>)}</SelectInput></Field>
        <Field label={<span>Country{sourceBadge(["countryName"])}</span>}><SelectInput value={form.countryId || ""} onChange={e => set("countryId", e.target.value)}><option value="">—</option>{lookups.countries.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</SelectInput></Field>
        <div className="sm:col-span-2"><Field label={<span>Residential Address (from CV){sourceBadge(["address"])}</span>}><TextArea value={form.address || ""} onChange={e => set("address", e.target.value)} /></Field></div>
        <div className="sm:col-span-2"><Field label={<span>Work Experience (from CV){sourceBadge(["workExperience"])}</span>}><TextArea value={form.workExperience || ""} onChange={e => set("workExperience", e.target.value)} /></Field></div>
        <Field label={<span>Previous Employment{sourceBadge(["previousEmployment"])}</span>}><TextArea value={form.previousEmployment || ""} onChange={e => set("previousEmployment", e.target.value)} /></Field>
        <Field label={<span>Current Employment{sourceBadge(["currentEmployment"])}</span>}><TextArea value={form.currentEmployment || ""} onChange={e => set("currentEmployment", e.target.value)} /></Field>
        <Field label={<span>Skills (from CV){sourceBadge(["skills"])}</span>}><TextArea value={form.skills || ""} onChange={e => set("skills", e.target.value)} /></Field>
        <Field label={<span>Qualifications (from CV){sourceBadge(["qualifications"])}</span>}><TextArea value={form.qualifications || ""} onChange={e => set("qualifications", e.target.value)} /></Field>
      </div>
      <ol className="mt-3 hidden list-decimal pl-5 text-xs text-slate-500">
        <li>Upload passport → name, DOB, passport number, issue/expiry auto-fill.</li>
        <li>Upload CV → address, experience, skills, phone, email auto-fill.</li>
        <li>Upload contract → employer, country and position auto-fill (matched to your records where possible).</li>
      </ol>
    </div>
  );
}

/** Build the creation payload fragment. draftId is recovered from the stored
 *  names' folder via the wizard's own state passed back through docs — the
 *  wizard keeps it internally; callers pass docs whose storedName entries were
 *  returned by /api/applicants/intake together with that draftId. */
export function intakePayload(docs: IntakeDocState[], draftId?: string) {
  const done = docs.filter(d => d.status === "done" && d.storedName);
  if (!done.length) return {};
  return {
    draftId: draftId || (done[0] as any).draftId || "",
    intakeDocs: done.map(d => ({ type: d.type, storedName: d.storedName, fileName: d.fileName, mimeType: d.mimeType, sizeBytes: d.sizeBytes })),
  };
}
export type { IntakeDocState as ApplicantIntakeDocState };
