"use client";
import { useCallback, useEffect, useMemo, useRef, useState, Suspense} from "react";
import { useParams, useSearchParams } from "next/navigation";
import BrandLogo from "@/components/BrandLogo";
import SarahAvatar from "@/components/SarahAvatar";

/*
 * FCAI Applicant Interview Portal
 * - Browser-native TTS (Sarah speaks) + STT (applicant speaks) via Web Speech API (Chrome/Edge best).
 * - Camera/mic via getUserMedia; recording via MediaRecorder, uploaded to private staff-only storage.
 * - Text answering is always available as an accessible fallback.
 * - Sarah is clearly labelled as an AI (virtual) interviewer, never presented as a real human.
 */

type Phase = "verify" | "prepare" | "interview" | "live" | "done" | "error";

const LANG_CODES: Record<string, string> = { English: "en-US", Sinhala: "si-LK", Tamil: "ta-IN", Greek: "el-GR", German: "de-DE", French: "fr-FR" };

function ApplicantInterviewPage() {
  const params = useParams() as { ref: string };
  const search = useSearchParams();
  const ref = params.ref;

  const [phase, setPhase] = useState<Phase>("verify");
  const [token, setToken] = useState<string>("");
  const [passport, setPassport] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<any>(null);

  // device test
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camOn, setCamOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [consent, setConsent] = useState(false);
  // Self-view picture-in-picture: draggable anywhere on screen + optional fullscreen
  const pipRef = useRef<HTMLDivElement>(null);
  const [pipPos, setPipPos] = useState<{ x: number; y: number } | null>(null);
  const [pipFs, setPipFs] = useState(false);
  const pipDragRef = useRef<{ dx: number; dy: number } | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | undefined>(undefined);

  // interview
  const [sarahText, setSarahText] = useState("");
  const [currentQ, setCurrentQ] = useState<{ order: number; text: string } | null>(null);
  const [total, setTotal] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [transcript, setTranscript] = useState<{ q: string; a: string }[]>([]);
  const [draft, setDraft] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [practiceFeedback, setPracticeFeedback] = useState<any>(null);
  const [closing, setClosing] = useState("");
  const [mode, setMode] = useState("ASSESSMENT");
  const recognitionRef = useRef<any>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  // ONE continuous recording for the whole interview: dataavailable slices queue
  // here and are uploaded per-answer as parts; the server appends them in order
  // into a single video file (byte-identical to recording the whole interview at once).
  const pendingRef = useRef<Blob[]>([]);
  const recordMimeRef = useRef("video/webm");
  const partIndexRef = useRef(0);
  const flushChainRef = useRef<Promise<void>>(Promise.resolve());
  const [recording, setRecording] = useState(false);
  const [overall, setOverall] = useState<number | null>(null);
  // Interview behaviour prefs (server dashboard defaults + this-device overrides):
  // auto-submit voice answers when speech pauses, Sarah TTS on/off, show/hide TTS controls.
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [voiceOnly, setVoiceOnly] = useState(true);
  const voiceOnlyRef = useRef(true);
  const [sttFailed, setSttFailed] = useState(false);
  // Live (staff-conducted) interview room state
  const [liveStaffName, setLiveStaffName] = useState("");
  const [liveQuestion, setLiveQuestion] = useState<{ text: string; order?: number; at: string } | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveMuted, setLiveMuted] = useState(false);
  const [liveCamOff, setLiveCamOff] = useState(false);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const liveSelfRef = useRef<HTMLVideoElement>(null);
  const livePollRef = useRef<number | undefined>(undefined);
  const liveEnteredRef = useRef(false);
  const liveQAtRef = useRef("");
  const liveCandProcessedRef = useRef(0);
  const liveBusyRef = useRef(false);
  const sttFailedRef = useRef(false);
  const [deviceIssue, setDeviceIssue] = useState("");
  const phaseRef = useRef<Phase>("verify");
  const startListeningRef = useRef<(() => void) | null>(null);
  const [autoPauseSec, setAutoPauseSec] = useState(10);
  const [autoWaitSec, setAutoWaitSec] = useState<number | null>(null);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [showTtsControls, setShowTtsControls] = useState(true);
  const autoRef = useRef(true);
  const ttsRef = useRef(true);
  const busyRef = useRef(false);
  const draftRef = useRef("");
  const currentQRef = useRef<{ order: number; text: string } | null>(null);
  const autoTimerRef = useRef<number | undefined>(undefined);
  const autoTickRef = useRef<number | undefined>(undefined);
  const autoPauseMsRef = useRef(10000);
  const lastSpeechAtRef = useRef(0);
  const autoDeadlineRef = useRef(0);
  const submitAnswerRef = useRef<(textOverride?: string) => Promise<void>>(async () => undefined);
  const recordingWantedRef = useRef(false);
  useEffect(() => { autoRef.current = autoSubmit; }, [autoSubmit]);
  useEffect(() => { voiceOnlyRef.current = voiceOnly; }, [voiceOnly]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { ttsRef.current = ttsEnabled; }, [ttsEnabled]);
  useEffect(() => { busyRef.current = busy; }, [busy]);
  useEffect(() => { draftRef.current = draft; }, [draft]);
  useEffect(() => { currentQRef.current = currentQ; }, [currentQ]);
  function savePrefs(partial: Record<string, boolean | number>) {
    try {
      const cur = JSON.parse(localStorage.getItem("fcaiInterviewPrefs") || "{}");
      localStorage.setItem("fcaiInterviewPrefs", JSON.stringify({ ...cur, ...partial }));
    } catch { /* storage unavailable */ }
  }
  function clearAutoWait() {
    window.clearTimeout(autoTimerRef.current);
    window.clearInterval(autoTickRef.current);
    autoDeadlineRef.current = 0;
    setAutoWaitSec(null);
  }
  /**
   * Auto-send ONLY after a long, uninterrupted silence gap (default 10 seconds —
   * configurable in Settings, clamped 3–30s). Every recognised word/sound resets
   * the gap, so Sarah never jumps in mid-answer: applicants can pause 8–10 seconds
   * between words while thinking. The check re-verifies elapsed silence before sending.
   */
  function scheduleAutoSubmit() {
    if (!autoRef.current || busyRef.current) return;
    if (!lastSpeechAtRef.current) lastSpeechAtRef.current = Date.now();
    window.clearTimeout(autoTimerRef.current);
    window.clearInterval(autoTickRef.current);
    const pauseMs = autoPauseMsRef.current;
    autoDeadlineRef.current = lastSpeechAtRef.current + pauseMs;
    const tick = () => setAutoWaitSec(Math.max(0, Math.ceil((autoDeadlineRef.current - Date.now()) / 1000)));
    tick();
    autoTickRef.current = window.setInterval(tick, 250);
    const remaining = Math.max(0, autoDeadlineRef.current - Date.now());
    autoTimerRef.current = window.setTimeout(() => {
      // Re-verify: new words may have arrived (timer reset normally handles this, double-check anyway)
      if (Date.now() - lastSpeechAtRef.current < autoPauseMsRef.current) { scheduleAutoSubmit(); return; }
      clearAutoWait();
      const text = draftRef.current.trim();
      if (text && !busyRef.current && currentQRef.current) void submitAnswerRef.current(text);
    }, remaining);
  }

  /**
   * Voice-only mode: after Sarah finishes speaking, open the microphone
   * automatically so the applicant just answers by voice (no button tap).
   * Called from Sarah's utterance end/error and when her voice is disabled.
   */
  function maybeAutoListen() {
    if (!voiceOnlyRef.current || !autoRef.current || sttFailedRef.current || busyRef.current || phaseRef.current !== "interview" || !currentQRef.current) return;
    const cb = startListeningRef.current;
    if (!cb) return;
    window.setTimeout(() => {
      if (!voiceOnlyRef.current || !autoRef.current || sttFailedRef.current || busyRef.current || phaseRef.current !== "interview") return;
      if (recognitionRef.current) return; // already listening
      cb();
    }, 350);
  }

  useEffect(() => {
    const t = search.get("token") || (typeof window !== "undefined" ? sessionStorage.getItem(`fcai-token-${ref}`) || "" : "");
    if (t) { setToken(t); sessionStorage.setItem(`fcai-token-${ref}`, t); }
  }, [search, ref]);

  const api = useCallback(async (path: string, body?: any, isForm = false) => {
    const res = await fetch(path, {
      method: "POST",
      headers: isForm ? { "X-Interview-Token": token } : { "Content-Type": "application/json", "X-Interview-Token": token },
      body: isForm ? body : JSON.stringify({ ...(body || {}), token }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false) throw new Error(j.error || `Request failed (${res.status})`);
    return j.data;
  }, [token]);

  const pendingSpeakRef = useRef("");
  const speakGenRef = useRef(0);
  const speakResumeTimerRef = useRef<number | undefined>(undefined);
  const [voiceBlocked, setVoiceBlocked] = useState(false);

  /**
   * Sarah's voice — built for flaky mobile/desktop speechSynthesis:
   * - Chrome silently DROPS an utterance spoken in the same tick as cancel():
   *   we cancel, then speak after a short delay.
   * - Long single utterances get dropped/paused on Chrome Android: text is
   *   split into sentence segments queued back-to-back, with a periodic
   *   resume() watchdog while speaking.
   * - Voices load async on phones: if none yet, speak now with the default
   *   voice and re-pick once `voiceschanged` fires — but never restart a
   *   segment that already started (generation guard).
   * - Prefer LOCAL voices (remote Google voices fail silently offline).
   * - iOS Safari needs a tap gesture: beginInterview() unlocks via
   *   unlockSpeech() synchronously in the tap; Hear/Repeat buttons are taps too.
   * - On a real synthesis error we retry once with the default voice, then
   *   surface a hint (voiceBlocked) instead of failing silently.
   */
  const speak = useCallback((text: string, opts?: { force?: boolean }) => {
    // Auto-speech respects the voice setting; an explicit tap on a "Hear
    // Sarah" button always speaks (the applicant asked to hear it, inside a
    // user gesture — which mobile browsers also require for TTS).
    const canSpeak = !!opts?.force || ttsRef.current;
    if (!canSpeak) { pendingSpeakRef.current = ""; maybeAutoListen(); return; }
    if (!("speechSynthesis" in window) || !text) return;
    const gen = ++speakGenRef.current;
    pendingSpeakRef.current = text;
    const ss = window.speechSynthesis;
    const lang = LANG_CODES[info?.language] || "en-US";
    const langPrefix = lang.split("-")[0].toLowerCase();
    const pickVoice = (useVoice: boolean) => {
      if (!useVoice) return undefined;
      const vs = ss.getVoices();
      return vs.find(v => v.localService && v.lang?.toLowerCase().startsWith(langPrefix) && /female|zira|samantha|karen|aria/i.test(v.name))
        || vs.find(v => v.localService && v.lang?.toLowerCase().startsWith(langPrefix))
        || vs.find(v => v.lang?.toLowerCase().startsWith(langPrefix) && /female|zira|samantha|karen|aria/i.test(v.name))
        || vs.find(v => v.lang?.toLowerCase().startsWith(langPrefix))
        || vs.find(v => v.localService && v.lang?.toLowerCase().startsWith("en"));
    };
    const segments = (text.match(/[^.!?]+[.!?]+["”)]?\s*|[^.!?]+$/g) || [text]).map(s => s.trim()).filter(Boolean);
    let retried = false;
    const queueSpeak = (useVoice: boolean) => {
      if (speakGenRef.current !== gen || !canSpeak) return;
      stopListening(); // never let the mic hear Sarah's own voice
      try { ss.resume(); } catch { /* ignore */ }
      ss.cancel();
      window.setTimeout(() => {
        if (speakGenRef.current !== gen || !canSpeak) return;
        const voice = pickVoice(useVoice);
        // CHAINED playback (one segment at a time, next starts on end): Chrome
        // Android drops/pauses utterances queued en masse, chaining is reliable.
        const playFrom = (idx: number) => {
          if (speakGenRef.current !== gen || !canSpeak) return;
          if (idx >= segments.length) {
            setSpeaking(false);
            window.clearInterval(speakResumeTimerRef.current);
            maybeAutoListen();
            return;
          }
          const u = new SpeechSynthesisUtterance(segments[idx]);
          u.lang = lang; u.rate = 0.96; u.pitch = 1.05; u.volume = 1;
          if (voice) u.voice = voice;
          u.onstart = () => {
            if (speakGenRef.current !== gen) return;
            setSpeaking(true); setVoiceBlocked(false);
            if (pendingSpeakRef.current === text) pendingSpeakRef.current = "";
          };
          u.onend = () => { if (speakGenRef.current === gen) playFrom(idx + 1); };
          u.onerror = (e: any) => {
            if (speakGenRef.current !== gen) return;
            const errName = e?.error || "";
            if (errName === "canceled" || errName === "interrupted") return;
            if (!retried && useVoice) { retried = true; window.setTimeout(() => queueSpeak(false), 200); return; }
            // Voice is blocked on this device/browser: stop the chain and do NOT
            // auto-open the mic (the applicant heard nothing). The manual mic
            // button returns (voiceBlocked) so a tap can retry voice/mic together.
            setSpeaking(false); window.clearInterval(speakResumeTimerRef.current); setVoiceBlocked(true);
          };
          ss.speak(u);
          try { ss.resume(); } catch { /* ignore — resume AFTER speak un-sticks Chrome's paused state */ }
        };
        playFrom(0);
        // No optimistic "speaking" UI: if no segment has STARTED within 2.5s the
        // browser is blocking speech (mobile policy) — surface the hint instead.
        window.setTimeout(() => {
          if (speakGenRef.current === gen && pendingSpeakRef.current === text) setVoiceBlocked(true);
        }, 2500);
        window.clearInterval(speakResumeTimerRef.current);
        speakResumeTimerRef.current = window.setInterval(() => {
          if (speakGenRef.current === gen) { try { ss.resume(); } catch { /* ignore */ } }
        }, 4000);
      }, 80);
    };
    if (!ss.getVoices().length) {
      const onVoices = () => { ss.removeEventListener("voiceschanged", onVoices); if (speakGenRef.current === gen && pendingSpeakRef.current === text) queueSpeak(true); };
      ss.addEventListener("voiceschanged", onVoices);
      window.setTimeout(() => ss.removeEventListener("voiceschanged", onVoices), 3000);
    }
    queueSpeak(true);
  }, [info?.language]);

  /** Unlock mobile speech synthesis synchronously inside a tap/click gesture (call BEFORE any await). */
  function unlockSpeech() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.resume();
      const u = new SpeechSynthesisUtterance("Welcome.");
      u.volume = 0.01; u.lang = "en-US";
      window.speechSynthesis.speak(u);
    } catch { /* unsupported — text still shown */ }
  }

  const stopSpeaking = () => {
    speakGenRef.current++; // invalidate any queued segments/timeouts from the current utterance
    pendingSpeakRef.current = "";
    window.clearInterval(speakResumeTimerRef.current);
    if ("speechSynthesis" in window) { try { window.speechSynthesis.cancel(); } catch { /* ignore */ } }
    setSpeaking(false);
  };

  const startListening = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { setErr("Voice recognition is not supported in this browser. Please type your answer below (Chrome/Edge supports voice)."); return; }
    stopSpeaking();
    try {
      const rec = new SR();
      rec.lang = LANG_CODES[info?.language] || "en-US";
      // Continuous listening: recognition must NOT end on a short mid-answer pause.
      // Auto-send is governed solely by the long silence gap in scheduleAutoSubmit().
      rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
      rec.onresult = (e: any) => {
        let final = "", interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          if (e.results[i].isFinal) final += e.results[i][0].transcript;
          else interim += e.results[i][0].transcript;
        }
        setDraft(prev => (final ? (prev ? prev.replace(/\s*$/, " ") : "") + final : interim || prev));
        lastSpeechAtRef.current = Date.now(); // every word resets the silence gap
        scheduleAutoSubmit();
      };
      rec.onend = () => {
        setListening(false);
        // Ignore ends caused by OUR stopListening()/submit (recognitionRef already detached there)
        if (recognitionRef.current === rec) scheduleAutoSubmit();
      };
      rec.onerror = (e: any) => {
        setListening(false);
        const errName = e?.error || "";
        // If speech recognition itself is unavailable/blocked on this device/network,
        // fall back to the typed answer box automatically (never strand the applicant).
        if (["network", "service-not-allowed", "not-allowed", "audio-capture", "language-not-supported"].includes(errName)) {
          sttFailedRef.current = true;
          setSttFailed(true);
        }
      };
      recognitionRef.current = rec;
      rec.start(); setListening(true);
    } catch { setErr("Could not start the microphone listener. Please type your answer."); }
  }, [info?.language]);
  useEffect(() => { startListeningRef.current = startListening; }, [startListening]);

  const stopListening = () => {
    const rec = recognitionRef.current;
    recognitionRef.current = null; // detach first so its onend cannot re-arm auto-send
    try { rec?.stop(); } catch {}
    setListening(false);
  };

  async function verify(ev: React.FormEvent) {
    ev.preventDefault(); unlockSpeech(); setErr(""); setBusy(true);
    try {
      const d = await api(`/api/applicant/${ref}/verify`, { passportNumber: passport });
      setInfo(d); setMode(d.mode || "ASSESSMENT"); setTotal(d.questionCount || 0);
      setPhase("prepare");
    } catch (e: any) { setErr(e.message); setPhase("error"); }
    setBusy(false);
  }

  const checkDevices = useCallback(async () => {
    setErr(""); setDeviceIssue("");
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setDeviceIssue("unsupported");
        setErr("Camera/microphone is not available in this browser or page. Open the interview link in Chrome (Android) or Safari (iPhone) over https — inside WhatsApp/Facebook in-app browsers camera and microphone are blocked.");
        setCamOn(false); setMicOn(false);
        return;
      }
      // Front (selfie) camera first on phones; fall back to any camera.
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: true });
      } catch (e1: any) {
        if (e1?.name === "NotAllowedError" || e1?.name === "SecurityError") throw e1;
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      }
      streamRef.current = stream;
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => null); }
      setCamOn(true); setMicOn(true);
      // mic level meter
      try {
        const ctx = new AudioContext(); audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser(); analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((s, v) => s + v, 0) / Math.max(1, data.length);
          setMicLevel(Math.min(100, Math.round(avg * 1.4)));
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {}
    } catch (e: any) {
      const name = e?.name || "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        setDeviceIssue("blocked");
        setErr(/Android/i.test(navigator.userAgent || "")
          ? "Camera/microphone permission was blocked. To allow it (Android): tap ⋮ (three dots) in your browser → Site settings → Camera and Microphone → Allow — then tap the retry button below. You can also continue and type answers."
          : "Camera/microphone permission was blocked. To allow it: tap the lock/tune icon in your browser address bar → Site settings → set Camera and Microphone to Allow — then tap Retry/on the button below. You can also continue and type answers.");
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        setDeviceIssue("notfound");
        setErr("No camera or microphone was found on this device. You can continue with typed answers.");
      } else if (name === "NotReadableError") {
        setDeviceIssue("busy");
        setErr("Your camera/microphone is busy in another app or call. Close it, then tap Retry.");
      } else {
        setDeviceIssue("other");
        setErr("Camera/microphone access was blocked. You can still continue with typed answers — allow permissions in your browser for the full experience.");
      }
      setCamOn(false); setMicOn(false);
    }
  }, []);

  useEffect(() => {
    if (phase === "prepare") checkDevices();
    return () => { /* cleanup on unmount handled below */ };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase === "prepare"]);

  // The interview screen mounts a NEW <video> element (self-view PiP) — the camera
  // stream was attached to the prepare-screen element, so without this the PiP
  // stays blank/"vanished". Re-attach the existing stream, or re-request devices.
  useEffect(() => {
    if (phase !== "interview") return;
    if (streamRef.current) {
      if (videoRef.current && videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
        videoRef.current.play().catch(() => null);
      }
    } else {
      void checkDevices();
    }
  }, [phase, checkDevices]);

  // Self-view PiP: initial position (bottom-right, above the sticky action bar),
  // keep it on-screen on resize, and track native fullscreen enter/exit.
  useEffect(() => {
    if (phase !== "interview" || pipPos || pipFs) return;
    const el = pipRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPipPos({
      x: Math.max(8, window.innerWidth - r.width - 12),
      y: Math.max(8, window.innerHeight - r.height - 96),
    });
  }, [phase, pipPos, pipFs]);

  useEffect(() => {
    const onResize = () => {
      setPipPos(prev => {
        if (!prev) return prev;
        const w = pipRef.current?.offsetWidth || 112;
        const h = pipRef.current?.offsetHeight || 63;
        return { x: Math.min(Math.max(4, prev.x), Math.max(4, window.innerWidth - w - 4)), y: Math.min(Math.max(4, prev.y), Math.max(4, window.innerHeight - h - 4)) };
      });
    };
    const onFsChange = () => { if (!document.fullscreenElement) setPipFs(false); };
    window.addEventListener("resize", onResize);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => { window.removeEventListener("resize", onResize); document.removeEventListener("fullscreenchange", onFsChange); };
  }, []);

  async function togglePipFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => null);
        setPipFs(false);
      } else if (pipRef.current?.requestFullscreen) {
        await pipRef.current.requestFullscreen().catch(() => setPipFs(true)); // fallback below if rejected
        setPipFs(true);
      } else {
        setPipFs(true); // e.g. iPhone Safari: pseudo-fullscreen (fixed inset-0)
      }
    } catch { setPipFs(true); }
  }
  function exitPipFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => null);
    setPipFs(false);
  }

  useEffect(() => () => {
    stopSpeaking(); stopListening();
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach(t => t.stop());
    audioCtxRef.current?.close().catch(() => null);
  }, []);

  function startRecordingIfConsented() {
    if (!consent || !streamRef.current) return;
    try {
      pendingRef.current = [];
      partIndexRef.current = 0;
      flushChainRef.current = Promise.resolve();
      // iPhone Safari only records MP4 — fall back through supported types instead of failing.
      const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8", "video/webm", "video/mp4"].find(m => MediaRecorder.isTypeSupported(m)) || "";
      const rec = new MediaRecorder(streamRef.current, mimeType ? { mimeType } : undefined);
      recordMimeRef.current = (rec.mimeType || mimeType || "video/webm").split(";")[0];
      rec.ondataavailable = e => { if (e.data.size) pendingRef.current.push(e.data); };
      recordingWantedRef.current = true;
      rec.start(2000); recorderRef.current = rec; setRecording(true);
    } catch { recordingWantedRef.current = false; setRecording(false); }
  }

  async function beginInterview() {
    unlockSpeech(); // synchronous in the tap gesture — this is what allows Sarah's voice on mobile browsers
    setBusy(true); setErr("");
    // Request camera/mic INSIDE this tap if it hasn't been granted yet — mobile
    // browsers suppress permission prompts that fire without a gesture.
    // Hard 5s cap: an ignored permission prompt must never hang "Starting…"
    // (the underlying request still completes in the background if granted later).
    if (!streamRef.current) {
      try {
        await Promise.race([
          checkDevices(),
          new Promise<void>((res) => window.setTimeout(res, 5000)),
        ]);
      } catch { /* guidance banner is set by checkDevices */ }
    }
    try {
      const d = await Promise.race([
        api(`/api/applicant/${ref}/start`),
        new Promise<never>((_, rej) => window.setTimeout(() => rej(new Error("Starting took too long — check your connection and tap begin again.")), 15000)),
      ]);
      // Behaviour prefs: dashboard defaults from server, overridden by this device's saved choices.
      {
        let prefs: any = { autoSubmitVoice: true, autoSubmitPauseSec: 10, voiceOnly: true, ttsEnabled: true, showTtsControls: true, ...(d.interviewSettings || {}) };
        // This device's saved choices apply — EXCEPT the voice on/off choice
        // when staff have hidden the voice controls: then the server setting
        // wins, so a stale "voice off" saved on this device can never mute
        // Sarah forever with no way for the applicant to turn her back on.
        const serverTtsOn = prefs.ttsEnabled !== false;
        const serverShowControls = prefs.showTtsControls !== false;
        try { const raw = localStorage.getItem("fcaiInterviewPrefs"); if (raw) prefs = { ...prefs, ...JSON.parse(raw) }; } catch { /* defaults */ }
        prefs.showTtsControls = serverShowControls;
        if (!serverShowControls) prefs.ttsEnabled = serverTtsOn;
        setAutoSubmit(prefs.autoSubmitVoice !== false); autoRef.current = prefs.autoSubmitVoice !== false;
        const vo = prefs.voiceOnly !== false; setVoiceOnly(vo); voiceOnlyRef.current = vo;
        const pauseSec = Math.min(30, Math.max(3, Number(prefs.autoSubmitPauseSec) || 10));
        setAutoPauseSec(pauseSec); autoPauseMsRef.current = pauseSec * 1000;
        setTtsEnabled(prefs.ttsEnabled !== false); ttsRef.current = prefs.ttsEnabled !== false;
        setShowTtsControls(prefs.showTtsControls !== false);
      }
      setInfo((prev: any) => ({ ...prev, ...d }));
      setMode(d.mode || mode);
      setTotal(d.totalQuestions || total);
      setAnswered(d.alreadyAnswered || 0);
      setCurrentQ(d.currentQuestion);
      if (d.type === "LIVE") {
        // Staff-conducted live interview: enter the live room (no Sarah speech/recording here —
        // the staff window records the call; joining happens in the phase effect).
        setPhase("live");
        setBusy(false); busyRef.current = false;
        return;
      }
      const opening = `${d.greeting} ${d.introduction}`;
      setSarahText(d.currentQuestion ? `${d.greeting} ${d.currentQuestion.text}` : d.greeting);
      setPhase("interview");
      startRecordingIfConsented();
      // Speak immediately (no timer): the closer speech starts to the tap, the
      // more reliably mobile browsers allow it.
      speak(d.currentQuestion ? `${d.greeting} ${d.introduction} ${d.currentQuestion.text}` : opening);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  }

  async function uploadPendingParts(final: boolean): Promise<void> {
    const parts = pendingRef.current.splice(0, pendingRef.current.length);
    if (!parts.length) return;
    const blob = new Blob(parts, { type: recordMimeRef.current || "video/webm" });
    if (!blob.size) return;
    const fd = new FormData();
    fd.append("file", blob, recordMimeRef.current.includes("mp4") ? "interview-part.mp4" : "interview-part.webm");
    fd.append("type", "VIDEO"); fd.append("consent", String(consent));
    fd.append("partIndex", String(partIndexRef.current));
    if (final) fd.append("final", "true");
    try {
      await api(`/api/applicant/${ref}/recording`, fd, true);
      partIndexRef.current++;
    } catch (e) {
      pendingRef.current.unshift(...parts); // keep the parts for the next flush/final upload
      throw e;
    }
  }

  /** Upload the slices recorded since the last answer — recorder keeps running (one continuous video). Serialised so parts always arrive in order. */
  function flushRecordingChunk(): Promise<void> {
    const run = async (): Promise<void> => { await uploadPendingParts(false).catch(() => null); };
    flushChainRef.current = flushChainRef.current.then(run, run);
    return flushChainRef.current;
  }

  async function submitAnswer(textOverride?: string) {
    const answer = (textOverride ?? draftRef.current).trim();
    const q = currentQRef.current || currentQ;
    if (!answer || !q) return;
    clearAutoWait();
    stopListening(); stopSpeaking();
    setBusy(true); busyRef.current = true; setErr(""); setPracticeFeedback(null);
    void flushRecordingChunk(); // upload this answer's recording in parallel — never blocks the conversation/confirmation
    try {
      const d = await api(`/api/applicant/${ref}/answer`, { answer });
      setTranscript(t => [...t, { q: q.text, a: answer }]);
      setDraft(""); draftRef.current = "";
      setAnswered(a => a + 1);
      if (d.done) {
        setClosing(d.closing || "");
        setSarahText(d.closing || "Thank you.");
        // INSTANT CONFIRMATION: show the finish screen immediately; recording upload + summary complete in the background.
        setPhase("done"); setBusy(false); busyRef.current = false;
        speak(d.closing || "Thank you for participating in this interview. Your responses have been recorded for evaluation. We appreciate your time. Have a nice day.");
        void finishInterviewBackground();
        return;
      }
      if (d.practiceFeedback) setPracticeFeedback(d.practiceFeedback);
      setCurrentQ(d.currentQuestion);
      setSarahText(d.sarahText || d.currentQuestion?.text || "");
      speak(d.sarahText || d.currentQuestion?.text || "");
    } catch (e: any) { setErr(e.message); }
    setBusy(false); busyRef.current = false;
  }
  useEffect(() => { submitAnswerRef.current = submitAnswer; });

  async function repeatQuestion() {
    setErr("");
    // Speak the already-on-screen question IMMEDIATELY (still inside the tap gesture,
    // so mobile browsers allow it), then refresh from the server and speak that too.
    const local = sarahText || currentQ?.text || "";
    if (local) speak(local, { force: true });
    try {
      const d = await api(`/api/applicant/${ref}/repeat`);
      setSarahText(d.text);
      speak(d.text, { force: true });
    } catch (e: any) { if (!local) setErr(e.message); }
  }

  async function uploadRecording(): Promise<void> {
    recordingWantedRef.current = false;
    try {
      await flushChainRef.current.catch(() => null); // earlier parts first, in order
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        await new Promise<void>(resolve => { recorderRef.current!.onstop = () => resolve(); recorderRef.current!.stop(); });
      }
      await uploadPendingParts(true).catch(() => null); // final slices -> completes the single video file
    } catch { /* recording upload failure must not lose the interview */ }
    setRecording(false);
  }

  async function finishInterviewBackground() {
    recordingWantedRef.current = false;
    try {
      await uploadRecording();
      const d = await api(`/api/applicant/${ref}/complete`);
      setOverall(d.overallScore ?? null);
      if (d.closing) setClosing(d.closing);
    } catch { /* confirmation already shown; completion is retried server-side from saved responses if needed */ }
    streamRef.current?.getTracks().forEach(t => t.stop());
  }

  async function finishInterview() {
    // Show confirmation immediately; upload + completion finish in the background.
    setPhase("done"); setBusy(false); busyRef.current = false;
    speak("Thank you for participating in this interview. Your responses have been recorded for evaluation. We appreciate your time. Have a nice day.");
    void finishInterviewBackground();
  }

  async function endNow() {
    if (!confirm("End the interview now? Your answers so far will be submitted for evaluation.")) return;
    clearAutoWait();
    stopListening(); stopSpeaking();
    await finishInterview();
  }

  // ---------- Live (staff-conducted) interview room ----------
  function assignLiveSelf() {
    if (liveSelfRef.current && streamRef.current && liveSelfRef.current.srcObject !== streamRef.current) {
      liveSelfRef.current.srcObject = streamRef.current;
      liveSelfRef.current.play().catch(() => null);
    }
  }
  function cleanupLivePc() {
    window.clearInterval(livePollRef.current);
    try { pcRef.current?.close(); } catch { /* ignore */ }
    pcRef.current = null;
    liveEnteredRef.current = false;
  }
  async function answerLiveOffer(offer: any) {
    if (!streamRef.current) { try { await checkDevices(); } catch { /* continue receive-only */ } }
    const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    pcRef.current = pc;
    if (streamRef.current) streamRef.current.getTracks().forEach(t => pc.addTrack(t, streamRef.current!));
    pc.ontrack = (e) => { if (remoteVideoRef.current && e.streams[0]) remoteVideoRef.current.srcObject = e.streams[0]; };
    pc.onicecandidate = (e) => { if (e.candidate) void api(`/api/interviews/${ref}/live`, { action: "signal", role: "applicant", kind: "candidate", candidate: e.candidate }).catch(() => null); };
    await pc.setRemoteDescription(offer);
    const ans = await pc.createAnswer();
    await pc.setLocalDescription(ans);
    await api(`/api/interviews/${ref}/live`, { action: "signal", role: "applicant", kind: "answer", description: pc.localDescription });
    assignLiveSelf();
  }
  async function pollLive() {
    if (liveBusyRef.current || !ref) return;
    liveBusyRef.current = true;
    try {
      const s = await api(`/api/interviews/${ref}/live`, { action: "state", role: "applicant" });
      if (s.staffName) setLiveStaffName(s.staffName);
      if (s.currentQuestion?.text && s.currentQuestion.at !== liveQAtRef.current) {
        liveQAtRef.current = s.currentQuestion.at;
        setLiveQuestion(s.currentQuestion);
      }
      if (s.state === "ended" || s.state === "completed") {
        cleanupLivePc();
        setClosing("Thank you for attending your live interview with First Class Employment. Our team will review it and contact you about the next step.");
        setPhase("done");
        return;
      }
      if (s.offer && !pcRef.current) await answerLiveOffer(s.offer);
      if (pcRef.current && Array.isArray(s.candidatesStaff)) {
        while (liveCandProcessedRef.current < s.candidatesStaff.length) {
          const cand = s.candidatesStaff[liveCandProcessedRef.current++];
          try { await pcRef.current.addIceCandidate(cand); } catch { /* candidate may arrive before remote set */ }
        }
      }
      setLiveConnected(!!(s.offer && s.answer));
    } catch { /* polling is best-effort; next tick retries */ } finally { liveBusyRef.current = false; }
  }
  useEffect(() => {
    if (phase !== "live" || liveEnteredRef.current || !ref) return;
    liveEnteredRef.current = true;
    (async () => {
      try {
        if (!streamRef.current) await checkDevices().catch(() => null);
        assignLiveSelf();
        await api(`/api/interviews/${ref}/live`, { action: "join", role: "applicant", consent });
        assignLiveSelf();
        await pollLive();
        livePollRef.current = window.setInterval(() => { void pollLive(); }, 1500);
      } catch (e: any) { setErr(e.message || "Could not join the live interview. Please retry or contact First Class Employment."); }
    })();
    return () => { window.clearInterval(livePollRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, ref]);
  async function hangupLive() {
    try { await api(`/api/interviews/${ref}/live`, { action: "hangup", role: "applicant" }); } catch { /* still leave cleanly */ }
    cleanupLivePc();
    setClosing("Thank you for attending your live interview with First Class Employment. Our team will review it and contact you about the next step.");
    setPhase("done");
  }
  function toggleLiveMute() {
    const next = !liveMuted;
    setLiveMuted(next);
    streamRef.current?.getAudioTracks().forEach(t => { t.enabled = !next; });
  }
  function toggleLiveCam() {
    const next = !liveCamOff;
    setLiveCamOff(next);
    streamRef.current?.getVideoTracks().forEach(t => { t.enabled = !next; });
  }

  const progressPct = total ? Math.round(((answered) / total) * 100) : 0;
  const sttSupported = useMemo(() => typeof window !== "undefined" && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition), []);
  const isAndroid = useMemo(() => typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent || ""), []);
  const isIOS = useMemo(() => typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent || ""), []);
  const inAppBrowser = useMemo(() => {
    if (typeof navigator === "undefined") return false;
    const ua = navigator.userAgent || "";
    // In-app browsers / WebViews that block camera, mic or Sarah's voice:
    // Facebook, Instagram, WhatsApp, X/Twitter, LINE, WeChat, DuckDuckGo, UC,
    // and generic Android WebViews ("; wv)").
    return /FBAN|FBAV|Instagram|Twitter|Line\/|WhatsApp|MicroMessenger|DuckDuckGo|UCBrowser|; wv\)|WebView/i.test(ua)
      || (/iPhone|iPad|iPod/i.test(ua) && !/Safari\//i.test(ua));
  }, []);
  // Typing is ALWAYS available alongside voice: applicants may speak, type, or
  // mix both on any device/browser (voice recognition can be unavailable,
  // noisy, or simply not preferred). Voice-only mode still auto-opens the mic
  // after Sarah speaks, but it no longer hides the typed answer box.
  const sttUsable = sttSupported && !sttFailed;
  const showTextBox = true;

  return (
    <main className="min-h-[100dvh] bg-gradient-to-b from-brand-900 via-brand-800 to-slate-900 px-3 py-4 sm:px-4 sm:py-6">
      <div className="mx-auto w-full max-w-3xl">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-2 text-white sm:mb-5">
          <div className="flex min-w-0 items-center gap-3">
            <BrandLogo size={44} />
            <div className="min-w-0">
              <p className="font-bold leading-tight">FCAI – First Class AI</p>
              <p className="text-xs text-brand-100/80">First Class Employment (Private) Limited · Sri Lanka</p>
            </div>
          </div>
          <span className="shrink-0 whitespace-nowrap rounded-full bg-white/10 px-3 py-1 font-mono text-[11px] sm:text-xs">{ref}</span>
        </header>

        {inAppBrowser && (phase === "verify" || phase === "prepare") && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <strong>Please open this link in your phone browser.</strong> You opened it inside another app (e.g. WhatsApp/Facebook), which blocks the camera, microphone and Sarah’s voice. Tap the ⋮ menu → <strong>Open in Chrome</strong> (Android) — or copy the link and open it in <strong>Safari</strong> (iPhone) — then allow camera &amp; microphone when asked.
            {isAndroid && (
              <span className="mt-2 block">
                <a href={`intent://${typeof location !== "undefined" ? location.host : ""}${typeof location !== "undefined" ? location.pathname : ""}${typeof location !== "undefined" ? location.search : ""}#Intent;scheme=https;package=com.android.chrome;action=android.intent.action.VIEW;end`} className="inline-flex min-h-[44px] items-center rounded-lg bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-500">
                  Open in Chrome
                </a>
              </span>
            )}
            {isIOS && (
              <span className="mt-2 block space-y-1">
                <a href={`x-safari-https://${typeof location !== "undefined" ? location.host : ""}${typeof location !== "undefined" ? location.pathname : ""}${typeof location !== "undefined" ? location.search : ""}`} className="inline-flex min-h-[44px] items-center rounded-lg bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-500">
                  Open in Safari
                </a>
                <span className="block text-xs">If the button doesn’t switch browser, tap the Safari (compass) icon in this WhatsApp browser — or copy this link and paste it into Safari.</span>
              </span>
            )}
          </div>
        )}

        {err && phase !== "error" && <div className="mb-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">{err}</div>}

        {(phase === "verify" || phase === "error") && (
          <section className="rounded-2xl bg-white p-5 shadow-2xl sm:p-8">
            <h1 className="text-xl font-bold text-brand-900">Verify your identity</h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Welcome. You are about to attend a mock interview with <strong>Sarah, our AI interviewer</strong> (a virtual assistant — not a real person),
              prepared by First Class Employment. Please enter the passport number from your application to continue.
            </p>
            {phase === "error" && err && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}
            <form onSubmit={verify} className="mt-5">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Passport number</span>
                <input required value={passport} onChange={e => setPassport(e.target.value)} placeholder="e.g. N1234567" autoComplete="off" autoCapitalize="characters" autoCorrect="off" enterKeyHint="go"
                  className="w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 sm:py-2.5 sm:text-sm" />
              </label>
              {!token && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">No secure token was found in this link. Please open the exact link sent to you by First Class Employment (it ends with ?token=…). You can still try verifying with your passport number.</p>}
              <button disabled={busy || !passport.trim()} className="mt-4 min-h-[48px] w-full rounded-lg bg-brand-600 py-3 text-base font-bold text-white hover:bg-brand-500 disabled:opacity-50 sm:py-2.5 sm:text-sm">
                {busy ? "Verifying…" : "Verify & continue"}
              </button>
            </form>
            <p className="mt-3 text-xs text-slate-400">Your details are only used to verify this interview. Never share your link publicly.</p>
          </section>
        )}

        {phase === "prepare" && info && (
          <section className="rounded-2xl bg-white p-5 shadow-2xl sm:p-8">
            <h1 className="text-xl font-bold text-brand-900">Hello, {info.applicantName}</h1>
            <div className="mt-3 grid gap-2 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <p><span className="text-slate-400">Job:</span> <strong>{info.jobTitle || "—"}</strong></p>
              <p><span className="text-slate-400">Employer:</span> <strong>{info.employerName || "—"}</strong></p>
              <p><span className="text-slate-400">Country:</span> <strong>{info.countryName || "—"}</strong></p>
              <p><span className="text-slate-400">Visa:</span> <strong>{info.visaName || "—"}</strong></p>
              <p><span className="text-slate-400">Questions:</span> <strong>{info.questionCount}</strong></p>
              <p><span className="text-slate-400">Language:</span> <strong>{info.language}</strong></p>
            </div>
            <h2 className="mt-5 font-bold text-brand-900">Instructions</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
              {info.type === "LIVE" ? <li>This is a <strong>live interview</strong> with a First Class Employment interviewer (not Sarah). After you tap begin, keep this page open — your interviewer will join by video and send each question on screen. Please speak your answers.</li> : <li>Sarah will ask <strong>one question at a time</strong>. Listen, then answer by voice or by typing.</li>}
              <li>Answer <strong>truthfully</strong> and consistently with your documents. Approved answers are not shown during an assessment.</li>
              <li>You may press <strong>“Repeat question”</strong> at any time.</li>
              <li>Find a quiet place, look at the camera, and keep your passport nearby.</li>
              {mode === "PRACTICE" && <li className="font-semibold text-brand-700">This is a <strong>practice</strong> interview: you will receive feedback after each answer.</li>}
            </ul>
            {info.type !== "LIVE" && (
              <>
                <button type="button" onClick={() => { unlockSpeech(); speak(`Hello ${info.applicantName}, I am Sarah, your AI interviewer. Please allow the camera and microphone, then tap begin when you are ready.`, { force: true }); }} className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg border border-brand-600 bg-brand-50 px-4 py-2.5 text-base font-bold text-brand-700 hover:bg-brand-100 sm:text-sm">
                  🔊 Test Sarah’s voice
                </button>
                {voiceBlocked && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Sarah’s voice couldn’t start on this device — turn your sound up (check the silent switch on iPhone), allow sound/media in your browser, and try again in Chrome/Safari.</p>}
              </>
            )}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Camera preview {recording ? "· ● Recording" : ""}</p>
                <video ref={videoRef} autoPlay muted playsInline className="aspect-video w-full rounded-xl bg-slate-900 object-cover" />
                <p className="mt-1 text-xs">{camOn ? "✅ Camera working" : "⚠️ Camera not available (you can continue without video)"}</p>
                {!camOn && <button type="button" onClick={() => void checkDevices()} className="mt-1.5 min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">{deviceIssue === "blocked" ? "🔄 I’ve allowed it — tap to retry" : "🎥 Allow camera & microphone"}</button>}
                {!camOn && (deviceIssue === "blocked" || deviceIssue === "unsupported") && (isAndroid || isIOS) && (
                  <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Camera/mic can be blocked when a link opens inside WhatsApp or another app. Please continue in your phone browser:
                    {isAndroid && (
                      <span className="mt-1.5 block">
                        <a href={`intent://${typeof location !== "undefined" ? location.host : ""}${typeof location !== "undefined" ? location.pathname : ""}${typeof location !== "undefined" ? location.search : ""}#Intent;scheme=https;package=com.android.chrome;action=android.intent.action.VIEW;end`} className="inline-flex min-h-[40px] items-center rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white">Open in Chrome</a>
                      </span>
                    )}
                    {isIOS && (
                      <span className="mt-1.5 block space-y-1">
                        <a href={`x-safari-https://${typeof location !== "undefined" ? location.host : ""}${typeof location !== "undefined" ? location.pathname : ""}${typeof location !== "undefined" ? location.search : ""}`} className="inline-flex min-h-[40px] items-center rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white">Open in Safari</a>
                        <span className="block">Or tap the Safari (compass) icon in this browser.</span>
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Microphone test — speak now</p>
                <div className="flex h-[72px] items-center gap-1 rounded-xl bg-slate-900 px-4">
                  {Array.from({ length: 18 }).map((_, i) => (
                    <span key={i} className="w-1.5 rounded-full bg-gold transition-all" style={{ height: `${micOn ? Math.max(6, Math.min(34, (micLevel / 100) * 34 + (i % 3) * 3)) : 6}px` }} />
                  ))}
                </div>
                <p className="mt-1 text-xs">{micOn ? "✅ Microphone working" : "⚠️ Microphone not available (type your answers instead)"}</p>
                <label className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                  <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4" />
                  <span>I understand this interview will be <strong>recorded (video/audio)</strong> and stored securely by First Class Employment for evaluation. {mode === "PRACTICE" ? "(Practice recording can be reviewed by staff.)" : ""}</span>
                </label>
                {!consent && <p className="mt-1 text-xs text-slate-400">If you do not consent, the interview can continue without recording (typed/spoken answers only).</p>}
              </div>
            </div>
            <button onClick={beginInterview} disabled={busy} className="mt-6 min-h-[52px] w-full rounded-lg bg-brand-600 py-3 text-base font-bold text-white hover:bg-brand-500 disabled:opacity-50 sm:text-sm">
              {busy ? "Starting…" : "I am ready — begin interview"}
            </button>
            <p className="mt-2 text-center text-xs text-slate-400">Tip: keep your phone sound on (iPhone: silent switch off) — Sarah will speak the questions aloud. Use Chrome on Android / Safari on iPhone.</p>
          </section>
        )}

        {phase === "interview" && (
          <section className="overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="relative bg-gradient-to-br from-brand-800 to-brand-900 px-4 pb-16 pt-5 text-white sm:px-6 sm:pt-6">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                  <div className={`shrink-0 origin-left scale-[0.82] sm:scale-100 ${speaking ? "sarah-speaking" : ""}`}><SarahAvatar size={80} /></div>
                  <div className="min-w-0">
                    <p className="text-lg font-bold leading-tight">Sarah</p>
                    <p className="text-xs text-brand-100/90">AI Interviewer · First Class Employment <span className="rounded bg-white/15 px-1.5 py-0.5">virtual assistant</span></p>
                    <p className="mt-1 flex items-center gap-2 text-xs">
                      {speaking && <span className="flex items-end gap-0.5">{[0,1,2,3].map(i => <span key={i} className="wave-bar w-1 rounded bg-gold" style={{ animationDelay: `${i * 0.12}s` }} />)}</span>}
                      {speaking ? "Sarah is speaking…" : listening ? (autoSubmit && autoWaitSec !== null ? `Listening to you… (sends after ${autoWaitSec}s of silence)` : "Listening to you… take your time") : "Ready"}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 whitespace-nowrap rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">Q {(currentQ?.order || answered + 1)} of {total}</span>
              </div>
              <div
                ref={pipRef}
                style={!pipFs && pipPos ? { left: pipPos.x, top: pipPos.y } : undefined}
                className={pipFs
                  ? "fixed inset-0 z-50 h-full w-full bg-black"
                  : pipPos
                    ? "fixed z-40 w-28 cursor-grab touch-none active:cursor-grabbing sm:w-36"
                    : "absolute bottom-3 right-3 w-24 sm:w-36"}
                onPointerDown={(e) => {
                  if (pipFs) return;
                  if ((e.target as HTMLElement).closest("button")) return;
                  const el = pipRef.current;
                  const rect = el?.getBoundingClientRect();
                  const ox = pipPos?.x ?? rect?.left ?? 0;
                  const oy = pipPos?.y ?? rect?.top ?? 0;
                  pipDragRef.current = { dx: e.clientX - ox, dy: e.clientY - oy };
                  try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
                }}
                onPointerMove={(e) => {
                  const d = pipDragRef.current;
                  if (!d || pipFs) return;
                  const w = pipRef.current?.offsetWidth || 112;
                  const h = pipRef.current?.offsetHeight || 63;
                  setPipPos({
                    x: Math.min(Math.max(4, e.clientX - d.dx), Math.max(4, window.innerWidth - w - 4)),
                    y: Math.min(Math.max(4, e.clientY - d.dy), Math.max(4, window.innerHeight - h - 4)),
                  });
                }}
                onPointerUp={() => { pipDragRef.current = null; }}
                onPointerCancel={() => { pipDragRef.current = null; }}
                title={pipFs ? undefined : "Drag to move your camera view"}
              >
                <video ref={videoRef} autoPlay muted playsInline className={pipFs ? "h-full w-full object-cover" : "aspect-video h-full w-full rounded-lg border-2 border-white/40 object-cover shadow-lg"} />
                {!camOn && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); void checkDevices(); }} className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 rounded-lg bg-black/70 text-[11px] font-semibold leading-tight text-white">
                    <span>Camera off</span>
                    <span className="font-normal text-white/80">tap to allow</span>
                  </button>
                )}
                {!pipFs ? (
                  <button
                    type="button"
                    aria-label="Full screen camera"
                    title="Full screen"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); void togglePipFullscreen(); }}
                    className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-sm text-white shadow"
                  >⛶</button>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-label="Exit full screen"
                      title="Exit full screen"
                      onClick={exitPipFullscreen}
                      className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/20 text-lg font-bold text-white shadow backdrop-blur"
                    >✕</button>
                    <button
                      type="button"
                      aria-label="End interview"
                      title="End interview"
                      onClick={(e) => { e.stopPropagation(); void endNow(); }}
                      className="absolute bottom-6 left-1/2 flex h-16 w-16 -translate-x-1/2 items-center justify-center rounded-full bg-red-600 text-2xl font-bold text-white shadow-2xl ring-4 ring-white/30 active:bg-red-700"
                    >✕</button>
                    <span className="absolute bottom-24 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/50 px-3 py-1 text-xs font-semibold text-white">End interview</span>
                  </>
                )}
              </div>
            </div>

            <div className="px-4 pb-5 sm:px-6 sm:pb-6">
              <div className="-mt-8 mb-4 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${progressPct}%` }} />
              </div>
              <div className="rounded-xl bg-brand-50 px-4 py-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Sarah asks</p>
                <p className="mt-1 text-base font-medium leading-relaxed text-brand-900 sm:text-[15px]">{currentQ?.text}</p>
                {sarahText && sarahText !== currentQ?.text && <p className="mt-1 text-xs italic text-slate-500">“{sarahText}”</p>}
              </div>

              {practiceFeedback && mode === "PRACTICE" && (
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm">
                  <p className="font-bold text-emerald-800">Practice feedback: {practiceFeedback.score}/100</p>
                  {practiceFeedback.suggestion && <p className="mt-1 text-emerald-900">{practiceFeedback.suggestion}</p>}
                  {practiceFeedback.missingInfo?.length > 0 && <p className="mt-1 text-xs text-emerald-800">Try to include: {practiceFeedback.missingInfo.join("; ")}</p>}
                </div>
              )}

              {showTextBox ? (
                <label className="mt-4 block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Your answer {sttUsable ? "(speak or type)" : "(type your answer — voice recognition isn't available here; Sarah's voice still speaks the questions)"}</span>
                  <textarea value={draft} onFocus={() => { if (listening) stopListening(); }} onChange={e => { setDraft(e.target.value); draftRef.current = e.target.value; if (listening) stopListening(); }} rows={5} placeholder={sttUsable ? "Type your answer here, or press the microphone button and speak…" : "Type your answer here…"}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 sm:text-sm" />
                </label>
              ) : (
                <div className="mt-4 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
                  🎙️ <strong>Voice only:</strong> just speak your answer — the microphone opens automatically after Sarah finishes, and your answer sends after your pause. {draft.trim() ? <span className="mt-1 block rounded bg-white px-2 py-1 text-slate-700">“{draft}”</span> : null}
                </div>
              )}

              <div className="sticky bottom-2 z-20 mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-lg backdrop-blur sm:static sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-none">
                {listening ? (
                  <button onClick={stopListening} className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-base font-bold text-white hover:bg-red-500 sm:flex-none sm:text-sm">⏹ Stop listening</button>
                ) : voiceOnly && sttUsable && autoSubmit && !voiceBlocked ? (
                  <span className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-brand-50 px-4 py-2.5 text-base font-semibold text-brand-700 sm:flex-none sm:text-sm">🎙️ {speaking ? "Sarah is speaking…" : "Mic opens automatically…"}</span>
                ) : (!voiceOnly || !autoSubmit || voiceBlocked) && sttUsable ? (
                  <button onClick={startListening} disabled={busy} className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-base font-bold text-white hover:bg-brand-500 disabled:opacity-50 sm:flex-none sm:text-sm">🎙️ Answer by voice</button>
                ) : null}
                <button onClick={() => submitAnswer()} disabled={busy || !draft.trim()} className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-lg bg-emerald-600 px-5 py-2.5 text-base font-bold text-white hover:bg-emerald-500 disabled:opacity-40 sm:flex-none sm:text-sm">
                  {busy ? "Sarah is evaluating…" : "Submit answer →"}
                </button>
                <button onClick={repeatQuestion} disabled={busy} className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">🔊 Hear Sarah again</button>
                {showTtsControls && speaking && <button onClick={stopSpeaking} className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Stop Sarah</button>}
                {showTtsControls && (
                  <button onClick={() => { const v = !ttsEnabled; setTtsEnabled(v); ttsRef.current = v; if (!v) stopSpeaking(); savePrefs({ ttsEnabled: v }); }} className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                    {ttsEnabled ? "🔊 Voice on" : "🔇 Voice off"}
                  </button>
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                {showTtsControls && (
                  <label className="flex cursor-pointer items-center gap-2 font-medium">
                    <input type="checkbox" checked={ttsEnabled} onChange={e => { const v = e.target.checked; setTtsEnabled(v); ttsRef.current = v; if (!v) stopSpeaking(); savePrefs({ ttsEnabled: v }); }} className="h-4 w-4" />
                    Sarah speaks (text-to-speech)
                  </label>
                )}
              </div>
              <p className="mt-2 text-xs text-slate-400">{recording ? "● Recording in progress (consented)" : consent ? "Recording will start shortly" : "No recording (consent not given) — answers are still submitted."} · Voice in Chrome/Edge works best{showTextBox ? "; typing always works" : ""}. {autoSubmit ? `Take your time: Sarah waits for a full ${autoPauseSec}-second pause (even between words) before sending — just finish speaking and pause, and your answer sends automatically. Tap Submit any time to send sooner.` : "Tap Submit when you have finished speaking."} {voiceBlocked && <span className="font-semibold text-amber-600">Sarah’s voice couldn’t start on this device — turn your sound up and tap “Hear Sarah again” (Chrome/Edge recommended). You can still read the question above.</span>}</p>

              {transcript.length > 0 && (
                <details className="mt-4 rounded-xl border border-slate-200 p-4 text-sm">
                  <summary className="cursor-pointer font-semibold text-slate-600">Your answers so far ({transcript.length})</summary>
                  <ol className="mt-2 list-decimal space-y-2 pl-5 text-slate-600">
                    {transcript.map((t, i) => <li key={i}><span className="font-medium text-slate-800">{t.q}</span><span className="block whitespace-pre-wrap">{t.a}</span></li>)}
                  </ol>
                </details>
              )}
              <button onClick={endNow} disabled={busy} className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-base font-bold text-white shadow hover:bg-red-500 disabled:opacity-50 sm:w-auto sm:text-sm">End interview now</button>
            </div>
          </section>
        )}

        {phase === "live" && (
          <section className="overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="bg-gradient-to-br from-brand-800 to-brand-900 px-4 py-4 text-white sm:px-6">
              <p className="text-lg font-bold leading-tight">Live interview</p>
              <p className="mt-0.5 flex items-center gap-2 text-sm text-brand-100">
                <span className={`inline-block h-2.5 w-2.5 rounded-full ${liveConnected ? "bg-emerald-400" : "animate-pulse bg-amber-400"}`} />
                {liveConnected ? `Live with ${liveStaffName || "your First Class Employment interviewer"}` : liveStaffName ? `${liveStaffName} is joining…` : "Waiting for your First Class Employment interviewer to join — please keep this page open."}
              </p>
            </div>
            <div className="relative bg-black">
              <video ref={remoteVideoRef} autoPlay playsInline className="aspect-video h-full w-full object-cover" />
              {!liveConnected && (
                <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-white/80">Your interviewer’s video will appear here.</div>
              )}
              <div className="absolute bottom-3 right-3 aspect-video w-28 sm:w-36">
                <video ref={liveSelfRef} autoPlay muted playsInline className="h-full w-full rounded-lg border-2 border-white/40 object-cover shadow-lg" />
                {!camOn && (
                  <button type="button" onClick={() => void checkDevices().then(() => assignLiveSelf())} className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 rounded-lg bg-black/70 text-[11px] font-semibold leading-tight text-white">
                    <span>Camera off</span><span className="font-normal text-white/80">tap to allow</span>
                  </button>
                )}
              </div>
            </div>
            {liveQuestion && (
              <div className="mx-4 mt-4 rounded-xl bg-brand-50 px-4 py-3 sm:mx-6">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Interviewer asks{liveQuestion.order ? ` — question ${liveQuestion.order}` : ""}</p>
                <p className="mt-1 text-base font-medium text-brand-900">{liveQuestion.text}</p>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-3 px-4 py-5 sm:px-6">
              <button type="button" onClick={toggleLiveMute} className={`flex h-14 w-14 items-center justify-center rounded-full text-xl shadow ${liveMuted ? "bg-red-600 text-white" : "bg-slate-100 text-slate-800"}`} aria-label={liveMuted ? "Unmute microphone" : "Mute microphone"} title={liveMuted ? "Unmute" : "Mute"}>{liveMuted ? "🔇" : "🎙️"}</button>
              <button type="button" onClick={hangupLive} className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-2xl font-bold text-white shadow-xl ring-4 ring-red-200 active:bg-red-700" aria-label="End live interview" title="End interview">✕</button>
              <button type="button" onClick={toggleLiveCam} className={`flex h-14 w-14 items-center justify-center rounded-full text-xl shadow ${liveCamOff ? "bg-red-600 text-white" : "bg-slate-100 text-slate-800"}`} aria-label={liveCamOff ? "Turn camera on" : "Turn camera off"} title={liveCamOff ? "Camera on" : "Camera off"}>📷</button>
            </div>
            <p className="px-4 pb-4 text-center text-xs text-slate-400">Speak naturally — your interviewer can hear you. The round red button ends the call.</p>
          </section>
        )}

        {phase === "done" && (
          <section className="rounded-2xl bg-white p-5 text-center shadow-2xl sm:p-8">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl">✓</div>
            <h1 className="text-xl font-bold text-brand-900">Interview completed</h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
              {closing || "Thank you for participating in this interview. Your responses have been recorded for evaluation. We appreciate your time. Have a nice day."}
            </p>
            <p className="mt-3 text-sm text-slate-500">Reference: <span className="font-mono font-bold text-brand-900">{ref}</span></p>
            {mode === "PRACTICE" && overall !== null && <p className="mt-2 text-sm font-semibold text-brand-700">Practice average score: {overall}/100</p>}
            <p className="mt-4 rounded-lg bg-slate-50 px-4 py-3 text-xs text-slate-500">
              First Class Employment staff will review your interview. Please keep your reference number for any follow-up.
              You may now close this page safely.
            </p>
          </section>
        )}

        <footer className="mt-5 text-center text-xs text-brand-100/60">
          FCAI – First Class AI · First Class Employment (Private) Limited · Sarah is a virtual AI interviewer.
        </footer>
      </div>
    </main>
  );
}

export default function Page() { return <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Loading…</div>}><ApplicantInterviewPage /></Suspense>; }
