import { useEffect, useState } from "react";
import defaultLogo from "./assets/default-logo.png";

const DEFAULT_URL = "https://fcai.firstclassemployment.com";
const DEFAULT_ACCENT = "#c9a227";
const PRESETS = ["#c9a227", "#1d4ed8", "#059669", "#dc2626", "#7c3aed", "#0d9488", "#ea580c", "#0f2048"];

function textOn(hex: string): string {
  const h = hex.replace("#", "");
  if (h.length !== 6) return "#fff";
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#0f2048" : "#ffffff";
}

function Toggle({ checked, onChange, accent, label, hint }: { checked: boolean; onChange: (v: boolean) => void; accent: string; label: string; hint?: string }) {
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "flex-start", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "12px 14px", marginTop: 12 }}>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
        style={{ flexShrink: 0, width: 46, height: 26, borderRadius: 999, border: "none", padding: 3, cursor: "pointer", background: checked ? accent : "#cbd5e1", transition: "background .15s" }}>
        <span style={{ display: "block", width: 20, height: 20, borderRadius: "50%", background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,.3)", transform: checked ? "translateX(20px)" : "translateX(0)", transition: "transform .15s" }} />
      </button>
      <span style={{ fontSize: 14 }}>
        <strong>{label}</strong>
        {hint && <span style={{ display: "block", color: "#64748b", fontSize: 12, marginTop: 2 }}>{hint}</span>}
      </span>
    </div>
  );
}

export default function App() {
  const [url, setUrl] = useState(DEFAULT_URL);
  const [savedUrl, setSavedUrl] = useState("");
  const [openDirectly, setOpenDirectly] = useState(false);
  const [checkUpdates, setCheckUpdates] = useState(false);
  const [showMenuBar, setShowMenuBar] = useState(true);
  const [autoSubmitVoice, setAutoSubmitVoice] = useState(true);
  const [autoSubmitPauseSec, setAutoSubmitPauseSec] = useState(10);
  const [voiceOnly, setVoiceOnly] = useState(true);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [showTtsControls, setShowTtsControls] = useState(true);
  const [accent, setAccent] = useState(DEFAULT_ACCENT);
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [serverLogo, setServerLogo] = useState<string | null>(null);
  const [updateFeedUrl, setUpdateFeedUrl] = useState("https://fcai.firstclassemployment.com/api/desktop-updates");
  const [appVersion, setAppVersion] = useState("");
  const [updState, setUpdState] = useState<"idle" | "checking" | "available" | "downloading" | "downloaded" | "uptodate" | "error">("idle");
  const [updVersion, setUpdVersion] = useState("");
  const [updProgress, setUpdProgress] = useState(0);
  const [updMsg, setUpdMsg] = useState("");
  const [logPath, setLogPath] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const bridge = typeof window !== "undefined" ? window.fcaiDesktop : undefined;

  function applyConfig(c: any) {
    if (c?.serverUrl) { setUrl(c.serverUrl); setSavedUrl(c.serverUrl); }
    setOpenDirectly(c?.openDirectly === true);
    setCheckUpdates(c?.checkUpdates === true);
    if (typeof c?.showMenuBar === "boolean") setShowMenuBar(c.showMenuBar);
    if (typeof c?.autoSubmitVoice === "boolean") setAutoSubmitVoice(c.autoSubmitVoice);
    if (typeof c?.autoSubmitPauseSec === "number") setAutoSubmitPauseSec(Math.min(30, Math.max(3, c.autoSubmitPauseSec)));
    if (typeof c?.voiceOnly === "boolean") setVoiceOnly(c.voiceOnly);
    if (typeof c?.ttsEnabled === "boolean") setTtsEnabled(c.ttsEnabled);
    if (typeof c?.showTtsControls === "boolean") setShowTtsControls(c.showTtsControls);
    if (typeof c?.accentColor === "string" && /^#[0-9a-fA-F]{6}$/.test(c.accentColor)) setAccent(c.accentColor);
    if ("logoDataUrl" in c) setLogoDataUrl(c.logoDataUrl || null);
    if (c?.logPath) setLogPath(c.logPath);
    if (typeof c?.updateFeedUrl === "string" && c.updateFeedUrl) setUpdateFeedUrl(c.updateFeedUrl);
    if (typeof c?.appVersion === "string" && c.appVersion) setAppVersion(c.appVersion);
  }

  useEffect(() => {
    bridge?.getConfig().then(applyConfig).catch(() => null);
    // Also fetch the central (server) branding logo so startup shows the uploaded company logo, not the FCE tile.
    bridge?.getServerLogo().then((r) => { if (r?.logoDataUrl) setServerLogo(r.logoDataUrl); }).catch(() => null);
    const unsub = bridge?.onUpdateEvent?.((e: any) => {
      if (e?.type === "available") { setUpdState("available"); setUpdVersion(String(e.version || "")); setUpdMsg(`Version ${e.version} is available.`); }
      if (e?.type === "not-available") { setUpdState((s) => (s === "checking" ? "uptodate" : s)); }
      if (e?.type === "progress") { setUpdState("downloading"); setUpdProgress(Math.round(e.percent || 0)); }
      if (e?.type === "downloaded") { setUpdState("downloaded"); setUpdVersion(String(e.version || updVersion)); setUpdMsg(`Version ${e.version || ""} downloaded — click Install to restart and update.`); }
      if (e?.type === "error") { setUpdState("error"); setUpdMsg(String(e.message || "Update error (see log folder).")); }
    });
    return () => { try { unsub?.(); } catch { /* noop */ } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function persist(): Promise<boolean> {
    const saved = await bridge?.saveConfig({ serverUrl: url.trim(), openDirectly, checkUpdates, accentColor: accent, showMenuBar, updateFeedUrl: updateFeedUrl.trim(), autoSubmitVoice, autoSubmitPauseSec, voiceOnly, ttsEnabled, showTtsControls });
    if (saved && !saved.ok) { setErr(saved.error || "Could not save settings."); return false; }
    if (saved) applyConfig(saved);
    return true;
  }

  async function check() {
    setChecking(true); setErr(""); setMsg("");
    try {
      const r = await bridge?.checkServer(url.trim());
      if (r?.ok) setMsg(`Connected ✓ — FCAI AI provider: ${r.provider || "unknown"} (HTTP ${r.status}).`);
      else if (r?.status === 404) setErr(`Server reached, but FCAI is not deployed at this URL (404 on /api/ai/health). The subdomain may exist but still points to your existing website/hosting, not the FCAI server. For local testing use http://localhost:3000 (with the FCAI server running on this PC). For production, deploy FCAI to fcai.firstclassemployment.com first, then test again.`);
      else setErr(`Could not reach the server (${r?.error || `HTTP ${r?.status || "?"}`}). Make sure the central FCAI web app is running at this URL and try again. Local testing: http://localhost:3000.`);
    } catch (e: any) { setErr(String(e?.message || e)); }
    setChecking(false);
  }

  async function save(openAfter: boolean) {
    setErr(""); setMsg(""); setBusy(true);
    try {
      if (!(await persist())) { setBusy(false); return; }
      setMsg(openAfter ? "Settings saved — opening FCAI…" : "Settings saved ✓");
      if (openAfter) await bridge?.openApp();
    } catch (e: any) { setErr(String(e?.message || e)); }
    setBusy(false);
  }

  async function refresh() {
    setErr(""); setMsg("");
    try {
      if (!(await persist())) return; // save current customisations first so Refresh keeps them
      setMsg("Refreshing…");
      await bridge?.refreshApp();
    } catch (e: any) { setErr(String(e?.message || e)); }
  }

  async function uploadLogo() {
    setErr(""); setMsg("");
    try {
      const r = await bridge?.chooseLogo();
      if (r?.canceled) return;
      if (!r?.ok) { setErr(r?.error || "Could not save logo."); return; }
      setLogoDataUrl(r.logoDataUrl || null);
      const synced = await bridge?.syncLogoToServer().catch(() => null);
      setMsg(synced?.ok
        ? "Custom logo uploaded ✓ — applied on this computer AND synced to the FCAI server (sidebar/login/reports on all devices)."
        : "Custom logo uploaded ✓ — applied on this computer (window icon + this screen). To show it in the FCAI web sidebar for everyone, sign in to FCAI in this app and upload again, or upload it in FCAI → Settings → Branding Logo.");
    } catch (e: any) { setErr(String(e?.message || e)); }
  }

  async function removeLogo() {
    setErr(""); setMsg("");
    try {
      const r = await bridge?.clearLogo();
      if (!r?.ok) { setErr(r?.error || "Could not remove logo."); return; }
      setLogoDataUrl(null);
      setMsg("Custom logo removed — default FCAI logo restored ✓");
    } catch (e: any) { setErr(String(e?.message || e)); }
  }

  async function reset() {
    if (!confirm("Reset all desktop settings to defaults (https://fcai.firstclassemployment.com, gold accent, default logo)? Your FCAI web account is not affected.")) return;
    setErr(""); setMsg("");
    try {
      const restored = await bridge?.resetConfig();
      if (restored) applyConfig(restored);
      setMsg("Settings reset to defaults ✓");
    } catch (e: any) { setErr(String(e?.message || e)); }
  }

  async function checkForUpdates() {
    setUpdState("checking"); setUpdMsg("Checking for updates…"); setUpdProgress(0);
    // Persist the feed URL first so the check uses exactly what's on screen.
    await persist().catch(() => null);
    try {
      const r = await bridge?.checkForUpdates();
      if (!r) { setUpdState("error"); setUpdMsg("Updater unavailable in this preview."); return; }
      if (r.currentVersion) setAppVersion(r.currentVersion);
      if (!r.ok) { setUpdState("error"); setUpdMsg(r.error || "Update check failed."); return; }
      if (r.updateAvailable) { setUpdState("available"); setUpdVersion(r.version || ""); setUpdMsg(`Version ${r.version} is available — click Install update (single click, no uninstall).`); }
      else { setUpdState("uptodate"); setUpdMsg(`You're up to date (v${r.currentVersion}).`); }
    } catch (e: any) { setUpdState("error"); setUpdMsg(String(e?.message || e)); }
  }

  async function installUpdate() {
    setUpdState("downloading"); setUpdProgress(0); setUpdMsg("Downloading update…");
    try {
      const r = await bridge?.installUpdate();
      if (r && !r.ok) { setUpdState("error"); setUpdMsg(r.error || "Download failed."); }
      // On success the app restarts itself into the new version (quitAndInstall).
    } catch (e: any) { setUpdState("error"); setUpdMsg(String(e?.message || e)); }
  }

  async function openLogFolder() {
    setErr("");
    try {
      const r = await bridge?.openLogFolder();
      if (r && !r.ok) setErr(`Could not open log folder: ${r.error || "unknown error"}`);
    } catch (e: any) { setErr(String(e?.message || e)); }
  }

  const card: React.CSSProperties = {
    background: "linear-gradient(155deg, rgba(255,255,255,0.72), rgba(255,255,255,0.48) 55%, rgba(255,255,255,0.58))",
    backdropFilter: "blur(22px) saturate(170%)",
    WebkitBackdropFilter: "blur(22px) saturate(170%)",
    border: "1px solid rgba(255,255,255,0.6)",
    borderRadius: 20, padding: 26,
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.7), 0 22px 55px rgba(0,0,0,.35)",
  };
  const label: React.CSSProperties = { display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em", color: "#64748b", marginBottom: 6 };
  const input: React.CSSProperties = { width: "100%", padding: "10px 12px", border: "1px solid #cbd5e1", borderRadius: 8, fontSize: 14, boxSizing: "border-box" };
  const btnSecondary: React.CSSProperties = { padding: "10px 16px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", fontWeight: 700, cursor: "pointer" };
  const onAccent = textOn(accent);

  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: `linear-gradient(135deg, #0f2048 0%, #172e66 55%, ${accent}40 130%)` }}>
      <div style={{ width: "100%", maxWidth: 580 }}>
        <div style={{ textAlign: "center", color: "#fff", marginBottom: 18 }}>
          <img src={logoDataUrl || serverLogo || defaultLogo} alt="First Class Employment logo" style={{ width: 72, height: 72, margin: "0 auto 12px", borderRadius: 18, objectFit: "contain", background: "#fff", display: "block" }} />
          <h1 style={{ margin: 0, fontSize: 26 }}>FCAI – First Class AI</h1>
          <p style={{ margin: "6px 0 0", color: "#bfcdea", fontSize: 14 }}>Desktop Settings &amp; Customiser · First Class Employment (Private) Limited</p>
        </div>

        <section style={{ ...card, border: `2px solid ${accent}` }}>
          <h2 style={{ marginTop: 0, color: "#1e3a8a" }}>⬇ Software update — one click</h2>
          <p style={{ color: "#475569", fontSize: 14, marginTop: 0 }}>
            Current version: <strong>{appVersion || "—"}</strong>. No manual uploads: press <strong>Update now</strong> —
            the app checks the FCAI server, downloads the latest version, installs it and restarts by itself.
          </p>
          {updMsg && <div style={{ background: updState === "error" ? "#fef2f2" : "#ecfdf5", border: `1px solid ${updState === "error" ? "#fecaca" : "#a7f3d0"}`, color: updState === "error" ? "#991b1b" : "#065f46", borderRadius: 8, padding: "10px 12px", fontSize: 14, marginTop: 12 }}>{updMsg}</div>}
          {updState === "downloading" && (
            <div style={{ height: 12, borderRadius: 999, background: "#e2e8f0", overflow: "hidden", marginTop: 12 }}>
              <div style={{ height: "100%", width: `${updProgress}%`, background: accent, transition: "width .2s" }} />
            </div>
          )}
          <button type="button" disabled={!bridge || updState === "checking" || updState === "downloading"}
            onClick={async () => { await checkForUpdates(); }}
            style={{ marginTop: 14, width: "100%", padding: "14px 18px", borderRadius: 10, border: "none", background: accent, color: onAccent, fontWeight: 900, fontSize: 16, cursor: "pointer" }}>
            {updState === "checking" ? "Checking for updates…" : updState === "downloading" ? `Downloading & installing… ${updProgress}%` : updState === "available" ? `⬇ Install update v${updVersion || ""} now (single click)` : updState === "downloaded" ? "Restart & finish update" : "⬇ Check & update now (single click)"}
          </button>
          <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 8 }}>If an update is found it downloads immediately after checking — you don’t need any other step. Your settings and logo stay on this PC.</p>
        </section>

        <section style={{ ...card, marginTop: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <h2 style={{ margin: 0, color: "#1e3a8a" }}>⚙️ Connection settings</h2>
            <button type="button" onClick={refresh} disabled={!bridge} title="Save current customisations, then reload this screen" style={{ ...btnSecondary, padding: "7px 12px", fontSize: 13 }}>↻ Refresh</button>
          </div>
          <p style={{ color: "#5b6b82", fontSize: 14, lineHeight: 1.55 }}>
            Customise how this desktop app connects to the central FCAI server. Settings are saved on this computer only;
            staff sign-in and all data remain on the central server.
          </p>

          <label style={{ display: "block", marginTop: 14 }}>
            <span style={label}>Central FCAI server URL</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://fcai.firstclassemployment.com" style={input} />
          </label>
          {savedUrl && <p style={{ fontSize: 12, color: "#64748b", marginTop: 6 }}>Saved server: <code>{savedUrl}</code></p>}

          <Toggle checked={openDirectly} onChange={setOpenDirectly} accent={accent} label="Open FCAI directly on startup"
            hint="On: the app opens the FCAI web system immediately. Off (default): this Settings screen opens first. Return here any time with Ctrl + , or the FCAI menu." />
          <Toggle checked={checkUpdates} onChange={setCheckUpdates} accent={accent} label="Check for desktop app updates on startup"
            hint="Only takes effect if your IT administrator has configured an update feed in this build." />
          <Toggle checked={showMenuBar} onChange={setShowMenuBar} accent={accent} label="Show menu bar (toggle bar)"
            hint="Shows the FCAI / Edit / View menu at the top of the window. Turn off for a full-screen look; press Alt to reveal it, or use Ctrl + , for Settings." />
          <Toggle checked={autoSubmitVoice} onChange={setAutoSubmitVoice} accent={accent} label="Auto-submit voice answers in interviews (default ON)"
            hint="On this PC: when an applicant finishes speaking (pause), Sarah recognises the answer and moves to the next question automatically — no Submit tap needed. Turn off to always require the manual Submit button. FCAI Settings (web) has the same dashboard default." />
          <div style={{ padding: "12px 0", borderBottom: "1px solid #e2e8f0" }}>
            <label style={{ display: "block", fontSize: 14, fontWeight: 700, color: "#1e293b", marginBottom: 4 }}>Voice pause before auto-send (seconds, default 10)</label>
            <input type="number" min={3} max={30} value={autoSubmitPauseSec} onChange={e => setAutoSubmitPauseSec(Math.min(30, Math.max(3, Number(e.target.value) || 10)))} style={{ ...input, maxWidth: 140 }} />
            <div style={{ fontSize: 12, color: "#64748b", marginTop: 6 }}>On this PC: Sarah waits for this full silence gap — every word resets it, so she never jumps in mid-answer (applicants can pause 8–10 seconds between words while thinking). FCAI Settings (web) has the same dashboard default.</div>
          </div>
          <Toggle checked={voiceOnly} onChange={setVoiceOnly} accent={accent} label="Voice-only interviews — hide text answer box (default ON)"
            hint="On this PC: the applicant screen hides the typed answer box and the “Answer by voice” button — Sarah speaks, the mic opens automatically, and answers auto-send after the pause. The auto-send tick box is not shown (auto-send is the default). Turn off to show the text box and manual mic button again. Browsers without speech recognition always show the text box. FCAI Settings (web) has the same dashboard default." />
          <Toggle checked={ttsEnabled} onChange={setTtsEnabled} accent={accent} label="Sarah text-to-speech voice (default ON)"
            hint="Controls whether Sarah speaks questions aloud in the interview on this PC. Applicants can also mute locally during the interview." />
          <Toggle checked={showTtsControls} onChange={setShowTtsControls} accent={accent} label="Show text-to-speech controls (default ON)"
            hint="Shows the Voice on/off and “Stop Sarah” controls in the interview screen on this PC. Turn off to hide them (the voice setting above still applies)." />

          {msg && <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", color: "#065f46", borderRadius: 8, padding: "10px 12px", fontSize: 14, marginTop: 14 }}>{msg}</div>}
          {err && <div style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", borderRadius: 8, padding: "10px 12px", fontSize: 14, marginTop: 14 }}>{err}</div>}
          {!bridge && <div style={{ background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", borderRadius: 8, padding: "10px 12px", fontSize: 13, marginTop: 14 }}>Browser preview — desktop bridge unavailable. In the installed app these settings are saved on this computer.</div>}

          <div style={{ display: "flex", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
            <button onClick={check} disabled={checking || busy || !bridge} style={btnSecondary}>{checking ? "Checking…" : "Test connection"}</button>
            <button onClick={() => save(false)} disabled={busy || !bridge} style={btnSecondary}>{busy ? "Saving…" : "Save settings"}</button>
            <button onClick={() => save(true)} disabled={busy || !bridge}
              style={{ padding: "10px 18px", borderRadius: 8, border: "none", background: accent, color: onAccent, fontWeight: 800, cursor: "pointer", flex: 1 }}>
              Save &amp; open FCAI
            </button>
            <button onClick={async () => { setErr(""); setMsg(""); try { const r = await bridge?.signOut(); if (r?.ok) setMsg("Signed out of FCAI on this PC — your session and stored web data were cleared. Sign in again from FCAI when needed."); else setErr(`Sign out failed: ${r?.error || "unknown error"}`); } catch (e: any) { setErr(`Sign out failed: ${e?.message || e}`); } }} disabled={!bridge}
              style={{ padding: "10px 18px", borderRadius: 8, border: "none", background: "#dc2626", color: "#fff", fontWeight: 800, cursor: "pointer" }}>
              ⏻ Sign out of FCAI
            </button>
          </div>
        </section>

        <section style={{ ...card, marginTop: 16 }}>
          <h2 style={{ marginTop: 0, color: "#1e3a8a" }}>🎨 Customise appearance</h2>
          <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
            <div style={{ textAlign: "center" }}>
              <img src={logoDataUrl || serverLogo || defaultLogo} alt="Your uploaded logo" style={{ width: 88, height: 88, borderRadius: 14, objectFit: "contain", background: "#f8fafc", border: "1px solid #e2e8f0" }} />
              <p style={{ fontSize: 11, color: "#94a3b8", marginTop: 6 }}>{logoDataUrl ? "Your custom logo (this PC)" : serverLogo ? "Logo from FCAI server" : "Default FCAI logo"}</p>
            </div>
            <div style={{ flex: 1, minWidth: 220 }}>
              <p style={{ margin: "0 0 8px", fontSize: 13, color: "#475569" }}>Upload your company logo (PNG, JPG, SVG or WebP, max 5 MB). It replaces the header tile here and the app window/taskbar icon on this computer.</p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" onClick={uploadLogo} disabled={!bridge} style={btnSecondary}>🖼️ Upload logo</button>
                <button type="button" onClick={removeLogo} disabled={!bridge || !logoDataUrl} style={btnSecondary}>Remove logo</button>
              </div>
              <label style={{ display: "block", marginTop: 16 }}>
                <span style={label}>Accent colour</span>
                <span style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} style={{ width: 52, height: 40, border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff", cursor: "pointer" }} />
                  <input value={accent} onChange={(e) => { const v = e.target.value; setAccent(v); }} style={{ ...input, width: 130 }} aria-label="Accent colour hex" />
                  <span style={{ display: "flex", gap: 6 }}>
                    {PRESETS.map((c) => (
                      <button key={c} type="button" title={c} onClick={() => setAccent(c)}
                        style={{ width: 28, height: 28, borderRadius: "50%", background: c, border: accent.toLowerCase() === c ? "3px solid #0f2048" : "2px solid #e2e8f0", cursor: "pointer" }} />
                    ))}
                  </span>
                </span>
              </label>
              <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 8 }}>First Class gold is the default (#c9a227). Colour applies to this Settings screen branding and buttons on this computer; the FCAI web system keeps its own First Class Employment branding.</p>
            </div>
          </div>
        </section>

        <section style={{ ...card, marginTop: 16 }}>
          <h2 style={{ marginTop: 0, color: "#1e3a8a" }}>🔄 Desktop updates (single-click)</h2>
          <p style={{ color: "#64748b", fontSize: 13, marginTop: 0 }}>
            Current version: <strong>{appVersion || "—"}</strong>. Updates are served by FCAI itself — no uninstall/reinstall needed:
            press <strong>Check for updates</strong>, then <strong>Install update</strong> and the app restarts into the new version.
          </p>
          <label style={{ display: "block", marginTop: 10 }}>
            <span style={label}>Update feed URL</span>
            <input value={updateFeedUrl} onChange={(e) => setUpdateFeedUrl(e.target.value)} placeholder="https://fcai.firstclassemployment.com/api/desktop-updates" style={input} />
          </label>
          <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 6 }}>Local testing: use <code>http://localhost:3000/api/desktop-updates</code> while the FCAI server runs on this PC. Save settings to apply a changed feed.</p>
          {updMsg && <div style={{ background: updState === "error" ? "#fef2f2" : "#ecfdf5", border: `1px solid ${updState === "error" ? "#fecaca" : "#a7f3d0"}`, color: updState === "error" ? "#991b1b" : "#065f46", borderRadius: 8, padding: "10px 12px", fontSize: 14, marginTop: 12 }}>{updMsg}</div>}
          {updState === "downloading" && (
            <div style={{ height: 12, borderRadius: 999, background: "#e2e8f0", overflow: "hidden", marginTop: 12 }}>
              <div style={{ height: "100%", width: `${updProgress}%`, background: accent, transition: "width .2s" }} />
            </div>
          )}
          <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
            <button type="button" onClick={checkForUpdates} disabled={!bridge || updState === "checking" || updState === "downloading"} style={btnSecondary}>
              {updState === "checking" ? "Checking…" : "Check for updates"}
            </button>
            <button type="button" onClick={installUpdate} disabled={!bridge || (updState !== "available" && updState !== "downloaded")}
              style={{ padding: "10px 18px", borderRadius: 8, border: "none", background: accent, color: onAccent, fontWeight: 800, cursor: "pointer", flex: 1 }}>
              {updState === "downloading" ? `Installing… ${updProgress}%` : updState === "downloaded" ? "Restart & install update" : updVersion ? `Install update v${updVersion} (single click)` : "Install update"}
            </button>
          </div>
          <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 10 }}>Tip: after publishing a new desktop build on the server, staff just open Settings → Check for updates → Install update here.</p>
        </section>

        <section style={{ ...card, marginTop: 16, paddingTop: 20, paddingBottom: 20 }}>
          <h3 style={{ margin: "0 0 8px", color: "#1e3a8a", fontSize: 16 }}>Diagnostics &amp; reset</h3>
          <p style={{ color: "#64748b", fontSize: 13, margin: "0 0 10px", wordBreak: "break-all" }}>
            Diagnostic log: <code>{logPath || "(available in the installed app)"}</code>
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button onClick={openLogFolder} disabled={!bridge} style={btnSecondary}>Open log folder</button>
            <button onClick={reset} disabled={!bridge}
              style={{ padding: "10px 16px", borderRadius: 8, border: "1px solid #fecaca", background: "#fff", color: "#b91c1c", fontWeight: 700, cursor: "pointer" }}>
              Reset to default settings
            </button>
          </div>
          <p style={{ color: "#94a3b8", fontSize: 12, marginTop: 12 }}>
            Tip: inside FCAI, press <strong>Ctrl + ,</strong> (or FCAI → Settings in the app menu) to come back here any time. Use <strong>↻ Refresh</strong> above to save and reload this screen. Use HTTPS for the server URL in production.
          </p>
        </section>

        <p style={{ textAlign: "center", color: "#8fa3c8", fontSize: 12, marginTop: 14 }}>FCAI-Setup · First Class Employment (Private) Limited</p>
      </div>
    </main>
  );
}
