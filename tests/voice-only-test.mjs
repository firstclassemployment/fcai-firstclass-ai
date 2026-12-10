// Voice-only mode setting: dashboard toggle propagates to the applicant portal via /start
// (portal hides text box + mic button + auto-send tick when true; restored after test).
const BASE = process.env.BASE || "http://localhost:3000";
const EMAIL = process.env.ADMIN_EMAIL || "admin@firstclassemployment.com";
const PW = process.env.ADMIN_PW || "Admin@123";
let cookie = "";
async function req(path, { method = "GET", body } = {}) {
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: res.status, j: await res.json().catch(() => ({})) };
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n} ${x}`); };

const login = await req("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PW } });
check("login", login.status === 200);

const before = await req("/api/settings");
const origInterview = before.j.data?.settings?.interview || {};
check("settings readable", before.status === 200, `keys=${Object.keys(origInterview).join(",")}`);

const stamp = Date.now();
const app = await req("/api/applicants", { method: "POST", body: { fullName: "Voice Only Temp", passportNumber: `V${stamp}`.slice(0, 9), applyingPosition: "Welder" } });
const applicantId = app.j.data?.id;
const iv = await req("/api/interviews", { method: "POST", body: { applicantId, type: "EMBASSY_MOCK", mode: "ASSESSMENT" } });
const reference = iv.j.data?.reference;
const token = String(iv.j.data?.link || "").split("token=")[1] || "";
check("temp interview created", iv.status === 201 && !!token);

async function voiceOnlyViaStart() {
  const s = await req(`/api/applicant/${reference}/start`, { method: "POST", body: { token } });
  return s.j.data?.interviewSettings?.voiceOnly;
}

// Default (setting absent or true): voice-only defaults ON in the start payload
const dflt = await voiceOnlyViaStart();
check("start defaults/serves voiceOnly=true when enabled", dflt === true, `voiceOnly=${dflt}`);

// Explicit OFF: text box mode returns
const putOff = await req("/api/settings", { method: "PUT", body: { interview: { ...origInterview, voiceOnly: false } } });
check("dashboard voiceOnly=false saved", putOff.status === 200, `status=${putOff.status}`);
const off = await voiceOnlyViaStart();
check("start serves voiceOnly=false (text box visible)", off === false, `voiceOnly=${off}`);

// Back ON explicitly
await req("/api/settings", { method: "PUT", body: { interview: { ...origInterview, voiceOnly: true } } });
const on = await voiceOnlyViaStart();
check("start serves voiceOnly=true (text box hidden)", on === true, `voiceOnly=${on}`);

// Restore original settings exactly
await req("/api/settings", { method: "PUT", body: { interview: origInterview } });
await req(`/api/interviews/${iv.j.data?.id || iv.j.data?.interview?.id}`, { method: "DELETE" });
await req(`/api/applicants/${applicantId}`, { method: "DELETE" });

console.log(`\nVOICE-ONLY TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
