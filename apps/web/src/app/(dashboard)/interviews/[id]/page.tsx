"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { apiGet, apiPost, apiPut, apiDelete, fmtDate, fmtScheduled, parseList, prettyStatus, attendanceInfo } from "@/lib/client";
import ScheduledDateTimeInput from "@/components/ScheduledDateTimeInput";
import { PageHeader, Card, Field, TextArea, TextInput, SelectInput, FormError, Loading, Alert, Badge, ScoreBadge, AttendanceBadge, btnPrimary, btnSecondary, btnDanger, CopyButton } from "@/components/ui";
import ReportView from "@/components/ReportView";
import InviteDialog from "@/components/InviteDialog";

function evList(v: unknown): string[] { return parseList(v); }

export default function InterviewDetailPage() {
  const { id } = useParams() as { id: string };
  const router = useRouter();
  const [it, setIt] = useState<any>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [tab, setTab] = useState<"overview" | "eval" | "report">("overview");
  const [remarks, setRemarks] = useState("");
  const [result, setResult] = useState("");
  const [status, setStatus] = useState("");
  const [reviewEdits, setReviewEdits] = useState<Record<string, { score: string; comment: string }>>({});
  const [link, setLink] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [scheduledAt, setScheduledAt] = useState("");
  const [assignedStaffId, setAssignedStaffId] = useState("");
  const [staffOptions, setStaffOptions] = useState<any[]>([]);
  // Inline edit/delete state (recordings, asked questions, answers)
  const [busyId, setBusyId] = useState("");
  const [editingQId, setEditingQId] = useState("");
  const [editQText, setEditQText] = useState("");
  const [editingRespId, setEditingRespId] = useState("");
  const [editAnswerText, setEditAnswerText] = useState("");
  // Single-video player: current part index (older interviews have per-answer parts; new ones are a single file)
  const [activeRecIdx, setActiveRecIdx] = useState(0);
  const [recErrorId, setRecErrorId] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);

  const load = useCallback(async () => {
    try {
      const d = await apiGet(`/api/interviews/${id}`);
      setIt(d); setRemarks(d.staffRemarks || ""); setResult(d.result || ""); setStatus(d.status || "");
      setAssignedStaffId(d.assignedStaffId || "");
      setScheduledAt(d.scheduledAt && !isNaN(new Date(d.scheduledAt).getTime()) ? new Date(d.scheduledAt).toISOString() : "");
      const edits: any = {};
      for (const e of d.evaluations || []) edits[e.id] = { score: String(e.score ?? ""), comment: e.reviewerComment || "" };
      setReviewEdits(edits);
    } catch (e: any) { setErr(e.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { apiGet("/api/users?pageSize=100").then((d: any) => setStaffOptions(d.items || [])).catch(() => setStaffOptions([])); }, []);

  if (err && !it) return <FormError msg={err} />;
  if (!it) return <Loading label="Loading interview…" />;

  async function regenerate() {
    setErr(""); setMsg("");
    try { const r = await apiPut(`/api/interviews/${it.id}`, { regenerateLink: true }); setLink(r.link); setIt(r); setMsg("New secure link generated (old token invalidated)."); }
    catch (e: any) { setErr(e.message); }
  }
  async function saveMeta(finalise = false) {
    setErr(""); setMsg("");
    try {
      const evaluations = (it.evaluations || []).map((e: any) => ({ id: e.id, score: reviewEdits[e.id]?.score === "" ? undefined : Number(reviewEdits[e.id]?.score), reviewerComment: reviewEdits[e.id]?.comment, humanReviewStatus: "CORRECTED" }));
      await apiPost(`/api/interviews/${it.id}/review`, { staffRemarks: remarks, result: result || undefined, evaluations, finalise });
      setMsg(finalise ? "Review finalised — interview marked REVIEWED." : "Review saved.");
      load();
    } catch (e: any) { setErr(e.message); }
  }
  async function saveStatus() {
    setErr(""); setMsg("");
    try {
      await apiPut(`/api/interviews/${it.id}`, {
        status, staffRemarks: remarks,
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        assignedStaffId: assignedStaffId || null,
      });
      setMsg("Interview details saved."); load();
    } catch (e: any) { setErr(e.message); }
  }

  async function deleteRecording(r: any) {
    if (!confirm(`Permanently delete this ${r.type} recording (${fmtDate(r.createdAt)})?\n\nThe private file and its record will be removed forever and cannot be recovered.`)) return;
    setErr(""); setMsg(""); setBusyId(r.id);
    try { await apiDelete(`/api/recordings/${r.id}`); setMsg("Recording deleted."); load(); }
    catch (e: any) { setErr(e.message); } finally { setBusyId(""); }
  }
  async function deleteQuestion(q: any, idx: number) {
    if (!confirm(`Delete question Q${idx + 1} from this interview?\n\n“${q.text}”\n\nIts recorded answer and AI evaluation (if any) will also be removed, remaining questions renumber, the overall score is recalculated and the generated report summary is cleared. This cannot be undone.`)) return;
    setErr(""); setMsg(""); setBusyId(q.id);
    try { await apiDelete(`/api/interviews/${it.id}/questions/${q.id}`); setMsg(`Question Q${idx + 1} deleted.`); setEditingQId(""); load(); }
    catch (e: any) { setErr(e.message); } finally { setBusyId(""); }
  }
  async function saveQuestionEdit(q: any) {
    if (!editQText.trim()) { setErr("Question text cannot be empty."); return; }
    setErr(""); setBusyId(q.id);
    try { await apiPut(`/api/interviews/${it.id}/questions/${q.id}`, { text: editQText.trim() }); setMsg("Question updated."); setEditingQId(""); load(); }
    catch (e: any) { setErr(e.message); } finally { setBusyId(""); }
  }
  async function saveAnswerEdit(resp: any) {
    setErr(""); setBusyId(resp.id);
    try { await apiPut(`/api/interviews/${it.id}/responses/${resp.id}`, { answerText: editAnswerText }); setMsg("Answer updated."); setEditingRespId(""); load(); }
    catch (e: any) { setErr(e.message); } finally { setBusyId(""); }
  }
  async function deleteAnswer(resp: any, idx: number) {
    if (!confirm(`Delete the recorded answer for Q${idx + 1}?\n\nThe answer and its AI evaluation will be removed (the question stays, shown as not answered), the overall score is recalculated and the generated report summary is cleared. This cannot be undone.`)) return;
    setErr(""); setMsg(""); setBusyId(resp.id);
    try { await apiDelete(`/api/interviews/${it.id}/responses/${resp.id}`); setMsg(`Answer for Q${idx + 1} deleted.`); setEditingRespId(""); load(); }
    catch (e: any) { setErr(e.message); } finally { setBusyId(""); }
  }
  async function deleteInterview() {
    if (!confirm(`PERMANENTLY DELETE interview ${it.reference}?\n\nThis removes the interview, all its questions, answers, evaluations, report and recording files. This cannot be undone (the applicant record itself is kept).`)) return;
    setErr(""); setBusyId("interview");
    try { await apiDelete(`/api/interviews/${it.id}`); router.push("/interviews"); }
    catch (e: any) { setErr(e.message); setBusyId(""); }
  }

  const responsesByOrder = new Map<number, any>((it.responses || []).map((r: any) => [r.order, r]));
  const evalByResponse = new Map<string, any>((it.evaluations || []).map((e: any) => [e.responseId, e]));
  const recordings = [...(it.recordings || [])].sort((a: any, b: any) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const recIdx = Math.min(activeRecIdx, Math.max(0, recordings.length - 1));
  const activeRec = recordings[recIdx] || null;
  const watchLiveInProgress = !!it.startedAt && !["COMPLETED", "REVIEWED", "CANCELLED", "EXPIRED"].includes(it.status);

  return (
    <div>
      <Link href="/interviews" className="text-sm font-semibold text-brand-600 hover:underline">← Interviews</Link>
      <PageHeader title={it.reference} subtitle={`${it.applicant?.fullName} · ${it.occupationName || it.job?.title || ""} · ${it.country?.name || ""} · ${it.employer?.companyName || ""}`}
        actions={<>
          <span className="flex items-center gap-2"><AttendanceBadge info={attendanceInfo(it)} long /><Badge value={it.status} /><ScoreBadge score={it.overallScore} /></span>
          <button className={btnPrimary} onClick={() => setInviteOpen(true)}>✉️ Invite applicant</button>
          {watchLiveInProgress && <Link href={`/interviews/${it.id}/watch`} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-500">👁️ Watch live</Link>}
          <button className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-500" onClick={() => { setTab("report"); window.scrollTo({ top: 0, behavior: "smooth" }); }}>👁️ View report</button>
          <a className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-500" href={`/api/interviews/${it.id}/report-pdf`} download={`FCAI-${it.reference}-report.pdf`}>⬇ Download PDF</a>
          {it.type === "LIVE" && <Link href={`/interviews/${it.id}/live`} target="_blank" className={btnPrimary}>🎥 Join live interview (staff window)</Link>}
          <button className={btnSecondary} onClick={regenerate}>Regenerate secure link</button>
          <button className={btnPrimary} onClick={() => window.print()}>🖨️ Print / PDF report</button>
          <button className={btnDanger} disabled={busyId === "interview"} onClick={deleteInterview}>{busyId === "interview" ? "Deleting…" : "🗑️ Delete interview"}</button>
        </>} />
      <FormError msg={err} />
      {msg && <Alert tone="success">{msg}</Alert>}
      {link && (
        <Alert tone="success">
          New applicant link (copy now, token shown once):
          <span className="mt-1 flex flex-wrap items-center gap-2"><code className="break-all rounded bg-white/70 px-2 py-1 text-xs">{link}</code><CopyButton text={link} /></span>
        </Alert>
      )}
      <div className="no-print mb-4 flex gap-2">
        {(["overview", "eval", "report"] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} className={tab === t ? btnPrimary : btnSecondary}>
            {t === "overview" ? "Overview & Review" : t === "eval" ? "Responses & Evaluation" : "Report"}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="p-6 lg:col-span-2">
            <h3 className="mb-3 font-bold text-brand-900">Interview details</h3>
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs font-semibold uppercase text-slate-400">Applicant</dt><dd><Link className="font-medium text-brand-700 hover:underline" href={`/applicants/${it.applicantId}`}>{it.applicant?.fullName}</Link> ({it.applicant?.applicantCode})</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-400">Passport (restricted)</dt><dd className="font-mono text-xs">{it.applicant?.passportNumber}</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-400">Employer</dt><dd>{it.employer?.companyName || "—"}</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-400">Country / Visa</dt><dd>{it.country?.name || "—"} · {it.visaCategory?.name || "—"}</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-400">Type / Mode / Language</dt><dd>{prettyStatus(it.type)} · {it.mode} · {it.language}</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-400">Attendance</dt><dd><AttendanceBadge info={attendanceInfo(it)} long />{attendanceInfo(it).kind === "notattended" && <span className="block text-xs text-slate-400">Notify the applicant (email / WhatsApp / SMS) from the Invite button above.</span>}{attendanceInfo(it).kind === "cancelled" && <span className="block text-xs text-slate-400">Cancelled after starting — {it.responses?.length || 0} answer(s) recorded. You can resume via a regenerated link.</span>}</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-400">Scheduled</dt><dd>{fmtScheduled(it.scheduledAt)}{it.scheduledAt && <span className="text-xs text-slate-400"> (Sri Lanka time)</span>}</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-400">Started / Completed / Duration</dt><dd>{fmtDate(it.startedAt)} → {fmtDate(it.completedAt)}{it.durationSec ? ` · ${Math.round(it.durationSec / 60)} min` : ""}</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-400">Assigned staff</dt><dd>{it.assignedStaff?.fullName || "—"}</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-400">Questions / Responses</dt><dd>{it.questions?.length} / {it.responses?.length}</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-400">Result (advisory)</dt><dd>{it.result ? prettyStatus(it.result) : "—"}</dd></div>
            </dl>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <Field label="Status"><SelectInput value={status} onChange={e => setStatus(e.target.value)}>
                {["DRAFT","PENDING","INVITATION_SENT","LINK_GENERATED","NOT_STARTED","STARTED","IN_PROGRESS","COMPLETED","EXPIRED","CANCELLED","REVIEWED"].map(s => <option key={s} value={s}>{prettyStatus(s)}</option>)}
              </SelectInput></Field>
              <Field label="Result recommendation"><SelectInput value={result} onChange={e => setResult(e.target.value)}>
                <option value="">—</option><option value="PASS_RECOMMENDED">Pass recommended</option><option value="BORDERLINE_REVIEW">Borderline — review</option><option value="DEVELOPMENT_RECOMMENDED">Development recommended</option>
              </SelectInput></Field>
              <div className="sm:col-span-2"><Field label="Staff remarks"><TextArea value={remarks} onChange={e => setRemarks(e.target.value)} rows={4} /></Field></div>
              <div className="sm:col-span-2"><Field label="Scheduled date / time (Sri Lanka time)"><ScheduledDateTimeInput value={scheduledAt} onChange={setScheduledAt} /></Field></div>
              <Field label="Assigned staff"><SelectInput value={assignedStaffId} onChange={e => setAssignedStaffId(e.target.value)}>
                <option value="">— Unassigned —</option>
                {staffOptions.map((s: any) => <option key={s.id} value={s.id}>{s.fullName} ({s.role?.name || ""})</option>)}
                {assignedStaffId && !staffOptions.some((s: any) => s.id === assignedStaffId) && it.assignedStaff ? <option value={assignedStaffId}>{it.assignedStaff.fullName}</option> : null}
              </SelectInput></Field>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className={btnSecondary} onClick={saveStatus}>Save details</button>
              <button className={btnPrimary} onClick={() => saveMeta(false)}>Save review</button>
              <button className={btnPrimary} onClick={() => saveMeta(true)}>Finalise review (REVIEWED)</button>
            </div>
            <p className="mt-3 text-xs text-slate-400">AI scores are advisory only. A human reviewer must approve or correct results before any recruitment decision.</p>
          </Card>
          <div className="space-y-6">
            <Card className="p-6">
              <h3 className="mb-1 font-bold text-brand-900">Interview video (private)</h3>
              {recordings.length === 0 ? <p className="text-sm text-slate-400">No recording uploaded. Consent-gated browser recording appears here after an interview — as one video for the whole interview.</p> : (
                <div>
                  <p className="mb-2 text-xs text-slate-500">
                    {recordings.length > 1
                      ? <>One video, recorded in {recordings.length} parts (older per-answer recording) — plays through automatically. Now recording as a single file.</>
                      : <>One video for the whole interview · {fmtDate(activeRec.createdAt)} · Consent: {activeRec.consentGiven ? "Yes" : "No"}{activeRec.sizeBytes ? ` · ${Math.round(activeRec.sizeBytes / 1024)} KB` : ""}</>}
                  </p>
                  {activeRec && (
                    <>
                      <video
                        key={activeRec.id}
                        ref={videoRef}
                        controls
                        preload="metadata"
                        playsInline
                        src={`/api/recordings/${activeRec.id}`}
                        onError={() => setRecErrorId(activeRec.id)}
                        onLoadedMetadata={(e) => {
                          // MediaRecorder WebMs often report Infinity duration (no finalised duration
                          // segment) which breaks the seek bar. Seeking to the end once forces the
                          // browser to compute the real duration, then we jump back to the start.
                          const v = e.currentTarget;
                          if (Number.isFinite(v.duration)) return;
                          const fix = () => { v.removeEventListener("timeupdate", fix); try { v.currentTime = 0; } catch { /* ignore */ } };
                          v.addEventListener("timeupdate", fix);
                          try { v.currentTime = Number.MAX_SAFE_INTEGER; } catch { /* ignore */ }
                        }}
                        onEnded={() => {
                          if (recIdx < recordings.length - 1) {
                            setActiveRecIdx(recIdx + 1); setRecErrorId("");
                            setTimeout(() => videoRef.current?.play().catch(() => null), 80);
                          }
                        }}
                        className="w-full rounded-xl bg-black"
                      />
                      {recErrorId === activeRec.id && (
                        <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                          ⚠️ This part could not be played — its file is not available on the server (recordings saved before persistent storage was enabled were lost on redeploy). Try <a className="font-semibold underline" href={`/api/recordings/${activeRec.id}`}>downloading it</a> to confirm, or delete the entry below. New interviews store one persistent video file and play normally.
                        </div>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                        <span className="text-xs font-semibold text-slate-500">{recordings.length > 1 ? `Part ${recIdx + 1} of ${recordings.length}` : activeRec.type}</span>
                        <a className="font-semibold text-brand-700 hover:underline" href={`/api/recordings/${activeRec.id}`} target="_blank" rel="noreferrer">▶ Play from server</a>
                        <a className="text-slate-500 hover:underline" href={`/api/recordings/${activeRec.id}`} download>⬇ Download video</a>
                        <button className={btnDanger + " px-2.5 py-1 text-xs"} disabled={busyId === activeRec.id} onClick={() => deleteRecording(activeRec)}>{busyId === activeRec.id ? "Deleting…" : "🗑️ Delete recording"}</button>
                      </div>
                      {recordings.length > 1 && (
                        <details className="mt-3 text-sm">
                          <summary className="cursor-pointer font-semibold text-slate-600">Recording parts ({recordings.length})</summary>
                          <ul className="mt-2 space-y-1.5">
                            {recordings.map((r: any, i: number) => (
                              <li key={r.id} className={`flex flex-wrap items-center gap-2 rounded px-2 py-1 ${i === recIdx ? "bg-brand-50" : ""}`}>
                                <span className="min-w-0 flex-1 text-xs text-slate-600">Part {i + 1} · {fmtDate(r.createdAt)} · {r.sizeBytes ? `${Math.round(r.sizeBytes / 1024)} KB` : ""}</span>
                                <button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => { setActiveRecIdx(i); setRecErrorId(""); }}>▶ Play part</button>
                                <button className={btnDanger + " px-2.5 py-1 text-xs"} disabled={busyId === r.id} onClick={() => deleteRecording(r)}>{busyId === r.id ? "Deleting…" : "🗑️ Delete"}</button>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </>
                  )}
                </div>
              )}
            </Card>
            <Card className="p-6">
              <h3 className="mb-1 font-bold text-brand-900">Questions in this interview</h3>
              <p className="mb-3 text-xs text-slate-400">Previously asked questions — edit the wording or delete a question (with its answer/evaluation) if needed.</p>
              {(it.questions || []).length === 0 ? <p className="text-sm text-slate-400">No questions in this interview.</p> : (
                <ol className="list-decimal space-y-2.5 pl-5 text-sm text-slate-600">
                  {(it.questions || []).map((q: any, idx: number) => (
                    <li key={q.id}>
                      {editingQId === q.id ? (
                        <div className="space-y-2">
                          <TextArea value={editQText} onChange={e => setEditQText(e.target.value)} rows={2} />
                          <div className="flex gap-1.5">
                            <button className={btnPrimary + " px-2.5 py-1 text-xs"} disabled={busyId === q.id} onClick={() => saveQuestionEdit(q)}>{busyId === q.id ? "Saving…" : "Save"}</button>
                            <button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => setEditingQId("")}>Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <span className="flex flex-wrap items-start gap-1.5">
                          <span className="min-w-0 flex-1">{q.text}</span>
                          <button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => { setEditingQId(q.id); setEditQText(q.text); }}>✏️ Edit</button>
                          <button className={btnDanger + " px-2.5 py-1 text-xs"} disabled={busyId === q.id} onClick={() => deleteQuestion(q, idx)}>{busyId === q.id ? "Deleting…" : "🗑️ Delete"}</button>
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
        </div>
      )}

      {tab === "eval" && (
        <Card className="p-6">
          <h3 className="mb-4 font-bold text-brand-900">Responses, AI evaluation & human correction</h3>
          {(it.questions || []).map((q: any, idx: number) => {
            const resp = responsesByOrder.get(idx + 1);
            const ev = resp ? evalByResponse.get(resp.id) : (it.evaluations || []).find((e: any) => !e.responseId);
            return (
              <div key={q.id} className="mb-5 rounded-xl border border-slate-200 p-4 last:mb-0">
                <div className="flex flex-wrap items-start gap-2">
                  <p className="min-w-0 flex-1 text-sm font-semibold text-brand-900">Q{idx + 1}. {q.text}</p>
                  <span className="flex gap-1.5">
                    <button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => { setEditingQId(editingQId === q.id ? "" : q.id); setEditQText(q.text); }}>✏️ Edit question</button>
                    <button className={btnDanger + " px-2.5 py-1 text-xs"} disabled={busyId === q.id} onClick={() => deleteQuestion(q, idx)}>{busyId === q.id ? "Deleting…" : "🗑️ Delete question"}</button>
                  </span>
                </div>
                {editingQId === q.id && (
                  <div className="mt-2 space-y-2">
                    <TextArea value={editQText} onChange={e => setEditQText(e.target.value)} rows={2} />
                    <div className="flex gap-1.5">
                      <button className={btnPrimary + " px-2.5 py-1 text-xs"} disabled={busyId === q.id} onClick={() => saveQuestionEdit(q)}>{busyId === q.id ? "Saving…" : "Save question"}</button>
                      <button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => setEditingQId("")}>Cancel</button>
                    </div>
                  </div>
                )}
                {resp ? (
                  <>
                    {editingRespId === resp.id ? (
                      <div className="mt-2 space-y-2">
                        <TextArea value={editAnswerText} onChange={e => setEditAnswerText(e.target.value)} rows={3} aria-label="Edit answer" />
                        <div className="flex gap-1.5">
                          <button className={btnPrimary + " px-2.5 py-1 text-xs"} disabled={busyId === resp.id} onClick={() => saveAnswerEdit(resp)}>{busyId === resp.id ? "Saving…" : "Save answer"}</button>
                          <button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => setEditingRespId("")}>Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-sm">{resp.answerText || <em className="text-slate-400">(no answer recorded)</em>}</p>
                        <div className="mt-1.5 flex gap-1.5">
                          <button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => { setEditingRespId(resp.id); setEditAnswerText(resp.answerText || ""); }}>✏️ Edit answer</button>
                          <button className={btnDanger + " px-2.5 py-1 text-xs"} disabled={busyId === resp.id} onClick={() => deleteAnswer(resp, idx)}>{busyId === resp.id ? "Deleting…" : "🗑️ Delete answer"}</button>
                        </div>
                      </>
                    )}
                    {ev ? (
                      <div className="mt-3 grid gap-4 lg:grid-cols-2">
                        <div className="text-sm">
                          <div className="flex flex-wrap items-center gap-2">
                            <ScoreBadge score={ev.score} />
                            <span className="text-xs text-slate-400">engine: {ev.engine} · review: {ev.humanReviewStatus}</span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                            {[["Relevance", ev.relevance],["Accuracy", ev.accuracy],["Completeness", ev.completeness],["Knowledge", ev.professionalKnowledge],["Communication", ev.communication],["Consistency", ev.consistency]].map(([l, v]: any) => (
                              <span key={l} className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">{l}: {v ?? "—"}</span>
                            ))}
                          </div>
                          {evList(ev.positiveObservations).length > 0 && <p className="mt-2"><strong className="text-emerald-700">Positive:</strong> {evList(ev.positiveObservations).join(" ")}</p>}
                          {evList(ev.missingInfo).length > 0 && <p className="mt-1"><strong className="text-amber-700">Missing:</strong> {evList(ev.missingInfo).join(" ")}</p>}
                          {evList(ev.incorrectInfo).length > 0 && <p className="mt-1"><strong className="text-red-700">Incorrect:</strong> {evList(ev.incorrectInfo).join(" ")}</p>}
                          {ev.explanation && <p className="mt-1 text-slate-500">{ev.explanation}</p>}
                          {ev.suggestion && <p className="mt-1"><strong>Suggested improvement:</strong> {ev.suggestion}</p>}
                        </div>
                        <div className="grid gap-2">
                          <Field label="Corrected score (0-100)"><input type="number" min={0} max={100} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={reviewEdits[ev.id]?.score ?? ""} onChange={e => setReviewEdits({ ...reviewEdits, [ev.id]: { ...(reviewEdits[ev.id] || {}), score: e.target.value } })} /></Field>
                          <Field label="Reviewer comment"><TextArea rows={2} value={reviewEdits[ev.id]?.comment ?? ""} onChange={e => setReviewEdits({ ...reviewEdits, [ev.id]: { ...(reviewEdits[ev.id] || { score: "" }), comment: e.target.value } })} /></Field>
                        </div>
                      </div>
                    ) : <p className="mt-2 text-sm text-slate-400">Not yet evaluated.</p>}
                  </>
                ) : <p className="mt-2 text-sm text-slate-400">Not answered yet.</p>}
              </div>
            );
          })}
          <div className="no-print mt-4 flex gap-2">
            <button className={btnPrimary} onClick={() => saveMeta(false)}>Save corrections</button>
            <button className={btnSecondary} onClick={() => saveMeta(true)}>Finalise review</button>
          </div>
        </Card>
      )}

      {tab === "report" && <ReportView it={it} />}
      <InviteDialog interview={it} open={inviteOpen} onClose={() => setInviteOpen(false)} />
      {/* Printable report is also rendered (hidden on screen in other tabs via print CSS in ReportView when active) */}
    </div>
  );
}

