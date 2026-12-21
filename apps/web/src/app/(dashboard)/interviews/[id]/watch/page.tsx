"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { apiGet, fmtDate } from "@/lib/client";
import { PageHeader, Card, FormError, Loading, Alert, Badge } from "@/components/ui";

/**
 * Staff-only live watch for an in-progress mock interview. The applicant
 * cannot see staff, staff camera/mic are never turned on, and nothing is
 * sent to the applicant's page. Video comes from the (consented) recording
 * stream as chunks upload; answers/presence update every few seconds.
 */
export default function InterviewWatchPage() {
  const { id } = useParams() as { id: string };
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");
  const [src, setSrc] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastSizeRef = useRef<number>(0);
  const restoreRef = useRef<{ t: number; play: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await apiGet(`/api/interviews/${id}/watch`);
      setData(d);
      setErr("");
      const rec = d.recording;
      if (rec && rec.sizeBytes && rec.sizeBytes !== lastSizeRef.current) {
        const grew = rec.sizeBytes > lastSizeRef.current;
        lastSizeRef.current = rec.sizeBytes;
        const v = videoRef.current;
        if (grew && v) restoreRef.current = { t: v.currentTime || 0, play: !v.paused && !v.ended };
        setSrc(`/api/recordings/${rec.id}?v=${rec.sizeBytes}`);
      }
    } catch (e: any) { setErr(e.message); }
  }, [id]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const t = window.setInterval(() => { void load(); }, 4000);
    return () => window.clearInterval(t);
  }, [load]);

  if (err && !data) return <FormError msg={err} />;
  if (!data) return <Loading label="Connecting to live watch…" />;

  const it = data.interview;
  const presence = data.presence;
  const stale = data.presenceStale;
  const responsesByOrder = new Map<number, any>((data.responses || []).map((r: any) => [r.order, r]));
  const currentOrder: number | null = presence?.order ?? null;
  const terminal = ["COMPLETED", "REVIEWED", "CANCELLED", "EXPIRED"].includes(it.status);
  const statusLine = terminal
    ? `Interview ${String(it.status).toLowerCase()}`
    : stale
      ? `Applicant page heartbeat stale (${data.presenceAgeSec}s ago) — may be paused or closed`
      : presence?.speaking
        ? "Sarah is speaking…"
        : presence?.listening
          ? "Listening to the applicant…"
          : presence
            ? "Applicant connected — waiting…"
            : "Waiting for the applicant to begin…";

  return (
    <div>
      <Link href={`/interviews/${id}`} className="text-sm font-semibold text-brand-600 hover:underline">← Back to interview</Link>
      <PageHeader
        title={`👁️ Watch live — ${it.reference}`}
        subtitle={`${it.applicant?.fullName || ""} · ${it.applicant?.applicantCode || ""} · ${it.type?.replace(/_/g, " ")} · ${it.language || ""}`}
        actions={<span className="flex items-center gap-2"><Badge value={it.status} />{!terminal && <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-xs font-bold text-white"><span className="h-2 w-2 animate-pulse rounded-full bg-white" />STAFF WATCH</span>}</span>}
      />
      <FormError msg={err} />
      <Alert tone="info">
        <strong>Silent staff watch.</strong> The applicant cannot see you and your camera/microphone are never turned on.
        Video updates every few seconds as recording chunks upload; answers and the live recognized text update continuously.
      </Alert>

      <div className="mt-4 grid gap-6 lg:grid-cols-5">
        <Card className="p-4 lg:col-span-3">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${terminal ? "bg-slate-200 text-slate-700" : stale ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>
              <span className={`h-2 w-2 rounded-full ${terminal ? "bg-slate-400" : stale ? "bg-amber-500" : "animate-pulse bg-emerald-500"}`} />
              {statusLine}
            </span>
            <span className="text-xs text-slate-400">Started {fmtDate(it.startedAt)} · Answered {data.answeredCount}/{data.totalQuestions}</span>
            {data.presenceAgeSec !== null && data.presenceAgeSec !== undefined && !terminal && (
              <span className="text-xs text-slate-400">· updated {data.presenceAgeSec}s ago</span>
            )}
          </div>
          {data.recording ? (
            <>
              <video
                ref={videoRef}
                src={src || undefined}
                controls
                autoPlay
                muted
                playsInline
                className="aspect-video w-full rounded-xl bg-black object-cover"
                onLoadedMetadata={() => {
                  const r = restoreRef.current;
                  const v = videoRef.current;
                  if (!r || !v) return;
                  restoreRef.current = null;
                  try {
                    if (r.t > 0.5 && isFinite(v.duration) && r.t < v.duration - 1) v.currentTime = r.t;
                  } catch { /* position restore is best-effort */ }
                  if (r.play) void v.play().catch(() => null);
                }}
              />
              <p className="mt-2 text-xs text-slate-400">
                Applicant camera (consented recording, near-live) · {(data.recording.sizeBytes / 1024 / 1024).toFixed(1)} MB so far · {fmtDate(data.recording.createdAt)}
              </p>
            </>
          ) : (
            <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-slate-900 px-6 text-center text-sm text-slate-300">
              No video yet — recording starts when the applicant consents and their camera is available. Answers below still update live.
            </div>
          )}

          <div className="mt-4 rounded-xl bg-brand-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">
              {data.currentQuestion ? `Now asking — question ${data.currentQuestion.order}` : "Current question"}
            </p>
            <p className="mt-1 font-medium text-brand-900">{data.currentQuestion?.text || (terminal ? "Interview finished." : "Waiting for the first question…")}</p>
            <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-brand-600">Applicant answer — live recognized text</p>
            <p className="mt-1 min-h-[3rem] whitespace-pre-wrap rounded-lg bg-white px-3 py-2 text-sm text-slate-800">
              {presence?.draft?.trim()
                ? `“${presence.draft}”`
                : presence?.listening
                  ? <span className="text-slate-400">Listening… no speech recognized yet.</span>
                  : <span className="text-slate-400">—</span>}
            </p>
          </div>
        </Card>

        <Card className="p-4 lg:col-span-2">
          <h3 className="mb-3 font-bold text-brand-900">Questions & answers so far</h3>
          <ol className="space-y-3">
            {(data.questions || []).map((q: any) => {
              const r = responsesByOrder.get(q.order);
              const isCurrent = !r && currentOrder === q.order;
              return (
                <li key={q.order} className={`rounded-lg border p-3 text-sm ${isCurrent ? "border-brand-300 bg-brand-50" : r ? "border-slate-200" : "border-slate-100 text-slate-400"}`}>
                  <p className="font-semibold text-slate-800">Q{q.order}. {q.text}</p>
                  <p className="mt-1 whitespace-pre-wrap text-slate-600">
                    {r ? r.answerText : isCurrent ? (presence?.listening ? "🎙️ Answering now…" : "— awaiting answer —") : "— pending —"}
                  </p>
                  {r?.createdAt && <p className="mt-1 text-[11px] text-slate-400">{fmtDate(r.createdAt)}</p>}
                </li>
              );
            })}
          </ol>
          {terminal && (
            <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
              This interview has finished.{" "}
              <Link href={`/interviews/${id}`} className="font-semibold text-brand-700 hover:underline">Open the full interview & report →</Link>
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
