// Pinned questions: 📌 Pin in Question Bank = always included in new interviews.
// Also verifies per-interview click-pinned questions (pinQuestionIds) and unpin behaviour.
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

const stamp = Date.now();
const qtext = `PINTEST-${stamp}: Please confirm you understand the job terms explained to you.`;
const createdQ = await req("/api/questions", { method: "POST", body: { text: qtext, category: "PINTEST", interviewType: "PINTEST", difficulty: "EASY", expectedAnswer: "Confirms understanding of the terms.", keyPoints: ["understands terms"], mainAnswer: "Confirms understanding of the terms.", maxScore: 10, isApproved: true, isActive: true } });
check("temp question created", createdQ.status === 201, `status=${createdQ.status}`);
const qid = createdQ.j.data?.id;
check("new question starts unpinned", createdQ.j.data?.pinned !== true);

// Pin it (global)
const pinRes = await req(`/api/questions/${qid}`, { method: "PUT", body: { pinned: true } });
check("pin -> pinned=true", pinRes.status === 200 && pinRes.j.data?.pinned === true, JSON.stringify(pinRes.j).slice(0, 160));
const list = await req("/api/questions?pinnedOnly=true&pageSize=100");
check("pinnedOnly list contains it", ((list.j.data?.items) || []).some(q => q.id === qid));
check("pinnedIds returned", (list.j.data?.pinnedIds || []).includes(qid));
const bankTop = await req("/api/questions?page=1&pageSize=25");
const bankItems = bankTop.j.data?.items || [];
const bankIdx = bankItems.findIndex(q => q.id === qid);
// On top = everything listed before this pinned question is also pinned (robust if staff already pinned others first)
check("pinned questions on TOP of Question Bank list", bankIdx >= 0 && bankItems.slice(0, bankIdx).every(q => q.pinned), `idx=${bankIdx} first=${bankItems[0]?.text?.slice(0, 40)}`);

async function makeApplicant(label) {
  const a = await req("/api/applicants", { method: "POST", body: { fullName: label, passportNumber: `P${Date.now()}${Math.floor(Math.random() * 90 + 10)}`.slice(0, 9), applyingPosition: "Welder" } });
  return a.j.data?.id;
}
async function interviewQuestions(applicantId, extra = {}) {
  const iv = await req("/api/interviews", { method: "POST", body: { applicantId, type: "EMBASSY_MOCK", mode: "ASSESSMENT", ...extra } });
  const id = iv.j.data?.interview?.id || iv.j.data?.id;
  const detail = await req(`/api/interviews/${id}`);
  return { status: iv.status, id, qs: detail.j.data?.questions || [] };
}

const app1 = await makeApplicant("Pin Test One");
const r1 = await interviewQuestions(app1);
const texts1 = r1.qs.map(q => q.text);
check("globally pinned question forced into interview", texts1.includes(qtext), `count=${r1.qs.length}`);
const introIdx = texts1.findIndex(t => t.startsWith("Please introduce yourself"));
check("pinned question ON TOP (before introduction)", texts1.indexOf(qtext) >= 0 && (introIdx === -1 || texts1.indexOf(qtext) < introIdx), `pos=${texts1.indexOf(qtext) + 1} introPos=${introIdx + 1}`);

// Unpin -> no longer forced
const unpinRes = await req(`/api/questions/${qid}`, { method: "PUT", body: { pinned: false } });
check("unpin -> pinned=false", unpinRes.status === 200 && unpinRes.j.data?.pinned === false);
const app2 = await makeApplicant("Pin Test Two");
const r2 = await interviewQuestions(app2);
check("unpinned question NOT forced", !r2.qs.map(q => q.text).includes(qtext));

// Per-interview pin (click-picked for this interview only)
const app3 = await makeApplicant("Pin Test Three");
const r3 = await interviewQuestions(app3, { pinQuestionIds: [qid] });
check("per-interview pinQuestionIds forced in", r3.qs.map(q => q.text).includes(qtext));

// Audit recorded the pin action
const audit = await req("/api/audit?pageSize=10&q=PIN_QUESTION");
check("audit PIN_QUESTION recorded", (audit.j.data?.total || 0) >= 1, `total=${audit.j.data?.total}`);

// Cleanup: unpin, delete question, delete temp interviews then applicants (FK order)
await req(`/api/questions/${qid}`, { method: "PUT", body: { pinned: false } });
await req(`/api/questions/${qid}`, { method: "DELETE" });
for (const r of [r1, r2, r3]) if (r.id) await req(`/api/interviews/${r.id}`, { method: "DELETE" });
for (const id of [app1, app2, app3]) await req(`/api/applicants/${id}`, { method: "DELETE" });

console.log(`\nPINNED-QUESTIONS TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
