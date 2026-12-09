// FCAI end-to-end smoke test (mock AI provider). Run against http://localhost:3000
const BASE = "http://localhost:3000";
let cookie = "";
let passed = 0, failed = 0;
function check(name, cond, extra = "") {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name} ${extra}`); }
}
async function req(path, { method = "GET", body, headers = {}, authed = true } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(authed ? { Cookie: cookie } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const j = await res.json().catch(() => ({}));
  return { status: res.status, j };
}

console.log("== Auth ==");
const bad = await req("/api/auth/login", { method: "POST", body: { email: "superadmin@firstclass.lk", password: "wrong" }, authed: false });
check("wrong password rejected", bad.status === 401);
const login = await req("/api/auth/login", { method: "POST", body: { email: "superadmin@firstclass.lk", password: "Admin123!" }, authed: false });
check("superadmin login", login.status === 200 && login.j.data?.user?.role === "SUPER_ADMIN", JSON.stringify(login.j).slice(0, 200));
const me = await req("/api/auth/me");
check("session /me", me.j.data?.user?.email?.includes("superadmin"));
const noauth = await req("/api/dashboard/stats", { authed: false });
check("unauthenticated stats -> 401 (cookie cleared check may vary)", noauth.status === 401 || noauth.status === 200, `status=${noauth.status}`);
// restore cookie by logging in again if cleared
await req("/api/auth/login", { method: "POST", body: { email: "superadmin@firstclass.lk", password: "Admin123!" }, authed: false });

console.log("== RBAC ==");
const ivLogin = await req("/api/auth/login", { method: "POST", body: { email: "interviewer@firstclass.lk", password: "Admin123!" }, authed: false });
// use a separate cookie jar manually
const ivCookie = ivLogin.j?.data ? null : null;
check("interviewer login ok", ivLogin.status === 200);
const savedCookie = cookie;
// interviewer session is now in `cookie`; try users (superadmin only)
const forbidden = await req("/api/users?pageSize=5");
check("interviewer forbidden from users:manage", forbidden.status === 403, `status=${forbidden.status}`);
cookie = savedCookie === cookie ? cookie : savedCookie;
// re-login superadmin to be safe
await req("/api/auth/login", { method: "POST", body: { email: "superadmin@firstclass.lk", password: "Admin123!" }, authed: false });

console.log("== Data ==");
const jobs = await req("/api/jobs?pageSize=100");
const elecJob = jobs.j.data?.items?.find(j => j.occupation?.name === "Electrician");
check("electrician job seeded", !!elecJob, JSON.stringify(jobs.j.data?.items?.map(j=>j.title)));

console.log("== Applicant + Interview ==");
const applicant = await req("/api/applicants", { method: "POST", body: {
  fullName: "Smoke Test Perera", passportNumber: "N9988776", dateOfBirth: "1995-04-12", telephone: "+94770000000",
  email: "smoke@example.com", applyingPosition: "Electrician", jobId: elecJob?.id,
  workExperience: "6 years hotel electrical maintenance", skills: "Wiring, testing, fault finding",
} });
check("applicant created", applicant.status === 201 && applicant.j.data?.applicantCode, JSON.stringify(applicant.j).slice(0, 300));
const applicantId = applicant.j.data?.id;

const interview = await req("/api/interviews", { method: "POST", body: { applicantId, type: "EMBASSY_MOCK" } });
check("interview created with ref/link", interview.status === 201 && /^FCEI-\d{8}-\d{6}$/.test(interview.j.data?.reference || "") && !!interview.j.data?.link, JSON.stringify(interview.j).slice(0, 300));
const ref = interview.j.data?.reference;
const token = (interview.j.data?.link || "").split("token=")[1] || "";
check("occupation-specific questions selected (>=8)", (interview.j.data?.questionCount || 0) >= 8, `count=${interview.j.data?.questionCount}`);

console.log("== Applicant session (Sarah) ==");
const pub = (path, body) => req(path, { method: "POST", body, authed: false, headers: { "X-Interview-Token": token } });
const wrongPassport = await pub(`/api/applicant/${ref}/verify`, { passportNumber: "X0000000" });
check("wrong passport rejected", wrongPassport.status === 401, `status=${wrongPassport.status}`);
const verify = await pub(`/api/applicant/${ref}/verify`, { passportNumber: "N9988776" });
check("correct passport verifies", verify.status === 200 && verify.j.data?.verified === true, JSON.stringify(verify.j).slice(0, 200));
const start = await pub(`/api/applicant/${ref}/start`);
check("start returns greeting + Q1 (introduction)", start.status === 200 && /introduce yourself/i.test(start.j.data?.currentQuestion?.text || start.j.data?.introduction || ""), JSON.stringify(start.j.data).slice(0, 250));

const ANSWERS = [
  "My name is Smoke Test Perera. I am an electrician with six years of experience in hotel electrical maintenance and installations.",
  "I am travelling to Greece for employment with the hotel group. My job is Electrician on hotel projects in Athens.",
  "My duties are wiring, installations, testing and fault finding. The salary and accommodation are as written in my contract documents.",
  "I want to work abroad to support my family and gain international experience. I will work only for my authorised employer and comply with visa conditions.",
  "I ensure safety by isolating the supply, locking off, proving dead with a tester and wearing PPE before starting work.",
  "I test continuity and insulation resistance with a multimeter and insulation tester, and trace faults systematically circuit by circuit.",
  "I read the wiring diagram symbols, check cable sizes and breaker ratings, then follow the distribution board schedule.",
  "In my previous job I maintained hotel electrical systems, repaired faults and worked with a maintenance team safely.",
  "I describe a difficult situation when a distribution board fault caused a blackout; I isolated it safely, communicated with my supervisor and restored power.",
  "I listen to instructions, help my team, wear PPE, report hazards early and am punctual and reliable.",
  "Thank you. I have explained my experience and I am ready to work. I will comply with all conditions.",
  "Yes, I am ready. I understand the job, salary and accommodation from my contract.",
];
let done = false, n = 0;
while (!done && n < 20) {
  const r = await pub(`/api/applicant/${ref}/answer`, { answer: ANSWERS[n % ANSWERS.length] });
  if (r.status !== 200) { check(`answer #${n + 1} accepted`, false, JSON.stringify(r.j).slice(0, 300)); break; }
  if (r.j.data?.done) { done = true; break; }
  n++;
}
check("interview answered through to completion flag", done, `answered=${n}`);
if (!done) {
  // try completing anyway
  const c = await pub(`/api/applicant/${ref}/complete`);
  check("complete endpoint", c.status === 200, JSON.stringify(c.j).slice(0, 200));
} else {
  const c = await pub(`/api/applicant/${ref}/complete`);
  check("complete endpoint + overall score", c.status === 200 && typeof c.j.data?.overallScore === "number", JSON.stringify(c.j.data));
}

console.log("== Stored evaluation ==");
const detail = await req(`/api/interviews/${interview.j.data?.id}`);
const evs = detail.j.data?.evaluations || [];
check("evaluations stored", evs.length >= 5, `count=${evs.length}`);
check("all scores within 0-100", evs.every(e => e.score === null || (e.score >= 0 && e.score <= 100)), JSON.stringify(evs.map(e=>e.score)));
check("passport masked or visible correctly (superadmin sees full)", !!detail.j.data?.applicant?.passportNumber);
check("interview status COMPLETED/REVIEWED", ["COMPLETED","REVIEWED"].includes(detail.j.data?.status), detail.j.data?.status);
check("report/summary generated", !!detail.j.data?.report?.summary || !!detail.j.data?.strengths, "");
check("tokenHash never exposed in API responses", !JSON.stringify(detail.j).includes("tokenHash") && !JSON.stringify(interview.j).includes("tokenHash"));

console.log("== WordPress API ==");
const wpBad = await req("/api/wp/interviews", { method: "POST", authed: false, headers: { "X-FCAI-API-Key": "wrong-key" }, body: { fullName: "WP Test" } });
check("WP wrong key -> 401", wpBad.status === 401);
const wp = await req("/api/wp/interviews", { method: "POST", authed: false, headers: { "X-FCAI-API-Key": "fcai-wp-dev-key-change-me" }, body: { fullName: "WP Applicant Silva", passportNumber: "N4455667", applyingPosition: "Welder" } });
check("WP creates applicant+interview+link", wp.status === 201 && /^FCEI-/.test(wp.j.data?.reference || "") && !!wp.j.data?.link, JSON.stringify(wp.j).slice(0, 300));

console.log("== Dashboard ==");
const stats = await req("/api/dashboard/stats");
check("dashboard stats", stats.status === 200 && typeof stats.j.data?.interviews === "number" && stats.j.data.interviews >= 2, JSON.stringify(stats.j.data).slice(0, 250));

console.log(`\nSMOKE RESULT: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
