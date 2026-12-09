"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { apiGet, apiPost, apiPut, fmtDate, parseList, prettyStatus } from "@/lib/client";
import { PageHeader, Card, Field, TextArea, SelectInput, FormError, Loading, Alert, Badge, ScoreBadge, btnPrimary, btnSecondary, CopyButton } from "@/components/ui";
import ReportView from "@/components/ReportView";
import InviteDialog from "@/components/InviteDialog";

function evList(v: unknown): string[] { return parseList(v); }

export default function InterviewDetailPage() {
  const { id } = useParams() as { id: string };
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

  const load = useCallback(async () => {
    try {
      const d = await apiGet(`/api/interviews/${id}`);
      setIt(d); setRemarks(d.staffRemarks || ""); setResult(d.result || ""); setStatus(d.status || "");
      const edits: any = {};
      for (const e of d.evaluations || []) edits[e.id] = { score: String(e.score ?? ""), comment: e.reviewerComment || "" };
      setReviewEdits(edits);
    } catch (e: any) { setErr(e.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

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
    setErr("");
    try { await apiPut(`/api/interviews/${it.id}`, { status, staffRemarks: remarks }); setMsg("Status saved."); load(); }
    catch (e: any) { setErr(e.message); }
  }

  const responsesByOrder = new Map<number, any>((it.responses || []).map((r: any) => [r.order, r]));
  const evalByResponse = new Map<string, any>((it.evaluations || []).map((e: any) => [e.responseId, e]));

  return (
    <div>
      <Link href="/interviews" className="text-sm font-semibold text-brand-600 hover:underline">← Interviews</Link>
      <PageHeader title={it.reference} subtitle={`${it.applicant?.fullName} · ${it.occupationName || it.job?.title || ""} · ${it.country?.name || ""} · ${it.employer?.companyName || ""}`}
        actions={<>
          <span className="flex items-center gap-2"><Badge value={it.status} /><ScoreBadge score={it.overallScore} /></span>
          <button className={btnPrimary} onClick={() => setInviteOpen(true)}>✉️ Invite applicant</button>
          <button className={btnSecondary} onClick={regenerate}>Regenerate secure link</button>
          <button className={btnPrimary} onClick={() => window.print()}>🖨️ Print / PDF report</button>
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
              <div><dt className="text-xs font-semibold uppercase text-slate-400">Scheduled</dt><dd>{fmtDate(it.scheduledAt)}</dd></div>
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
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className={btnSecondary} onClick={saveStatus}>Save status</button>
              <button className={btnPrimary} onClick={() => saveMeta(false)}>Save review</button>
              <button className={btnPrimary} onClick={() => saveMeta(true)}>Finalise review (REVIEWED)</button>
            </div>
            <p className="mt-3 text-xs text-slate-400">AI scores are advisory only. A human reviewer must approve or correct results before any recruitment decision.</p>
          </Card>
          <div className="space-y-6">
            <Card className="p-6">
              <h3 className="mb-3 font-bold text-brand-900">Recordings (private)</h3>
              {(it.recordings || []).length === 0 ? <p className="text-sm text-slate-400">No recordings uploaded. Consent-gated browser recording appears here after an interview.</p> : (
                <ul className="space-y-3 text-sm">
                  {it.recordings.map((r: any) => (
                    <li key={r.id} className="border-b pb-3 last:border-0">
                      <span className="font-medium">{r.type} · {fmtDate(r.createdAt)}</span>
                      <span className="block text-xs text-slate-400">Consent: {r.consentGiven ? "Yes" : "No"} · {r.sizeBytes ? `${Math.round(r.sizeBytes / 1024)} KB` : ""}</span>
                      <a className="text-sm font-semibold text-brand-700 hover:underline" href={`/api/recordings/${r.id}`}>▶ Play / download (staff only)</a>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card className="p-6">
              <h3 className="mb-3 font-bold text-brand-900">Questions in this interview</h3>
              <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-600">
                {(it.questions || []).map((q: any) => <li key={q.id}>{q.text}</li>)}
              </ol>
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
                <p className="text-sm font-semibold text-brand-900">Q{idx + 1}. {q.text}</p>
                {resp ? (
                  <>
                    <p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-sm">{resp.answerText || <em className="text-slate-400">(no answer recorded)</em>}</p>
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

