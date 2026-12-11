"use client";
import { useCallback, useEffect, useState } from "react";
import { apiGet, apiPost, apiPut, apiDelete, parseList } from "@/lib/client";
import { PageHeader, Card, Modal, Field, TextInput, TextArea, SelectInput, FormError, EmptyState, Loading, SearchBar, btnPrimary, btnSecondary, btnDanger, Badge, Alert } from "@/components/ui";

const toListText = (v: unknown) => parseList(v).join("\n");
const fromText = (t: string) => t.split("\n").map(s => s.trim()).filter(Boolean);

export default function QuestionsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [lookups, setLookups] = useState<any>({ occupations: [], countries: [], employers: [], visas: [] });
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const [answersFor, setAnswersFor] = useState<any>(null);
  const [answerForm, setAnswerForm] = useState<any>({});
  const [aiModal, setAiModal] = useState(false);
  const [aiForm, setAiForm] = useState<any>({ interviewType: "EMBASSY_MOCK", difficulty: "MEDIUM" });
  const [aiBusy, setAiBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiGet(`/api/questions?page=${page}&pageSize=25${q ? `&q=${encodeURIComponent(q)}` : ""}${pinnedOnly ? "&pinnedOnly=true" : ""}`);
      setItems(d.items); setTotal(d.total); if (Array.isArray(d.pinnedIds)) setPinnedIds(d.pinnedIds);
    } catch (e: any) { setErr(e.message); }
    setLoading(false);
  }, [page, q, pinnedOnly]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    Promise.all([
      apiGet("/api/occupations?pageSize=100").catch(() => ({ items: [] })),
      apiGet("/api/countries?pageSize=100").catch(() => ({ items: [] })),
      apiGet("/api/employers?pageSize=100").catch(() => ({ items: [] })),
      apiGet("/api/visas?pageSize=100").catch(() => ({ items: [] })),
    ]).then(([o, c, e, v]) => setLookups({ occupations: o.items || o || [], countries: c.items || [], employers: e.items || [], visas: v.items || [] }));
  }, []);

  const openCreate = () => { setEditing(null); setForm({ difficulty: "MEDIUM", language: "English", interviewType: "EMBASSY_MOCK", maxScore: 10, isActive: true, isApproved: true, pinned: false }); setModal(true); };
  const openEdit = (row: any) => {
    setEditing(row);
    const latest = row.approvedAnswers?.[0] || {};
    setForm({
      text: row.text, category: row.category || "", countryId: row.countryId || "", employerId: row.employerId || "", occupationId: row.occupationId || "", visaCategoryId: row.visaCategoryId || "",
      interviewType: row.interviewType || "EMBASSY_MOCK", language: row.language || "English", difficulty: row.difficulty || "MEDIUM",
      expectedAnswer: row.expectedAnswer || latest.mainAnswer || "", alternativeAnswers: toListText(row.alternativeAnswers || latest.alternativeAnswers),
      evaluationCriteria: row.evaluationCriteria || "", maxScore: row.maxScore || 10, followUpQuestions: toListText(row.followUpQuestions),
      isActive: row.isActive, isApproved: row.isApproved, pinned: !!row.pinned,
      keyPoints: toListText(latest.keyPoints), incorrectInfo: latest.incorrectInfo || "",
    });
    setModal(true);
  };
  async function save(ev: React.FormEvent) {
    ev.preventDefault(); setSaving(true); setErr("");
    try {
      const body = { ...form, alternativeAnswers: fromText(form.alternativeAnswers || ""), followUpQuestions: fromText(form.followUpQuestions || ""), keyPoints: fromText(form.keyPoints || "") };
      let saved: any;
      if (editing) saved = await apiPut(`/api/questions/${editing.id}`, body);
      else saved = await apiPost("/api/questions", body);
      // Approved answer versioning: create a new version when editing answer content
      if (editing && (body.expectedAnswer || body.keyPoints?.length)) {
        await apiPost(`/api/questions/${editing.id}/approved-answers`, { mainAnswer: body.expectedAnswer, keyPoints: body.keyPoints, alternativeAnswers: body.alternativeAnswers, incorrectInfo: body.incorrectInfo, criteria: body.evaluationCriteria }).catch(() => null);
      } else if (!editing && body.expectedAnswer) {
        await apiPost(`/api/questions/${saved.id}/approved-answers`, { mainAnswer: body.expectedAnswer, keyPoints: body.keyPoints, alternativeAnswers: body.alternativeAnswers, incorrectInfo: body.incorrectInfo, criteria: body.evaluationCriteria }).catch(() => null);
      }
      setModal(false); load();
    } catch (e: any) { setErr(e.message); } finally { setSaving(false); }
  }
  async function togglePin(row: any) {
    try {
      const r = await apiPut(`/api/questions/${row.id}`, { pinned: !row.pinned });
      setMsg(r.pinned ? `📌 Pinned — “${row.text.slice(0, 60)}…” will now be included in every new interview.` : `Unpinned — “${row.text.slice(0, 60)}…” will no longer be forced into interviews.`);
      load();
    } catch (e: any) { setErr(e.message); }
  }
  async function toggleActive(row: any) {
    try { await apiPut(`/api/questions/${row.id}`, { ...row, isActive: !row.isActive }); load(); } catch (e: any) { setErr(e.message); }
  }
  async function approve(row: any) {
    try { await apiPut(`/api/questions/${row.id}`, { ...row, isApproved: true }); setMsg("Question approved for use in interviews."); load(); } catch (e: any) { setErr(e.message); }
  }
  async function remove(row: any) {
    if (!confirm("Delete this question?")) return;
    try { await apiDelete(`/api/questions/${row.id}`); load(); } catch (e: any) { setErr(e.message); }
  }
  async function generateAI(ev: React.FormEvent) {
    ev.preventDefault(); setAiBusy(true); setErr(""); setMsg("");
    try {
      const r = await apiPost("/api/ai/generate-questions", aiForm);
      setMsg(`${r.drafts?.length || 0} AI draft(s) created (engine: ${r.engine}). They are UNAPPROVED and won't be used until you approve them below.`);
      setAiModal(false); load();
    } catch (e: any) { setErr(e.message); } finally { setAiBusy(false); }
  }
  async function saveAnswerVersion(ev: React.FormEvent) {
    ev.preventDefault(); setErr("");
    try {
      await apiPost(`/api/questions/${answersFor.id}/approved-answers`, { ...answerForm, keyPoints: fromText(answerForm.keyPoints || ""), alternativeAnswers: fromText(answerForm.alternativeAnswers || "") });
      setMsg("New approved-answer version saved."); setAnswersFor(null); load();
    } catch (e: any) { setErr(e.message); }
  }
  const set = (k: string, v: any) => setForm({ ...form, [k]: v });

  return (
    <div>
      <PageHeader title="Question Bank & Approved Answers" subtitle="Click 📌 Pin on any question to always include it in new interviews — pinned questions stay on top (first in the list and asked first). Semantic evaluation compares MEANING against approved key points — never exact wording. AI drafts require human approval."
        actions={<>
          <SearchBar value={q} onChange={v => { setQ(v); setPage(1); }} placeholder="Search questions…" />
          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700">
            <input type="checkbox" checked={pinnedOnly} onChange={e => { setPinnedOnly(e.target.checked); setPage(1); }} className="h-4 w-4" />
            📌 Pinned only{pinnedIds.length ? ` (${pinnedIds.length})` : ""}
          </label>
          <button className={btnSecondary} onClick={() => setAiModal(true)}>✨ AI draft questions</button>
          <button className={btnPrimary} onClick={openCreate}>+ New Question</button>
        </>} />
      <FormError msg={err} />
      {msg && <Alert tone="success">{msg}</Alert>}
      {loading ? <Loading /> : items.length === 0 ? (
        <EmptyState title="No questions yet" hint="Create occupation-specific questions with approved answers, or let AI draft some for your review." action={<button className={btnPrimary} onClick={openCreate}>+ New Question</button>} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead><tr className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><th className="px-4 py-3">Question</th><th className="px-4 py-3">Scope</th><th className="px-4 py-3">Type / Difficulty</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Answers</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody>
              {items.map(r => (
                <tr key={r.id} className="border-b last:border-0 hover:bg-slate-50">
                  <td className="max-w-[360px] px-4 py-3"><span className="font-medium text-brand-900">{r.text}</span>{r.pinned && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">📌 Pinned</span>}<span className="block text-xs text-slate-400">{r.category || ""} · {r.source}</span></td>
                  <td className="px-4 py-3 text-slate-600">{r.occupation?.name || "All occupations"}{r.country ? <span className="block text-xs">{r.country.name}</span> : null}{r.employer ? <span className="block text-xs">{r.employer.companyName}</span> : null}</td>
                  <td className="px-4 py-3">{r.interviewType}<span className="block text-xs text-slate-400">{r.difficulty} · max {r.maxScore}</span></td>
                  <td className="px-4 py-3"><span className="flex flex-col items-start gap-1"><Badge value={r.isActive ? "ACTIVE" : "INACTIVE"} />{!r.isApproved && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Pending approval</span>}</span></td>
                  <td className="px-4 py-3">{r._count?.approvedAnswers ?? r.approvedAnswers?.length ?? 0} version(s)</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <span className="inline-flex flex-wrap justify-end gap-1">
                      {!r.isApproved && <button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => approve(r)}>Approve</button>}
                      <button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => { setAnswersFor(r); const latest = r.approvedAnswers?.[0] || {}; setAnswerForm({ mainAnswer: latest.mainAnswer || r.expectedAnswer || "", keyPoints: toListText(latest.keyPoints), alternativeAnswers: toListText(latest.alternativeAnswers), incorrectInfo: latest.incorrectInfo || "", criteria: latest.criteria || "", requiredInfo: latest.requiredInfo || "", referenceDocs: latest.referenceDocs || "" }); }}>Approved answer</button>
                      <button className={(r.pinned ? "border-amber-400 bg-amber-100 text-amber-900 " : "") + btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => togglePin(r)} title="Pinned questions are always included in new interviews">{r.pinned ? "📌 Pinned" : "📌 Pin"}</button>
                      <button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => openEdit(r)}>Edit</button>
                      <button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => toggleActive(r)}>{r.isActive ? "Deactivate" : "Activate"}</button>
                      <button className={btnDanger} onClick={() => remove(r)}>Delete</button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-slate-500">
            <span>{total} question(s)</span>
            <span className="flex gap-2">
              <button className={btnSecondary} disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Prev</button>
              <button className={btnSecondary} disabled={items.length < 25} onClick={() => setPage(p => p + 1)}>Next →</button>
            </span>
          </div>
        </Card>
      )}

      <Modal open={modal} title={editing ? "Edit Question" : "New Question"} onClose={() => setModal(false)} wide>
        <form onSubmit={save}>
          <FormError msg={err} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label="Question Text *"><TextArea required value={form.text || ""} onChange={e => set("text", e.target.value)} rows={2} /></Field></div>
            <Field label="Category"><TextInput value={form.category || ""} onChange={e => set("category", e.target.value)} placeholder="INTRODUCTION, EMBASSY, TECHNICAL…" /></Field>
            <Field label="Interview Type"><SelectInput value={form.interviewType || "EMBASSY_MOCK"} onChange={e => set("interviewType", e.target.value)}>
              {["EMBASSY_MOCK","AGENCY","LIVE","EMPLOYER","TECHNICAL","COMMUNICATION","PRACTICE"].map(t => <option key={t} value={t}>{t === "AGENCY" ? "AGENCY (Agency Interview)" : t === "LIVE" ? "LIVE (Live Interview)" : t.replace(/_/g, " ")}</option>)}
            </SelectInput></Field>
            <Field label="Occupation"><SelectInput value={form.occupationId || ""} onChange={e => set("occupationId", e.target.value)}><option value="">— All / generic —</option>{lookups.occupations.map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}</SelectInput></Field>
            <Field label="Country"><SelectInput value={form.countryId || ""} onChange={e => set("countryId", e.target.value)}><option value="">— All countries —</option>{lookups.countries.map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}</SelectInput></Field>
            <Field label="Employer"><SelectInput value={form.employerId || ""} onChange={e => set("employerId", e.target.value)}><option value="">— All employers —</option>{lookups.employers.map((o: any) => <option key={o.id} value={o.id}>{o.companyName}</option>)}</SelectInput></Field>
            <Field label="Visa Category"><SelectInput value={form.visaCategoryId || ""} onChange={e => set("visaCategoryId", e.target.value)}><option value="">— All visas —</option>{lookups.visas.map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}</SelectInput></Field>
            <Field label="Difficulty"><SelectInput value={form.difficulty || "MEDIUM"} onChange={e => set("difficulty", e.target.value)}>{["EASY","MEDIUM","HARD"].map(d => <option key={d}>{d}</option>)}</SelectInput></Field>
            <Field label="Language"><TextInput value={form.language || "English"} onChange={e => set("language", e.target.value)} /></Field>
            <Field label="Maximum Score"><TextInput type="number" value={form.maxScore || 10} onChange={e => set("maxScore", Number(e.target.value))} /></Field>
            <div className="sm:col-span-2"><Field label="Expected / Approved Answer (main)" hint="Sarah/evaluator use this as reference — it is never shown to applicants in assessment mode."><TextArea value={form.expectedAnswer || ""} onChange={e => set("expectedAnswer", e.target.value)} rows={3} /></Field></div>
            <div className="sm:col-span-2"><Field label="Key points (one per line)" hint="Semantic evaluation checks whether the applicant's meaning covers these points. Different wording is fine."><TextArea value={form.keyPoints || ""} onChange={e => set("keyPoints", e.target.value)} rows={3} /></Field></div>
            <Field label="Alternative acceptable answers (one per line)"><TextArea value={form.alternativeAnswers || ""} onChange={e => set("alternativeAnswers", e.target.value)} /></Field>
            <Field label="Follow-up questions (one per line)"><TextArea value={form.followUpQuestions || ""} onChange={e => set("followUpQuestions", e.target.value)} /></Field>
            <div className="sm:col-span-2"><Field label="Incorrect / misleading information to flag"><TextArea value={form.incorrectInfo || ""} onChange={e => set("incorrectInfo", e.target.value)} /></Field></div>
            <div className="sm:col-span-2"><Field label="Evaluation Criteria"><TextArea value={form.evaluationCriteria || ""} onChange={e => set("evaluationCriteria", e.target.value)} /></Field></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!form.isActive} onChange={e => set("isActive", e.target.checked)} className="h-4 w-4" /> Active</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!form.isApproved} onChange={e => set("isApproved", e.target.checked)} className="h-4 w-4" /> Approved for interviews</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!form.pinned} onChange={e => set("pinned", e.target.checked)} className="h-4 w-4" /> 📌 Pin — always include in new interviews</label>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className={btnSecondary} onClick={() => setModal(false)}>Cancel</button>
            <button disabled={saving} className={btnPrimary}>{saving ? "Saving…" : "Save question"}</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!answersFor} title="Approved Answer (versioned)" onClose={() => setAnswersFor(null)} wide>
        {answersFor && <>
          <p className="mb-3 text-sm font-medium text-slate-700">“{answersFor.text}”</p>
          {(answersFor.approvedAnswers || []).map((a: any) => (
            <div key={a.id} className="mb-3 rounded-lg bg-slate-50 p-3 text-sm">
              <p className="font-semibold">v{a.version} <span className="font-normal text-slate-400">{a.createdAt ? new Date(a.createdAt).toLocaleString() : ""}</span></p>
              <p className="mt-1 whitespace-pre-wrap">{a.mainAnswer}</p>
              {parseList(a.keyPoints).length > 0 && <p className="mt-1 text-xs text-slate-500">Key points: {parseList(a.keyPoints).join(" · ")}</p>}
            </div>
          ))}
          <form onSubmit={saveAnswerVersion} className="mt-4 border-t pt-4">
            <h4 className="mb-3 font-bold text-brand-900">Add new version</h4>
            <div className="grid gap-4">
              <Field label="Main approved answer"><TextArea value={answerForm.mainAnswer || ""} onChange={e => setAnswerForm({ ...answerForm, mainAnswer: e.target.value })} rows={3} /></Field>
              <Field label="Key points (one per line)"><TextArea value={answerForm.keyPoints || ""} onChange={e => setAnswerForm({ ...answerForm, keyPoints: e.target.value })} /></Field>
              <Field label="Alternative acceptable answers (one per line)"><TextArea value={answerForm.alternativeAnswers || ""} onChange={e => setAnswerForm({ ...answerForm, alternativeAnswers: e.target.value })} /></Field>
              <Field label="Required information"><TextArea value={answerForm.requiredInfo || ""} onChange={e => setAnswerForm({ ...answerForm, requiredInfo: e.target.value })} /></Field>
              <Field label="Incorrect / misleading information"><TextArea value={answerForm.incorrectInfo || ""} onChange={e => setAnswerForm({ ...answerForm, incorrectInfo: e.target.value })} /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Evaluation criteria"><TextArea value={answerForm.criteria || ""} onChange={e => setAnswerForm({ ...answerForm, criteria: e.target.value })} /></Field>
                <Field label="Reference documents"><TextArea value={answerForm.referenceDocs || ""} onChange={e => setAnswerForm({ ...answerForm, referenceDocs: e.target.value })} /></Field>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={btnSecondary} onClick={() => setAnswersFor(null)}>Close</button>
              <button className={btnPrimary}>Save new version</button>
            </div>
          </form>
        </>}
      </Modal>

      <Modal open={aiModal} title="AI Draft Questions (requires approval)" onClose={() => setAiModal(false)}>
        <form onSubmit={generateAI}>
          <FormError msg={err} />
          <div className="grid gap-4">
            <Field label="Occupation"><SelectInput value={aiForm.occupationId || ""} onChange={e => setAiForm({ ...aiForm, occupationId: e.target.value })}><option value="">— Pick or type topic below —</option>{lookups.occupations.map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}</SelectInput></Field>
            <Field label="Topic (if no occupation selected)"><TextInput value={aiForm.topic || ""} onChange={e => setAiForm({ ...aiForm, topic: e.target.value })} placeholder="e.g. Electrician safety" /></Field>
            <Field label="Country"><SelectInput value={aiForm.countryId || ""} onChange={e => setAiForm({ ...aiForm, countryId: e.target.value })}><option value="">—</option>{lookups.countries.map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}</SelectInput></Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Type"><SelectInput value={aiForm.interviewType} onChange={e => setAiForm({ ...aiForm, interviewType: e.target.value })}>{["EMBASSY_MOCK","AGENCY","LIVE","EMPLOYER","TECHNICAL","COMMUNICATION"].map(t => <option key={t} value={t}>{t === "AGENCY" ? "AGENCY (Agency Interview)" : t === "LIVE" ? "LIVE (Live Interview)" : t}</option>)}</SelectInput></Field>
              <Field label="Difficulty"><SelectInput value={aiForm.difficulty} onChange={e => setAiForm({ ...aiForm, difficulty: e.target.value })}>{["EASY","MEDIUM","HARD"].map(d => <option key={d}>{d}</option>)}</SelectInput></Field>
            </div>
          </div>
          <Alert tone="warn">Drafts are saved <strong>unapproved</strong> and will not be used in live interviews until staff review and approve them. Uses your configured AI provider (Ollama/Anthropic/mock).</Alert>
          <div className="flex justify-end gap-2">
            <button type="button" className={btnSecondary} onClick={() => setAiModal(false)}>Cancel</button>
            <button disabled={aiBusy} className={btnPrimary}>{aiBusy ? "Generating…" : "Generate drafts"}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
