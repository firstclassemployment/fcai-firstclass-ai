import { useEffect, useState } from "react";

export default function App() {
  const [url, setUrl] = useState("https://firstclassemployment.com");
  const [savedUrl, setSavedUrl] = useState("");
  const [logPath, setLogPath] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [checking, setChecking] = useState(false);
  const [opening, setOpening] = useState(false);
  const bridge = typeof window !== "undefined" ? window.fcaiDesktop : undefined;

  useEffect(() => {
    bridge?.getConfig().then((c) => {
      if (c?.serverUrl) { setUrl(c.serverUrl); setSavedUrl(c.serverUrl); }
      if (c?.logPath) setLogPath(c.logPath);
    }).catch(() => null);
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

  async function saveAndOpen() {
    setErr(""); setMsg(""); setOpening(true);
    try {
      const saved = await bridge?.saveConfig(url.trim());
      if (saved && !saved.ok) { setErr(saved.error || "Could not save the server URL."); setOpening(false); return; }
      if (saved?.serverUrl) setSavedUrl(saved.serverUrl);
      await bridge?.openApp();
    } catch (e: any) { setErr(String(e?.message || e)); }
    setOpening(false);
  }

  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ width: "100%", maxWidth: 560 }}>
        <div style={{ textAlign: "center", color: "#fff", marginBottom: 22 }}>
          <div style={{ width: 72, height: 72, margin: "0 auto 12px", borderRadius: 18, background: "#c9a227", color: "#0f2048", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 900 }}>FCE</div>
          <h1 style={{ margin: 0, fontSize: 26 }}>FCAI – First Class AI</h1>
          <p style={{ margin: "6px 0 0", color: "#bfcdea", fontSize: 14 }}>Windows desktop application · First Class Employment (Private) Limited, Sri Lanka</p>
        </div>

        <section style={{ background: "#fff", borderRadius: 16, padding: 26, boxShadow: "0 18px 50px rgba(0,0,0,.35)" }}>
          <h2 style={{ marginTop: 0, color: "#1e3a8a" }}>Connect to the FCAI central server</h2>
          <p style={{ color: "#5b6b82", fontSize: 14, lineHeight: 1.55 }}>
            This desktop app securely loads the central FCAI web application — dashboard, applicants, employers, jobs,
            interviews, question bank, AI evaluations, reports and settings — using your normal staff login.
            Data is never stored locally except this server address and a diagnostic log.
          </p>

          <label style={{ display: "block", marginTop: 16 }}>
            <span style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em", color: "#64748b", marginBottom: 6 }}>Central FCAI server URL</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://firstclassemployment.com"
              style={{ width: "100%", padding: "10px 12px", border: "1px solid #cbd5e1", borderRadius: 8, fontSize: 14, boxSizing: "border-box" }} />
          </label>
          {savedUrl && <p style={{ fontSize: 12, color: "#64748b" }}>Saved server: <code>{savedUrl}</code></p>}

          {msg && <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", color: "#065f46", borderRadius: 8, padding: "10px 12px", fontSize: 14, marginTop: 12 }}>{msg}</div>}
          {err && <div style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", borderRadius: 8, padding: "10px 12px", fontSize: 14, marginTop: 12 }}>{err}</div>}
          {!bridge && <div style={{ background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", borderRadius: 8, padding: "10px 12px", fontSize: 13, marginTop: 12 }}>You are viewing this page in a browser preview — desktop bridge unavailable. In the installed app this connects to the FCAI server.</div>}

          <div style={{ display: "flex", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
            <button onClick={check} disabled={checking || !bridge}
              style={{ padding: "10px 16px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", fontWeight: 700, cursor: "pointer" }}>
              {checking ? "Checking…" : "Test connection"}
            </button>
            <button onClick={saveAndOpen} disabled={opening || !bridge}
              style={{ padding: "10px 18px", borderRadius: 8, border: "none", background: "#1d4ed8", color: "#fff", fontWeight: 800, cursor: "pointer", flex: 1 }}>
              {opening ? "Opening…" : "Save & open FCAI"}
            </button>
          </div>

          <ul style={{ color: "#64748b", fontSize: 13, lineHeight: 1.6, marginTop: 18, paddingLeft: 18 }}>
            <li>Staff sign in with your FCAI account (roles & permissions apply exactly as on the web).</li>
            <li>Applicant interviews with Sarah run in the applicant portal link — staff create links in Interviews.</li>
            <li>Use HTTPS for the central URL in production. Automatic updates check only if an update source is configured by your IT administrator.</li>
          </ul>
          {logPath && <p style={{ fontSize: 11, color: "#94a3b8", wordBreak: "break-all" }}>Diagnostic log: {logPath}</p>}
        </section>
        <p style={{ textAlign: "center", color: "#8fa3c8", fontSize: 12, marginTop: 14 }}>FCAI-Setup · First Class Employment (Private) Limited</p>
      </div>
    </main>
  );
}
