// Interview detail delete/edit: recordings, previously asked questions, answers,
// interview details (schedule/assignee) and whole-interview deletion.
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
  return { status: res.status, j: raw ? null : await res.json().catch(() => ({})) };
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n} ${x}`); };

const login = await req("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PW } });
check("login", login.status === 200);
const staffId = login.j.data?.user?.id;

const stamp = Date.now();
const app = await req("/api/applicants", { method: "POST", body: { fullName: "Delete Edit Temp", passportNumber: `D${stamp}`.slice(0, 9), applyingPosition: "Welder" } });
check("temp applicant created", app.status === 201);
const applicantId = app.j.data?.id;

const iv = await req("/api/interviews", { method: "POST", body: { applicantId, type: "EMBASSY_MOCK", mode: "ASSESSMENT" } });
check("interview created", iv.status === 201, `status=${iv.status}`);
const interviewId = iv.j.data?.id || iv.j.data?.interview?.id;
const reference = iv.j.data?.reference;
const token = String(iv.j.data?.link || "").split("token=")[1] || "";
check("link token parsed", !!token && !!reference);

// Applicant flow: start + answer 2 questions (creates responses + evaluations)
await req(`/api/applicant/${reference}/start`, { method: "POST", body: { token } });
const a1 = await req(`/api/applicant/${reference}/answer`, { method: "POST", body: { token, answer: "I have three years of welding experience in a manufacturing workshop." } });
check("answer Q1 recorded", a1.status === 200, `status=${a1.status}`);
const a2 = await req(`/api/applicant/${reference}/answer`, { method: "POST", body: { token, answer: "My purpose is employment with the named employer in the destination country." } });
check("answer Q2 recorded", a2.status === 200, `status=${a2.status}`);

// Upload a recording (multipart, token header as the portal sends it)
const fd = new FormData();
fd.append("file", new Blob(["fake-video-bytes"], { type: "video/webm" }), "test-recording.webm");
fd.append("type", "VIDEO"); fd.append("consent", "true");
const up = await req(`/api/applicant/${reference}/recording`, { method: "POST", body: fd, raw: true, headers: { "x-interview-token": token } });
check("recording uploaded", up.status === 201 || up.status === 200, `status=${up.status}`);

let detail = (await req(`/api/interviews/${interviewId}`)).j.data;
check("detail has questions/responses/recording", (detail.questions?.length || 0) >= 5 && detail.responses?.length === 2 && detail.recordings?.length === 1,
  `q=${detail.questions?.length} r=${detail.responses?.length} rec=${detail.recordings?.length}`);
const q1 = detail.questions[0], q2 = detail.questions[1];
const resp1 = detail.responses[0], resp2 = detail.responses[1];
const recId = detail.recordings[0]?.id;
const qCount0 = detail.questions.length;

// Edit asked question Q2 text (and its response snapshot syncs)
const newQText = "EDITED: What is the purpose of your travel and who is your employer?";
const eq = await req(`/api/interviews/${interviewId}/questions/${q2.id}`, { method: "PUT", body: { text: newQText } });
check("edit question -> 200", eq.status === 200 && eq.j.data?.text === newQText, `status=${eq.status}`);
detail = (await req(`/api/interviews/${interviewId}`)).j.data;
check("edited question persisted + response synced", detail.questions[1].text === newQText && detail.responses[1].questionText === newQText);

// Edit answer Q1
const newAns = "EDITED ANSWER: I have four years of workshop welding experience.";
const ea = await req(`/api/interviews/${interviewId}/responses/${resp1.id}`, { method: "PUT", body: { answerText: newAns } });
check("edit answer -> 200", ea.status === 200 && ea.j.data?.answerText === newAns, `status=${ea.status}`);

// Delete answer Q2 only (question stays)
const evalsBefore = detail.evaluations?.length || 0;
const da = await req(`/api/interviews/${interviewId}/responses/${resp2.id}`, { method: "DELETE" });
check("delete answer -> 200", da.status === 200 && da.j.data?.deleted === true, `status=${da.status}`);
detail = (await req(`/api/interviews/${interviewId}`)).j.data;
check("answer gone, question remains", detail.responses?.length === 1 && detail.responses[0]?.id === resp1.id && detail.questions?.length === qCount0,
  `r=${detail.responses?.length} q=${detail.questions?.length} evalsBefore=${evalsBefore} evalsNow=${detail.evaluations?.length}`);

// Delete question Q1 (with its answer + evaluation); check renumbering
const dq = await req(`/api/interviews/${interviewId}/questions/${q1.id}`, { method: "DELETE" });
check("delete question -> 200", dq.status === 200 && dq.j.data?.deleted === true, `status=${dq.status}`);
detail = (await req(`/api/interviews/${interviewId}`)).j.data;
const orders = (detail.questions || []).map(q => q.order);
check("question removed + orders renumbered 1..n", detail.questions?.length === qCount0 - 1 && JSON.stringify(orders) === JSON.stringify(orders.map((_, i) => i + 1)),
  `q=${detail.questions?.length} orders=${orders.join(",")}`);
check("linked answer + evaluation removed", (detail.responses?.length || 0) === 0 && !(detail.evaluations || []).some(e => e.responseId === resp1.id),
  `r=${detail.responses?.length} ev=${detail.evaluations?.length}`);

// Delete recording
const dr = await req(`/api/recordings/${recId}`, { method: "DELETE" });
check("delete recording -> 200", dr.status === 200 && dr.j.data?.deleted === true, `status=${dr.status} ${JSON.stringify(dr.j).slice(0, 140)}`);
detail = (await req(`/api/interviews/${interviewId}`)).j.data;
check("recording gone from detail", (detail.recordings?.length || 0) === 0);
const recGet = await req(`/api/recordings/${recId}`);
check("recording GET after delete -> 404", recGet.status === 404, `status=${recGet.status}`);

// Edit interview details: schedule + assignee
const future = new Date(Date.now() + 86400000).toISOString();
const upd = await req(`/api/interviews/${interviewId}`, { method: "PUT", body: { scheduledAt: future, assignedStaffId: staffId } });
check("edit schedule/assignee -> 200", upd.status === 200 && upd.j.data?.assignedStaffId === staffId, `status=${upd.status} assigned=${upd.j.data?.assignedStaffId}`);
detail = (await req(`/api/interviews/${interviewId}`)).j.data;
check("schedule/assignee persisted", !!detail.scheduledAt && detail.assignedStaff?.id === staffId);

// Audit trail for the destructive actions
for (const action of ["DELETE_RECORDING", "DELETE_INTERVIEW_QUESTION", "EDIT_INTERVIEW_RESPONSE"]) {
  const au = await req(`/api/audit?pageSize=5&q=${action}`);
  check(`audit ${action} recorded`, (au.j.data?.total || 0) >= 1, `total=${au.j.data?.total}`);
}

// Delete whole interview, then applicant cleanup
const del = await req(`/api/interviews/${interviewId}`, { method: "DELETE" });
check("delete interview -> 200", del.status === 200 && del.j.data?.deleted === true, `status=${del.status}`);
const gone = await req(`/api/interviews/${interviewId}`);
check("interview GET after delete -> 404", gone.status === 404, `status=${gone.status}`);
await req(`/api/applicants/${applicantId}`, { method: "DELETE" });

console.log(`\nINTERVIEW-DELETE-EDIT TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
