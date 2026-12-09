import { useEffect, useState } from "react";

const DEFAULT_URL = "https://firstclassemployment.com";

export default function App() {
  const [url, setUrl] = useState(DEFAULT_URL);
  const [savedUrl, setSavedUrl] = useState("");
  const [openDirectly, setOpenDirectly] = useState(false);
  const [checkUpdates, setCheckUpdates] = useState(false);
  const [logPath, setLogPath] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const bridge = typeof window !== "undefined" ? window.fcaiDesktop : undefined;

  function applyConfig(c: { serverUrl?: string; openDirectly?: boolean; checkUpdates?: boolean; logPath?: string }) {
    if (c?.serverUrl) { setUrl(c.serverUrl); setSavedUrl(c.serverUrl); }
    setOpenDirectly(c?.openDirectly === true);
    setCheckUpdates(c?.checkUpdates === true);
    if (c?.logPath) setLogPath(c.logPath);
  }

  useEffect(() => {
    bridge?.getConfig().then(applyConfig).catch(() => null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function check() {
    setChecking(true); setErr(""); setMsg("");
    try {
      const r = await bridge?.checkServer(url.trim());
      if (r?.ok) setMsg(`Connected ✓ — FCAI AI provider: ${r.provider || "unknown"} (HTTP ${r.status}).`);
      else setErr(`Could not reach the server (${r?.error || `HTTP ${r?.status || "?"}`}). Make sure the central FCAI web app is running at this URL and try again.`);
    } catch (e: any) { setErr(String(e?.message || e)); }
    setChecking(false);
  }

  async function save(openAfter: boolean) {
    setErr(""); setMsg(""); setBusy(true);
    try {
      const saved = await bridge?.saveConfig({ serverUrl: url.trim(), openDirectly, checkUpdates });
      if (saved && !saved.ok) { setErr(saved.error || "Could not save settings."); setBusy(false); return; }
      if (saved) applyConfig(saved);
      setMsg(openAfter ? "Settings saved — opening FCAI…" : "Settings saved ✓");
      if (openAfter) await bridge?.openApp();
    } catch (e: any) { setErr(String(e?.message || e)); }
    setBusy(false);
  }

  async function reset() {
    if (!confirm("Reset all desktop settings to defaults (https://firstclassemployment.com)? Your FCAI web account is not affected.")) return;
    setErr(""); setMsg("");
    try {
      const restored = await bridge?.resetConfig();
      if (restored) applyConfig(restored);
      setMsg("Settings reset to defaults ✓");
    } catch (e: any) { setErr(String(e?.message || e)); }
  }

  async function openLogFolder() {
    setErr("");
    try {
      const r = await bridge?.openLogFolder();
      if (r && !r.ok) setErr(`Could not open log folder: ${r.error || "unknown error"}`);
    } catch (e: any) { setErr(String(e?.message || e)); }
  }

  const card: React.CSSProperties = { background: "#fff", borderRadius: 16, padding: 26, boxShadow: "0 18px 50px rgba(0,0,0,.35)" };
  const label: React.CSSProperties = { display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em", color: "#64748b", marginBottom: 6 };
  const input: React.CSSProperties = { width: "100%", padding: "10px 12px", border: "1px solid #cbd5e1", borderRadius: 8, fontSize: 14, boxSizing: "border-box" };
  const btnSecondary: React.CSSProperties = { padding: "10px 16px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", fontWeight: 700, cursor: "pointer" };
  const toggleRow: React.CSSProperties = { display: "flex", gap: 10, alignItems: "flex-start", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "12px 14px", marginTop: 12, cursor: "pointer" };

  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ width: "100%", maxWidth: 580 }}>
        <div style={{ textAlign: "center", color: "#fff", marginBottom: 18 }}>
          <div style={{ width: 72, height: 72, margin: "0 auto 12px", borderRadius: 18, background: "#c9a227", color: "#0f2048", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 900 }}>FCE</div>
          <h1 style={{ margin: 0, fontSize: 26 }}>FCAI – First Class AI</h1>
          <p style={{ margin: "6px 0 0", color: "#bfcdea", fontSize: 14 }}>Desktop Settings · First Class Employment (Private) Limited, Sri Lanka</p>
        </div>

        <section style={card}>
          <h2 style={{ marginTop: 0, color: "#1e3a8a" }}>⚙️ Connection settings</h2>
          <p style={{ color: "#5b6b82", fontSize: 14, lineHeight: 1.55, marginTop: 0 }}>
            Customise how this desktop app connects to the central FCAI server. Settings are saved on this computer only;
            staff sign-in and all data remain on the central server.
          </p>

          <label style={{ display: "block", marginTop: 14 }}>
            <span style={label}>Central FCAI server URL</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://firstclassemployment.com" style={input} />
          </label>
          {savedUrl && <p style={{ fontSize: 12, color: "#64748b", marginTop: 6 }}>Saved server: <code>{savedUrl}</code></p>}

          <label style={toggleRow}>
            <input type="checkbox" checked={openDirectly} onChange={(e) => setOpenDirectly(e.target.checked)} style={{ marginTop: 3, width: 16, height: 16 }} />
            <span style={{ fontSize: 14 }}>
              <strong>Open FCAI directly on startup</strong>
              <span style={{ display: "block", color: "#64748b", fontSize: 12, marginTop: 2 }}>
                On: the app opens the FCAI web system immediately. Off (default): this Settings screen opens first.
                You can return here any time with <strong>Ctrl + ,</strong> or the FCAI menu.
              </span>
            </span>
          </label>

          <label style={toggleRow}>
            <input type="checkbox" checked={checkUpdates} onChange={(e) => setCheckUpdates(e.target.checked)} style={{ marginTop: 3, width: 16, height: 16 }} />
            <span style={{ fontSize: 14 }}>
              <strong>Check for desktop app updates on startup</strong>
              <span style={{ display: "block", color: "#64748b", fontSize: 12, marginTop: 2 }}>
                Only takes effect if your IT administrator has configured an update feed in this build.
              </span>
            </span>
          </label>

          {msg && <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", color: "#065f46", borderRadius: 8, padding: "10px 12px", fontSize: 14, marginTop: 14 }}>{msg}</div>}
          {err && <div style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", borderRadius: 8, padding: "10px 12px", fontSize: 14, marginTop: 14 }}>{err}</div>}
          {!bridge && <div style={{ background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", borderRadius: 8, padding: "10px 12px", fontSize: 13, marginTop: 14 }}>Browser preview — desktop bridge unavailable. In the installed app these settings are saved on this computer.</div>}

          <div style={{ display: "flex", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
            <button onClick={check} disabled={checking || busy || !bridge} style={btnSecondary}>{checking ? "Checking…" : "Test connection"}</button>
            <button onClick={() => save(false)} disabled={busy || !bridge} style={btnSecondary}>{busy ? "Saving…" : "Save settings"}</button>
            <button onClick={() => save(true)} disabled={busy || !bridge}
              style={{ padding: "10px 18px", borderRadius: 8, border: "none", background: "#1d4ed8", color: "#fff", fontWeight: 800, cursor: "pointer", flex: 1 }}>
              Save &amp; open FCAI
            </button>
          </div>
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
            Tip: inside FCAI, press <strong>Ctrl + ,</strong> (or FCAI → Settings in the app menu) to come back here any time.
            Use HTTPS for the server URL in production.
          </p>
        </section>

        <p style={{ textAlign: "center", color: "#8fa3c8", fontSize: 12, marginTop: 14 }}>FCAI-Setup · First Class Employment (Private) Limited</p>
      </div>
    </main>
  );
}
