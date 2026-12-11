"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { apiGet, apiPost, apiPut, fmtDate, prettyStatus } from "@/lib/client";
import { PageHeader, Card, Field, TextArea, FormError, Loading, Alert, Badge, ScoreBadge, btnPrimary, btnSecondary, btnDanger } from "@/components/ui";

/**
 * Staff live-interview window (separate window from the interview detail page).
 * Two-way WebRTC video with the applicant (who joined from their secure link);
 * signaling is polled via /api/interviews/[id]/live. The interviewer can send
 * guide questions to the applicant's screen, record the call (uploaded as one
 * video), take notes, then end + complete the interview.
 */
export default function LiveInterviewPage() {
  const { id } = useParams() as { id: string };
  const router = useRouter();
  const [it, setIt] = useState<any>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [session, setSession] = useState<any>(null);
  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [notes, setNotes] = useState("");
  const [sentOrder, setSentOrder] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [recBusy, setRecBusy] = useState(false);
  const [completed, setCompleted] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pollRef = useRef<number | undefined>(undefined);
  const offerSentRef = useRef(false);
  const candProcessedRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const pendingChunksRef = useRef<Blob[]>([]);
  const recPartRef = useRef(0);
  const recMimeRef = useRef("video/webm");
  const flushChainRef = useRef<Promise<void>>(Promise.resolve());

  const load = useCallback(async () => {
    try {
      const d = await apiGet(`/api/interviews/${id}`);
      setIt(d);
      setNotes(d.staffRemarks || "");
      if (d.status === "COMPLETED" || d.status === "REVIEWED") setCompleted(true);
    } catch (e: any) { setErr(e.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const signal = useCallback(async (body: any) => {
    return apiPost(`/api/interviews/${id}/live`, { role: "staff", ...body });
  }, [id]);

  async function uploadPendingParts(final: boolean) {
    const parts = pendingChunksRef.current.splice(0, pendingChunksRef.current.length);
    if (!parts.length) return;
    const blob = new Blob(parts, { type: recMimeRef.current });
    if (!blob.size) return;
    const fd = new FormData();
    fd.append("file", blob, recMimeRef.current.includes("mp4") ? "interview-part.mp4" : "interview-part.webm");
    fd.append("type", "VIDEO");
    fd.append("consent", "true");
    fd.append("partIndex", String(recPartRef.current));
    if (final) fd.append("final", "true");
    const res = await fetch(`/api/interviews/${id}/recordings`, { method: "POST", credentials: "same-origin", body: fd });
    if (!res.ok) throw new Error(`Recording upload failed (${res.status})`);
    recPartRef.current++;
  }
  function flushRecording(final = false) {
    const run = async (): Promise<void> => { await uploadPendingParts(final).catch(() => null); };
    flushChainRef.current = flushChainRef.current.then(run, run);
    return flushChainRef.current;
  }

  const poll = useCallback(async () => {
    try {
      const s = await signal({ action: "state" });
      setSession(s);
      const pc = pcRef.current;
      if (pc && s.applicantJoinedAt && !offerSentRef.current) {
        offerSentRef.current = true;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await signal({ action: "signal", kind: "offer", description: pc.localDescription });
      }
      if (pc && s.answer && pc.remoteDescription?.type !== "answer") {
        try { await pc.setRemoteDescription(s.answer); } catch { /* not ready yet */ }
      }
      if (pc && Array.isArray(s.candidatesApplicant)) {
        while (candProcessedRef.current < s.candidatesApplicant.length) {
          const cand = s.candidatesApplicant[candProcessedRef.current++];
          try { await pc.addIceCandidate(cand); } catch { /* may arrive before remote description */ }
        }
      }
    } catch { /* best-effort polling */ }
  }, [signal]);

  async function joinCall() {
    setErr(""); setMsg(""); setJoining(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera/microphone is not available in this browser. Please use Chrome/Edge over https.");
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: true });
      } catch (e1: any) {
        if (e1?.name === "NotAllowedError" || e1?.name === "SecurityError") throw e1;
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      }
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        await localVideoRef.current.play().catch(() => null);
      }
      const s = await signal({ action: "join" });
      setSession(s);
      const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      pcRef.current = pc;
      stream.getTracks().forEach(t => pc.addTrack(t, stream));
      pc.ontrack = (e) => {
        if (e.streams[0]) {
          remoteStreamRef.current = e.streams[0];
          if (remoteVideoRef.current) remoteVideoRef.current.srcObject = e.streams[0];
        }
      };
      pc.onicecandidate = (e) => { if (e.candidate) void signal({ action: "signal", kind: "candidate", candidate: e.candidate }).catch(() => null); };
      setJoined(true);
      setMsg("You are in the live room. Waiting for the applicant to join from their secure link — share/invite the link from the interview page if they have not received it.");
      await poll();
      pollRef.current = window.setInterval(() => { void poll(); }, 1500);
    } catch (e: any) {
      setErr(e?.name === "NotAllowedError"
        ? "Camera/microphone permission was blocked. Allow them in your browser (lock/tune icon → Site settings → Allow), then tap Join again."
        : e.message || "Could not start camera/microphone.");
    } finally { setJoining(false); }
  }

  async function sendQuestion(q: any, idx: number) {
    setErr("");
    try {
      await signal({ action: "question", text: q.text, order: idx + 1 });
      setSentOrder(idx + 1);
      setMsg(`Question ${idx + 1} sent to the applicant's screen.`);
    } catch (e: any) { setErr(e.message); }
  }

  async function startRecording() {
    if (session && session.applicantConsent === false) {
      setErr("The applicant has not consented to recording — recording is disabled for this interview. You can still conduct it live without recording.");
      return;
    }
    const remote = remoteStreamRef.current;
    if (!remote) { setErr("No applicant video yet — start recording once they have joined."); return; }
    try {
      const tracks = [...remote.getVideoTracks(), ...remote.getAudioTracks(), ...(localStreamRef.current?.getAudioTracks() || [])];
      const combined = new MediaStream(tracks.length ? tracks : remote.getTracks());
      const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8", "video/webm", "video/mp4"].find(m => MediaRecorder.isTypeSupported(m)) || "";
      const rec = new MediaRecorder(combined, mimeType ? { mimeType } : undefined);
      recMimeRef.current = (rec.mimeType || mimeType || "video/webm").split(";")[0];
      pendingChunksRef.current = [];
      recPartRef.current = 0;
      flushChainRef.current = Promise.resolve();
      rec.ondataavailable = (e) => { if (e.data.size) pendingChunksRef.current.push(e.data); };
      rec.start(2000);
      recorderRef.current = rec;
      setRecording(true);
      setMsg("Recording started — it uploads in parts in the background and appears as one video on the interview page.");
    } catch (e: any) { setErr(`Recording could not start: ${e.message || e}`); }
  }

  async function stopRecording() {
    const rec = recorderRef.current;
    if (!rec || rec.state === "inactive") { setRecording(false); return; }
    setRecBusy(true);
    try {
      await flushChainRef.current.catch(() => null);
      await new Promise<void>((resolve) => { rec.onstop = () => resolve(); rec.stop(); });
      await flushRecording(true);
      setMsg("Recording stopped and uploaded — one video will appear under Recordings on the interview page.");
    } catch { /* upload failure is surfaced by the parts chain; keep going */ }
    finally { recorderRef.current = null; setRecording(false); setRecBusy(false); }
  }

  async function endCall() {
    if (!confirm("End the live call now? The applicant will see the interview finish. You can then complete the interview to save it as Completed.")) return;
    if (recording) await stopRecording();
    try { await signal({ action: "hangup" }); } catch { /* ignore */ }
    try { pcRef.current?.close(); } catch { /* ignore */ }
    pcRef.current = null;
    window.clearInterval(pollRef.current);
    setMsg("Call ended. Add your notes if needed, then tap Complete interview.");
  }

  async function completeInterview() {
    if (!confirm("Mark this live interview as COMPLETED with today's notes/duration?")) return;
    setErr("");
    try {
      if (recording) await stopRecording();
      await signal({ action: "complete" });
      await apiPut(`/api/interviews/${id}`, { staffRemarks: notes });
      setCompleted(true);
      setMsg("Live interview completed and saved. Returning to the interview page…");
      window.setTimeout(() => router.push(`/interviews/${id}`), 900);
    } catch (e: any) { setErr(e.message); }
  }

  async function saveNotes() {
    setErr("");
    try { await apiPut(`/api/interviews/${id}`, { staffRemarks: notes }); setMsg("Notes saved."); }
    catch (e: any) { setErr(e.message); }
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    localStreamRef.current?.getAudioTracks().forEach(t => { t.enabled = !next; });
  }
  function toggleCam() {
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach(t => { t.enabled = !next; });
  }

  useEffect(() => () => {
    window.clearInterval(pollRef.current);
    try { pcRef.current?.close(); } catch { /* ignore */ }
    localStreamRef.current?.getTracks().forEach(t => t.stop());
  }, []);

  if (!it) return <div className="p-8">{err ? <FormError msg={err} /> : <Loading label="Loading live interview…" />}</div>;

  const applicantJoined = !!session?.applicantJoinedAt;
  const live = joined && applicantJoined && session?.state === "live";
  const applicantEnded = joined && session?.state === "ended";

  return (
    <div className="mx-auto max-w-6xl">
      <Link href={`/interviews/${it.id}`} className="text-sm font-semibold text-brand-600 hover:underline">← Interview {it.reference}</Link>
      <PageHeader title={`Live interview — ${it.reference}`} subtitle={`${it.applicant?.fullName || ""} · ${it.occupationName || it.job?.title || ""} · ${prettyStatus(it.type)}`}
        actions={<><Badge value={it.status} /><ScoreBadge score={it.overallScore} /></>} />
      <FormError msg={err} />
      {msg && <Alert tone="success">{msg}</Alert>}
      {it.type !== "LIVE" && <Alert tone="warn">This interview was scheduled as “{prettyStatus(it.type)}”. You can still conduct it live from here — or re-schedule a new interview with type <strong>Live Interview</strong> for future applicants.</Alert>}
      {completed && <Alert tone="success">This live interview is marked COMPLETED{it.completedAt ? ` (${fmtDate(it.completedAt)})` : ""}. Recording (if any) is under Recordings on the interview page.</Alert>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card className="overflow-hidden p-0">
            <div className="relative bg-black">
              <video ref={remoteVideoRef} autoPlay playsInline className="aspect-video h-full w-full object-cover" />
              {!live && (
                <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-white/80">
                  {joined ? (applicantJoined ? "Connecting to the applicant…" : "Waiting for the applicant to join from their secure link…") : "Tap “Join live interview” to turn on your camera/microphone and enter the room."}
                </div>
              )}
              <div className="absolute bottom-3 right-3 aspect-video w-32 sm:w-44">
                <video ref={localVideoRef} autoPlay muted playsInline className="h-full w-full rounded-lg border-2 border-white/40 object-cover shadow-lg" />
                <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">You</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 p-4">
              {!joined ? (
                <button className={btnPrimary + " min-h-[48px] px-5"} disabled={joining} onClick={() => void joinCall()}>{joining ? "Starting camera…" : "🎥 Join live interview"}</button>
              ) : (
                <>
                  <button className={btnSecondary + " min-h-[44px]"} onClick={toggleMute}>{muted ? "🔇 Unmute" : "🎙️ Mute"}</button>
                  <button className={btnSecondary + " min-h-[44px]"} onClick={toggleCam}>{camOff ? "📷 Camera on" : "📷 Camera off"}</button>
                  {recording ? (
                    <button className={btnDanger + " min-h-[44px]"} disabled={recBusy} onClick={() => void stopRecording()}>{recBusy ? "Saving…" : "⏹ Stop recording"}</button>
                  ) : (
                    <button className={btnSecondary + " min-h-[44px]"} onClick={() => void startRecording()} disabled={!remoteStreamRef.current}>⏺ Record call</button>
                  )}
                  <span className="text-xs text-slate-500">{session?.applicantConsent === false ? "Applicant did not consent to recording." : recording ? "● Recording…" : "Recording uploads as one video."}</span>
                </>
              )}
            </div>
          </Card>

          <Card className="mt-6 p-6">
            <h3 className="mb-3 font-bold text-brand-900">Interviewer notes (saved on the interview)</h3>
            <Field label="Staff remarks"><TextArea rows={4} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Your observations, strengths/concerns, decisions…" /></Field>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={btnSecondary} onClick={() => void saveNotes()}>Save notes</button>
              {joined && !completed && session?.state !== "completed" && (
                <>
                  <button className={btnDanger} onClick={() => void endCall()}>End call</button>
                  <button className={btnPrimary} onClick={() => void completeInterview()}>✓ End &amp; complete interview</button>
                </>
              )}
              {applicantEnded && !completed && <span className="self-center text-sm font-semibold text-amber-700">Applicant left the call — tap “End &amp; complete interview” to finalise.</span>}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-6">
            <h3 className="mb-1 font-bold text-brand-900">Guide questions</h3>
            <p className="mb-3 text-xs text-slate-400">From the scheduled interview. Send one at a time — it appears on the applicant’s screen immediately.</p>
            {(it.questions || []).length === 0 ? <p className="text-sm text-slate-400">No questions were selected for this interview.</p> : (
              <ol className="space-y-2 text-sm">
                {(it.questions || []).map((q: any, idx: number) => (
                  <li key={q.id} className={`rounded-lg border p-3 ${sentOrder === idx + 1 ? "border-brand-500 bg-brand-50" : "border-slate-200"}`}>
                    <p className="font-medium text-brand-900">Q{idx + 1}. {q.text}</p>
                    <button className={btnSecondary + " mt-2 px-2.5 py-1 text-xs"} disabled={!joined} onClick={() => void sendQuestion(q, idx)}>
                      {sentOrder === idx + 1 ? "✓ Sent to applicant" : "Send to applicant →"}
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </Card>
          <Card className="p-6">
            <h3 className="mb-2 font-bold text-brand-900">How scheduling works</h3>
            <p className="text-sm leading-relaxed text-slate-600">
              Create a <strong>Live Interview</strong> like any other (Interviews → New → type <em>Live Interview</em>), invite the applicant by email/WhatsApp/SMS, then open this staff window at the scheduled time. The applicant joins from the same secure link (passport verification + camera/mic consent first), so no extra app or meeting link is needed.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
