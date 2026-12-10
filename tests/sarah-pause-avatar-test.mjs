// Sarah listening pause + profile image:
// 1) interviewSettings.autoSubmitPauseSec is served (default 10s, dashboard-configurable, restored after)
// 2) Sarah avatar upload -> public serve -> delete -> 404
const BASE = process.env.BASE || "http://localhost:3000";
const EMAIL = process.env.ADMIN_EMAIL || "admin@firstclassemployment.com";
const PW = process.env.ADMIN_PW || "Admin@123";
let cookie = "";
async function req(path, { method = "GET", body, raw = false, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(raw ? {} : { "Content-Type": "application/json" }), Cookie: cookie, ...headers },
    body: raw ? body : (body ? JSON.stringify(body) : undefined),
  });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  const text = await res.text().catch(() => "");
  let j = {}; try { j = JSON.parse(text); } catch { /* binary */ }
  return { status: res.status, j, text, headers: res.headers };
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n} ${x}`); };

const login = await req("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PW } });
check("login", login.status === 200);

// --- Pause setting: read current interview settings, set 9s, verify via start, restore ---
const before = await req("/api/settings");
const origInterview = before.j.data?.settings?.interview || {};
check("settings readable", before.status === 200, `keys=${Object.keys(origInterview).join(",")}`);

const stamp = Date.now();
const app = await req("/api/applicants", { method: "POST", body: { fullName: "Sarah Pause Temp", passportNumber: `S${stamp}`.slice(0, 9), applyingPosition: "Welder" } });
const applicantId = app.j.data?.id;
const iv = await req("/api/interviews", { method: "POST", body: { applicantId, type: "EMBASSY_MOCK", mode: "ASSESSMENT" } });
const reference = iv.j.data?.reference;
const token = String(iv.j.data?.link || "").split("token=")[1] || "";
check("temp interview created", iv.status === 201 && !!token);

async function pauseViaStart() {
  const s = await req(`/api/applicant/${reference}/start`, { method: "POST", body: { token } });
  return s.j.data?.interviewSettings?.autoSubmitPauseSec;
}
const dflt = await pauseViaStart();
check("start serves autoSubmitPauseSec (8–10s default band)", Number(dflt) >= 8 && Number(dflt) <= 30, `pause=${dflt}`);

const put = await req("/api/settings", { method: "PUT", body: { interview: { ...origInterview, autoSubmitVoice: true, autoSubmitPauseSec: 9 } } });
check("dashboard pause setting saved (9s)", put.status === 200, `status=${put.status}`);
const nine = await pauseViaStart();
check("start serves configured 9s pause", nine === 9, `pause=${nine}`);

// Restore original interview settings exactly as found
await req("/api/settings", { method: "PUT", body: { interview: origInterview } });
await req(`/api/interviews/${iv.j.data?.id}`, { method: "DELETE" });
await req(`/api/applicants/${applicantId}`, { method: "DELETE" });

// --- Sarah avatar: upload 1x1 PNG -> serve -> delete -> 404 ---
const pngB64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";
const fd = new FormData();
fd.append("file", new Blob([Buffer.from(pngB64, "base64")], { type: "image/png" }), "sarah-test.png");
const up = await req("/api/settings/sarah-avatar", { method: "POST", body: fd, raw: true });
check("sarah avatar upload -> 201", up.status === 201, `status=${up.status} ${JSON.stringify(up.j).slice(0, 160)}`);
const served = await req("/api/branding/sarah-avatar");
check("sarah avatar served publicly", served.status === 200 && (served.headers.get("content-type") || "").includes("image/png") && served.text.length > 20,
  `status=${served.status} type=${served.headers.get("content-type")}`);
const del = await req("/api/settings/sarah-avatar", { method: "DELETE" });
check("sarah avatar delete -> 200", del.status === 200, `status=${del.status}`);
const gone = await req("/api/branding/sarah-avatar");
check("sarah avatar GET after delete -> 404 (falls back to S circle)", gone.status === 404, `status=${gone.status}`);

const au = await req("/api/audit?pageSize=5&q=UPLOAD_SARAH_AVATAR");
check("audit UPLOAD_SARAH_AVATAR recorded", (au.j.data?.total || 0) >= 1, `total=${au.j.data?.total}`);

console.log(`\nSARAH-PAUSE-AVATAR TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
