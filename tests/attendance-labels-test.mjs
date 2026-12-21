// Attendance traffic-light labels are client-derived (lib/client.ts attendanceInfo);
// this test verifies the underlying interview states the labels map from, end-to-end
// via the public portal: awaiting -> in-progress -> attended (completed),
// cancelled-mid-way (started+answered, then cancelled via staff API).
const BASE = process.env.BASE || "http://localhost:3000";
const EMAIL = process.env.ADMIN_EMAIL || "admin@firstclassemployment.com";
const PW = process.env.ADMIN_PW || "Admin@123";
let cookie = "";
async function req(path, { method = "GET", body, useCookie = true } = {}) {
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(useCookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: res.status, j: await res.json().catch(() => ({})) };
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n} ${x}`); };

const login = await req("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PW } });
check("login", login.status === 200);

async function makeInterview(label) {
  const stamp = Date.now() + Math.floor(Math.random() * 1000);
  const app = await req("/api/applicants", { method: "POST", body: { fullName: label, passportNumber: `T${stamp}`.slice(0, 9), applyingPosition: "Welder" } });
  const iv = await req("/api/interviews/create", { method: "POST", body: { applicantId: app.j.data?.id, type: "EMBASSY_MOCK", mode: "ASSESSMENT" } });
  return { applicantId: app.j.data?.id, interviewId: iv.j.data?.id || iv.j.data?.interview?.id, reference: iv.j.data?.reference, token: String(iv.j.data?.link || "").split("token=")[1] || "" };
}
async function detail(id) { return (await req(`/api/interviews/${id}`)).j.data || {}; }
async function cleanup(x) {
  if (x.interviewId) await req(`/api/interviews/${x.interviewId}`, { method: "DELETE" });
  if (x.applicantId) await req(`/api/applicants/${x.applicantId}`, { method: "DELETE" });
}

// 1) Awaiting: fresh LINK_GENERATED interview
const a = await makeInterview("Attend Awaiting Temp");
let d = await detail(a.interviewId);
check("awaiting: LINK_GENERATED, not started", d.status === "LINK_GENERATED" && !d.startedAt, `status=${d.status} startedAt=${d.startedAt}`);
await cleanup(a);

// 2) Attended (completed) + in-progress midway
const b = await makeInterview("Attend Completed Temp");
await req(`/api/applicant/${b.reference}/start`, { method: "POST", body: { token: b.token }, useCookie: false });
d = await detail(b.interviewId);
check("in-progress: STARTED/IN_PROGRESS after portal start", ["STARTED", "IN_PROGRESS"].includes(d.status) && !!d.startedAt, `status=${d.status}`);
const ans = await req(`/api/applicant/${b.reference}/answer`, { method: "POST", body: { token: b.token, answer: "I have three years of welding experience in a manufacturing workshop." }, useCookie: false });
check("answer recorded", ans.status === 200, `status=${ans.status}`);
const comp = await req(`/api/applicant/${b.reference}/complete`, { method: "POST", body: { token: b.token }, useCookie: false });
d = await detail(b.interviewId);
check("attended: COMPLETED with completedAt + responses", d.status === "COMPLETED" && !!d.completedAt && (d.responses?.length || 0) >= 1, `status=${d.status} responses=${d.responses?.length}`);
await cleanup(b);

// 3) Cancelled mid-way: started + answered, then staff cancels
const c = await makeInterview("Attend Cancelled Temp");
await req(`/api/applicant/${c.reference}/start`, { method: "POST", body: { token: c.token }, useCookie: false });
await req(`/api/applicant/${c.reference}/answer`, { method: "POST", body: { token: c.token, answer: "My purpose is employment with the named employer." }, useCookie: false });
const cancel = await req(`/api/interviews/${c.interviewId}`, { method: "PUT", body: { status: "CANCELLED" } });
d = await detail(c.interviewId);
check("cancelled-midway: CANCELLED with startedAt + responses kept", cancel.status === 200 && d.status === "CANCELLED" && !!d.startedAt && (d.responses?.length || 0) >= 1, `status=${d.status} responses=${d.responses?.length}`);
await cleanup(c);

// 4) Not attended / skipped: scheduled in the past, never started
const stamp = Date.now();
const app4 = await req("/api/applicants", { method: "POST", body: { fullName: "Attend Skipped Temp", passportNumber: `T${stamp}`.slice(0, 9), applyingPosition: "Welder" } });
const past = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
const iv4 = await req("/api/interviews/create", { method: "POST", body: { applicantId: app4.j.data?.id, type: "EMBASSY_MOCK", mode: "ASSESSMENT", scheduledAt: past } });
const d4 = await detail(iv4.j.data?.id || iv4.j.data?.interview?.id);
check("not-attended basis: scheduled past, never started", !d4.startedAt && !!d4.scheduledAt, `status=${d4.status} startedAt=${d4.startedAt}`);
await req(`/api/interviews/${iv4.j.data?.id || iv4.j.data?.interview?.id}`, { method: "DELETE" });
await req(`/api/applicants/${app4.j.data?.id}`, { method: "DELETE" });

console.log(`\nATTENDANCE-LABELS TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
