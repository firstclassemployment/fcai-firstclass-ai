"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet, apiPut, apiDelete } from "@/lib/client";
import { PageHeader, Card, Field, TextInput, TextArea, FormError, Loading, btnPrimary, btnSecondary, Alert, Badge } from "@/components/ui";
import BrandLogo from "@/components/BrandLogo";
import SarahAvatar from "@/components/SarahAvatar";

export default function SettingsPage() {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [weights, setWeights] = useState<any>({});
  const [sarah, setSarah] = useState<any>({});
  const [interview, setInterview] = useState<any>({});
  const [logoVersion, setLogoVersion] = useState("");
  const [logoBusy, setLogoBusy] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [dialogCreds, setDialogCreds] = useState<any>({ username: "", mask: "FIRST CLASS", password: "" });
  const [dialogBusy, setDialogBusy] = useState(false);
  const [avatarVersion, setAvatarVersion] = useState("");
  const [avatarBusy, setAvatarBusy] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  async function uploadLogo() {
    const file = logoInputRef.current?.files?.[0];
    if (!file) return;
    setLogoBusy(true); setErr(""); setMsg("");
    try {
      const fd = new FormData(); fd.append("file", file);
      const res = await fetch("/api/settings/branding-logo", { method: "POST", body: fd, credentials: "same-origin" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.success === false) throw new Error(j.error || "Logo upload failed");
      setLogoVersion(String(Date.now()));
      setMsg("Branding logo saved ✓ — it now appears in the sidebar, login page, reports and the desktop app.");
      if (logoInputRef.current) logoInputRef.current.value = "";
    } catch (e: any) { setErr(e.message); }
    setLogoBusy(false);
  }
  async function removeLogo() {
    setLogoBusy(true); setErr(""); setMsg("");
    try {
      await apiDelete("/api/settings/branding-logo");
      setLogoVersion(String(Date.now()));
      setMsg("Branding logo removed — the default FCE tile is shown again.");
    } catch (e: any) { setErr(e.message); }
    setLogoBusy(false);
  }

  async function saveDialogCreds(test = false) {
    setDialogBusy(true); setErr(""); setMsg("");
    try {
      const r = await apiPut("/api/settings/dialog-esms", test
        ? { test: true, username: dialogCreds.username || undefined, password: dialogCreds.password || undefined }
        : { username: dialogCreds.username, password: dialogCreds.password || undefined, mask: dialogCreds.mask });
      if (test) setMsg(r.ok ? `✓ ${r.message}` : `✗ ${r.message}`);
      else { setMsg(r.message || "Dialog eSMS settings saved."); setDialogCreds((c: any) => ({ ...c, password: "", hasPassword: true, source: "settings" })); }
    } catch (e: any) { setErr(e.message); }
    setDialogBusy(false);
  }
  async function uploadSarahAvatar() {
    const file = avatarInputRef.current?.files?.[0];
    if (!file) return;
    setAvatarBusy(true); setErr(""); setMsg("");
    try {
      const fd = new FormData(); fd.append("file", file);
      const res = await fetch("/api/settings/sarah-avatar", { method: "POST", body: fd, credentials: "same-origin" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.success === false) throw new Error(j.error || "Sarah image upload failed");
      setAvatarVersion(String(Date.now()));
      setMsg("Sarah's profile image saved ✓ — it now appears beside Sarah's name on the applicant interview screen.");
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    } catch (e: any) { setErr(e.message); }
    setAvatarBusy(false);
  }
  async function removeSarahAvatar() {
    setAvatarBusy(true); setErr(""); setMsg("");
    try {
      await apiDelete("/api/settings/sarah-avatar");
      setAvatarVersion(String(Date.now()));
      setMsg("Sarah's profile image removed — the default gold “S” circle is shown again.");
    } catch (e: any) { setErr(e.message); }
    setAvatarBusy(false);
  }

  const load = useCallback(async () => {
    try {
      const d = await apiGet("/api/settings");
      setData(d);
      setWeights(d.settings?.scoringWeights || { relevance: 20, accuracy: 25, completeness: 15, professionalKnowledge: 15, communication: 15, consistency: 10 });
      setSarah(d.settings?.sarah || {});
      setInterview(d.settings?.interview || { linkTtlHours: 72, maxQuestions: 12, passMark: 60 });
      apiGet("/api/settings/dialog-esms").then((dc: any) => setDialogCreds({ username: dc.username || "", mask: dc.mask || "FIRST CLASS", password: "", hasPassword: !!dc.hasPassword, source: dc.source || "none" })).catch(() => null);
    } catch (e: any) { setErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!data) return <>{err ? <FormError msg={err} /> : <Loading label="Loading settings…" />}</>;

  const weightTotal: number = Object.values(weights).reduce<number>((s, v) => s + (Number(v) || 0), 0);

  async function save(ev: React.FormEvent) {
    ev.preventDefault(); setErr(""); setMsg("");
    try {
      await apiPut("/api/settings", { scoringWeights: weights, sarah, interview });
      setMsg("Settings saved."); load();
    } catch (e: any) { setErr(e.message); }
  }

  const env = data.envFlags || {};
  const health = data.aiHealth || {};

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Settings & AI Configuration" subtitle="Super Admin / Admin only. Secrets live in environment variables (.env) — never committed, never shown in the browser." />
      <FormError msg={err} />
      {msg && <Alert tone="success">{msg}</Alert>}

      <Card className="mb-6 p-6">
        <h3 className="mb-1 font-bold text-brand-900">AI Provider Status</h3>
        <p className="mb-4 text-sm text-slate-500">Reasoning provider is independent from speech: Sarah&apos;s voice uses browser-native speech (Chrome/Edge) unless you configure STT/TTS keys. Ollama provides local reasoning only.</p>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div className="flex justify-between border-b py-1.5"><dt className="text-slate-500">Provider</dt><dd className="font-semibold">{env.AI_PROVIDER}</dd></div>
          <div className="flex justify-between border-b py-1.5"><dt className="text-slate-500">Health</dt><dd><Badge value={health.ok ? "ACTIVE" : "INACTIVE"} /> <span className="text-xs text-slate-400">{health.ok ? "reachable" : (health.error || "check configuration")}</span></dd></div>
          <div className="flex justify-between border-b py-1.5"><dt className="text-slate-500">Ollama model</dt><dd className="font-mono text-xs">{env.OLLAMA_MODEL} @ {env.OLLAMA_BASE_URL}</dd></div>
          <div className="flex justify-between border-b py-1.5"><dt className="text-slate-500">Ollama models available</dt><dd className="font-mono text-xs">{(health.models || []).join(", ") || "—"}</dd></div>
          <div className="flex justify-between border-b py-1.5"><dt className="text-slate-500">Anthropic</dt><dd className="font-mono text-xs">{env.ANTHROPIC_MODEL} · key {env.hasAnthropicKey ? "configured ✓" : "not set"}</dd></div>
          <div className="flex justify-between border-b py-1.5"><dt className="text-slate-500">WordPress key</dt><dd className="font-mono text-xs">{env.hasWordpressKey ? "configured via env ✓" : "not set in env"}</dd></div>
          <div className="flex justify-between border-b py-1.5"><dt className="text-slate-500">SMTP (Hostinger)</dt><dd className="font-mono text-xs text-right">{env.hasSmtp ? <>{env.SMTP_HOST}:{env.SMTP_PORT} · user {env.SMTP_USERNAME} · from {env.SMTP_FROM || env.SMTP_USERNAME} · password {env.hasSmtpPassword ? "configured ✓ (hidden)" : "MISSING"}</> : "not set (set SMTP_HOST etc. in .env)"}</dd></div>
          <div className="flex justify-between border-b py-1.5"><dt className="text-slate-500">Dialog eSMS</dt><dd className="font-mono text-xs text-right">{env.dialogEsmsUsername ? <>{env.dialogEsmsUsername} · masks {(env.dialogEsmsMasks || []).join(", ") || "account default"} · password {env.hasDialogEsmsPassword ? "configured ✓ (hidden)" : "MISSING"}</> : "not configured (enter per-send in Invite dialog, or set DIALOG_ESMS_* in .env)"}</dd></div>
          <div className="flex justify-between border-b py-1.5"><dt className="text-slate-500">App / link base</dt><dd className="font-mono text-xs break-all">{env.INTERVIEW_LINK_BASE || env.APP_URL || "—"}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-slate-400">To switch provider set <code>AI_PROVIDER=ollama|anthropic|mock</code> in <code>apps/web/.env</code> and restart. Mock = offline heuristic (development only, clearly labelled in evaluations).</p>
      </Card>

      <Card className="mb-6 p-6">
        <h3 className="mb-1 font-bold text-brand-900">Branding Logo</h3>
        <p className="mb-4 text-sm text-slate-500">Upload the First Class Employment logo once here (PNG/JPG/SVG/WebP, max 5 MB). It appears in the sidebar, login page, printed reports and the desktop app — replacing the default “FCE” letter tile everywhere. The desktop customiser can also sync a logo to here when you are signed in.</p>
        <div className="flex flex-wrap items-center gap-4">
          <BrandLogo wide size={200} version={logoVersion} />
          <div className="flex flex-wrap items-center gap-2">
            <input ref={logoInputRef} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="text-sm" />
            <button type="button" className={btnPrimary} disabled={logoBusy} onClick={uploadLogo}>{logoBusy ? "Working…" : "Upload logo"}</button>
            <button type="button" className={btnSecondary} disabled={logoBusy} onClick={removeLogo}>Remove logo</button>
          </div>
        </div>
      </Card>

      <Card className="mb-6 p-6">
        <h3 className="mb-1 font-bold text-brand-900">Sarah Profile Image</h3>
        <p className="mb-4 text-sm text-slate-500">Upload Sarah&apos;s profile picture once here (PNG/JPG/WebP, max 5 MB — a square or portrait image works best). It appears beside Sarah&apos;s name on the applicant&apos;s interview screen, on web and in the desktop app. If none is uploaded, the default gold “S” circle is shown. Sarah remains clearly labelled as a virtual AI interviewer.</p>
        <div className="flex flex-wrap items-center gap-4">
          <SarahAvatar size={88} version={avatarVersion} />
          <div className="flex flex-wrap items-center gap-2">
            <input ref={avatarInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="text-sm" />
            <button type="button" className={btnPrimary} disabled={avatarBusy} onClick={uploadSarahAvatar}>{avatarBusy ? "Working…" : "Upload Sarah image"}</button>
            <button type="button" className={btnSecondary} disabled={avatarBusy} onClick={removeSarahAvatar}>Remove image</button>
          </div>
        </div>
      </Card>

      <form onSubmit={save}>
        <Card className="mb-6 p-6">
          <h3 className="mb-1 font-bold text-brand-900">Scoring Weights (total must = 100)</h3>
          <p className="mb-4 text-sm text-slate-500">Current total: <strong className={weightTotal === 100 ? "text-emerald-600" : "text-red-600"}>{weightTotal}</strong></p>
          <div className="grid gap-4 sm:grid-cols-3">
            {([["relevance","Relevance"],["accuracy","Accuracy"],["completeness","Completeness"],["professionalKnowledge","Professional Knowledge"],["communication","Communication"],["consistency","Consistency"]] as const).map(([k, label]) => (
              <Field key={k} label={label}><TextInput type="number" min={0} max={100} value={weights[k] ?? ""} onChange={e => setWeights({ ...weights, [k]: Number(e.target.value) })} /></Field>
            ))}
          </div>
        </Card>

        <Card className="mb-6 p-6">
          <h3 className="mb-4 font-bold text-brand-900">Sarah — Interviewer Scripts (configurable)</h3>
          <div className="grid gap-4">
            <Field label="Greeting"><TextArea rows={3} value={sarah.greeting || ""} onChange={e => setSarah({ ...sarah, greeting: e.target.value })} /></Field>
            <Field label="First question (introduction)"><TextArea rows={2} value={sarah.introduction || ""} onChange={e => setSarah({ ...sarah, introduction: e.target.value })} /></Field>
            <Field label="Closing"><TextArea rows={2} value={sarah.closing || ""} onChange={e => setSarah({ ...sarah, closing: e.target.value })} /></Field>
          </div>
        </Card>

        <Card className="mb-6 p-6">
          <h3 className="mb-4 font-bold text-brand-900">Interview Rules</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Link validity (hours)"><TextInput type="number" value={interview.linkTtlHours ?? ""} onChange={e => setInterview({ ...interview, linkTtlHours: Number(e.target.value) })} /></Field>
            <Field label="Max questions"><TextInput type="number" value={interview.maxQuestions ?? ""} onChange={e => setInterview({ ...interview, maxQuestions: Number(e.target.value) })} /></Field>
            <Field label="Pass mark (/100, advisory)"><TextInput type="number" value={interview.passMark ?? ""} onChange={e => setInterview({ ...interview, passMark: Number(e.target.value) })} /></Field>
            <Field label="Voice pause before auto-send (seconds)"><TextInput type="number" min={3} max={30} value={interview.autoSubmitPauseSec ?? 10} onChange={e => setInterview({ ...interview, autoSubmitPauseSec: Number(e.target.value) })} /></Field>
          </div>
          <div className="mt-4 space-y-3">
            <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-slate-50 px-4 py-3">
              <input type="checkbox" checked={interview.autoSubmitVoice !== false} onChange={e => setInterview({ ...interview, autoSubmitVoice: e.target.checked })} className="mt-0.5 h-4 w-4" />
              <span className="text-sm"><strong>Auto-submit voice answers (default ON)</strong><span className="block text-xs text-slate-500">When on, Sarah sends the answer automatically only after the full silence pause above (default 10 seconds — every word resets the pause, so she never jumps in mid-answer; applicants can pause 8–10 seconds between words while thinking). Turn off only if you want applicants to always press Submit themselves. Applicants can also toggle this on their own device during the interview.</span></span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-slate-50 px-4 py-3">
              <input type="checkbox" checked={interview.voiceOnly !== false} onChange={e => setInterview({ ...interview, voiceOnly: e.target.checked })} className="mt-0.5 h-4 w-4" />
              <span className="text-sm"><strong>Voice-first mode — microphone opens automatically (default ON)</strong><span className="block text-xs text-slate-500">When on, Sarah speaks the question, the microphone then opens automatically, the applicant speaks, and the answer auto-sends after the pause above (the manual “Answer by voice” button is hidden because listening is already automatic). The typed answer box is <strong>always shown</strong> in every mode, so applicants can type instead of speaking on any device or browser — tapping or typing in the box stops the microphone so dictation never overwrites their text. Turn this off to bring back the manual microphone button.</span></span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-slate-50 px-4 py-3">
              <input type="checkbox" checked={interview.ttsEnabled !== false} onChange={e => setInterview({ ...interview, ttsEnabled: e.target.checked })} className="mt-0.5 h-4 w-4" />
              <span className="text-sm"><strong>Sarah text-to-speech voice (default ON — keep ON)</strong><span className="block text-xs text-slate-500">Controls whether Sarah speaks questions aloud automatically in the applicant portal (browser voice) on every PC and phone. Turn OFF only if you want a silent, read-only interview — applicants will hear nothing automatically (they can still tap “Hear Sarah” during the interview). Applicants can mute/unmute locally during the interview when the controls below are shown.</span></span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-slate-50 px-4 py-3">
              <input type="checkbox" checked={interview.showTtsControls !== false} onChange={e => setInterview({ ...interview, showTtsControls: e.target.checked })} className="mt-0.5 h-4 w-4" />
              <span className="text-sm"><strong>Show text-to-speech controls (default ON — keep ON)</strong><span className="block text-xs text-slate-500">Shows the Voice on/off and “Stop Sarah” controls in the applicant interview screen, so applicants can mute or bring back Sarah’s voice on their own device. If you hide these controls, the voice setting above applies to everyone on every device.</span></span>
            </label>
          </div>
          <p className="mt-2 text-xs text-slate-400">Note: link TTL env <code>INTERVIEW_TOKEN_TTL_HOURS</code> takes effect at creation time; restart after changing .env. The desktop app’s own Settings screen can also override these options on that PC (they then win over these dashboard defaults on that device).</p>
        </Card>

        <button className={btnPrimary}>Save settings</button>
      </form>

      <Card className="mt-6 p-6">
        <h3 className="mb-1 font-bold text-brand-900">Dialog eSMS — SMS Sending (OTP &amp; Invites)</h3>
        <p className="mb-4 text-sm text-slate-500">
          Credentials for the Dialog eSMS API used to text 6-digit login codes and interview invitations.
          Saved securely on the server (the password is never shown in the browser). These settings are used when the
          server environment variables <code>DIALOG_ESMS_USERNAME</code>/<code>DIALOG_ESMS_PASSWORD</code> are not set.
          Current source: <strong>{dialogCreds.source === "settings" ? "saved in Settings below" : dialogCreds.source === "environment" ? "server environment" : "not configured"}</strong>
          {dialogCreds.hasPassword ? " · password saved ✓" : " · no password saved yet"}.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="API Username"><TextInput value={dialogCreds.username || ""} onChange={e => setDialogCreds({ ...dialogCreds, username: e.target.value })} placeholder="e.g. firstclassAPI" autoComplete="off" /></Field>
          <Field label="API Password" hint={dialogCreds.hasPassword ? "Saved — leave blank to keep the current password." : "Enter the Dialog eSMS API password."}><TextInput type="password" value={dialogCreds.password || ""} onChange={e => setDialogCreds({ ...dialogCreds, password: e.target.value })} autoComplete="new-password" placeholder={dialogCreds.hasPassword ? "•••••••• (saved)" : ""} /></Field>
          <Field label="Sender Mask (max 11 chars)"><TextInput value={dialogCreds.mask || ""} onChange={e => setDialogCreds({ ...dialogCreds, mask: e.target.value })} placeholder="FIRST CLASS" /></Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} disabled={dialogBusy} onClick={() => void saveDialogCreds(false)}>{dialogBusy ? "Working…" : "Save Dialog eSMS settings"}</button>
          <button type="button" className={btnSecondary} disabled={dialogBusy} onClick={() => void saveDialogCreds(true)}>Test connection (login only, no SMS sent)</button>
        </div>
      </Card>

      <Card className="mt-6 p-6">
        <h3 className="mb-3 font-bold text-brand-900">API Configurations (DB)</h3>
        {(data.apiConfigurations || []).map((a: any) => (
          <p key={a.id} className="border-b py-2 text-sm last:border-0"><span className="font-semibold">{a.provider}</span> · {a.name} · <Badge value={a.isActive ? "ACTIVE" : "INACTIVE"} /><span className="block font-mono text-xs text-slate-400">{a.configJson}</span></p>
        ))}
        <p className="mt-3 text-xs text-slate-400">WordPress plugin authenticates with <code>X-FCAI-API-Key</code> = <code>WORDPRESS_API_KEY</code> from .env. Rotate it there and in the WordPress plugin settings together.</p>
      </Card>
    </div>
  );
}
