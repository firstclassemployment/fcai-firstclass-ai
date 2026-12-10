"use client";
import { useEffect, useState, Suspense} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { apiGet, apiPost } from "@/lib/client";
import { PageHeader, Card, Field, TextInput, SelectInput, FormError, Alert, btnPrimary, btnSecondary, CopyButton } from "@/components/ui";

function NewInterviewPage() {
  const router = useRouter();
  const params = useSearchParams();
  const [form, setForm] = useState<Record<string, any>>({ applicantId: params.get("applicantId") || "", type: "EMBASSY_MOCK", mode: "ASSESSMENT", language: "English" });
  const [lookups, setLookups] = useState<any>({ applicants: [], jobs: [], visas: [], employers: [], countries: [], staff: [] });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<any>(null);

  useEffect(() => {
    Promise.all([
      apiGet("/api/applicants?pageSize=100").catch(() => ({ items: [] })),
      apiGet("/api/jobs?pageSize=100").catch(() => ({ items: [] })),
      apiGet("/api/visas?pageSize=100").catch(() => ({ items: [] })),
      apiGet("/api/employers?pageSize=100").catch(() => ({ items: [] })),
      apiGet("/api/countries?pageSize=100").catch(() => ({ items: [] })),
      apiGet("/api/users?pageSize=100").catch(() => ({ items: [] })),
    ]).then(([a, j, v, e, c, s]) => setLookups({ applicants: a.items || [], jobs: j.items || [], visas: v.items || [], employers: e.items || [], countries: c.items || [], staff: s.items || [] }));
  }, []);

  const set = (k: string, v: any) => {
    const next = { ...form, [k]: v };
    if (k === "jobId") {
      const job = lookups.jobs.find((x: any) => x.id === v);
      if (job) { next.type = job.interviewType || next.type; next.language = job.interviewLanguage || next.language; next.employerId = job.employerId || next.employerId; next.countryId = job.countryId || next.countryId; }
    }
    if (k === "type" && v === "PRACTICE") next.mode = "PRACTICE";
    setForm(next);
  };

  async function submit(ev: React.FormEvent) {
    ev.preventDefault(); setErr(""); setBusy(true);
    try {
      const body = { ...form };
      for (const k of Object.keys(body)) if (body[k] === "") delete body[k];
      const createdInterview = await apiPost("/api/interviews", body);
      setCreated(createdInterview);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/interviews" className="text-sm font-semibold text-brand-600 hover:underline">← Interviews</Link>
      <PageHeader title="Create Interview" subtitle="Sarah's questions are selected from the bank for this applicant's occupation, employer, country and visa." />
      <FormError msg={err} />
      {created ? (
        <Card className="p-6">
          <Alert tone="success">
            <p className="font-bold">Interview {created.reference} created with {created.questionCount} questions.</p>
            <p className="mt-1">Send this secure link to the applicant through a private channel. The token is stored hashed and expires per Settings (default 72h). The applicant must also enter their passport number to verify identity.</p>
          </Alert>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-lg bg-slate-50 px-3 py-2 text-xs">{created.link}</code>
            <CopyButton text={created.link} />
          </div>
          <div className="mt-5 flex gap-2">
            <button className={btnPrimary} onClick={() => router.push(`/interviews/${created.id}`)}>Open interview</button>
            <button className={btnSecondary} onClick={() => { setCreated(null); setForm({ type: "EMBASSY_MOCK", mode: "ASSESSMENT", language: "English" }); }}>Create another</button>
          </div>
        </Card>
      ) : (
        <Card className="p-6">
          <form onSubmit={submit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><Field label="Applicant *"><SelectInput required value={form.applicantId} onChange={e => set("applicantId", e.target.value)}><option value="">— Select applicant —</option>{lookups.applicants.map((a: any) => <option key={a.id} value={a.id}>{a.fullName} ({a.applicantCode}){a.applyingPosition ? ` — ${a.applyingPosition}` : ""}</option>)}</SelectInput></Field></div>
              <Field label="Job (sets occupation questions)"><SelectInput value={form.jobId || ""} onChange={e => set("jobId", e.target.value)}><option value="">— From applicant record —</option>{lookups.jobs.map((j: any) => <option key={j.id} value={j.id}>{j.title} · {j.occupation?.name || j.occupationCategory || ""}</option>)}</SelectInput></Field>
              <Field label="Visa Category"><SelectInput value={form.visaCategoryId || ""} onChange={e => set("visaCategoryId", e.target.value)}><option value="">—</option>{lookups.visas.map((v: any) => <option key={v.id} value={v.id}>{v.name}{v.country?.name ? ` (${v.country.name})` : ""}</option>)}</SelectInput></Field>
              <Field label="Employer (override)"><SelectInput value={form.employerId || ""} onChange={e => set("employerId", e.target.value)}><option value="">— From job/applicant —</option>{lookups.employers.map((x: any) => <option key={x.id} value={x.id}>{x.companyName}</option>)}</SelectInput></Field>
              <Field label="Country (override)"><SelectInput value={form.countryId || ""} onChange={e => set("countryId", e.target.value)}><option value="">— From job/applicant —</option>{lookups.countries.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</SelectInput></Field>
              <Field label="Interview Type"><SelectInput value={form.type} onChange={e => set("type", e.target.value)}>
                <option value="EMBASSY_MOCK">Embassy Mock Interview</option><option value="AGENCY">Agency Interview</option><option value="EMPLOYER">Employer Interview</option>
                <option value="TECHNICAL">Occupation Technical Interview</option><option value="COMMUNICATION">General Communication</option><option value="PRACTICE">Practice Interview</option>
              </SelectInput></Field>
              <Field label="Mode"><SelectInput value={form.mode} onChange={e => set("mode", e.target.value)}>
                <option value="ASSESSMENT">Assessment (no coaching / scores hidden)</option><option value="PRACTICE">Practice (feedback shown)</option>
              </SelectInput></Field>
              <Field label="Interview Language"><SelectInput value={form.language} onChange={e => set("language", e.target.value)}>
                {["English","Sinhala","Tamil","Greek","German","French"].map(l => <option key={l}>{l}</option>)}
              </SelectInput><span className="text-xs text-slate-400">Other languages depend on the configured AI/speech provider.</span></Field>
              <Field label="Scheduled Date/Time"><TextInput type="datetime-local" value={form.scheduledAt || ""} onChange={e => set("scheduledAt", e.target.value)} /></Field>
              <Field label="Assigned Staff"><SelectInput value={form.assignedStaffId || ""} onChange={e => set("assignedStaffId", e.target.value)}><option value="">— Unassigned —</option>{lookups.staff.map((s: any) => <option key={s.id} value={s.id}>{s.fullName} ({s.role?.name || ""})</option>)}</SelectInput></Field>
            </div>
            <div className="mt-6 flex gap-2">
              <button disabled={busy} className={btnPrimary}>{busy ? "Creating…" : "Create interview & generate link"}</button>
              <Link href="/interviews" className={btnSecondary}>Cancel</Link>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}

export default function Page() { return <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Loading…</div>}><NewInterviewPage /></Suspense>; }
