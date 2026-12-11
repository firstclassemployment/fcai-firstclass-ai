// Report PDF download: authenticated staff download returns a real branded PDF;
// unauthenticated requests are rejected.
const BASE = process.env.BASE || "http://localhost:3000";
const EMAIL = process.env.ADMIN_EMAIL || "admin@firstclassemployment.com";
const PW = process.env.ADMIN_PW || "Admin@123";
let cookie = "";
async function req(path, { method = "GET", body, useCookie = true } = {}) {
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(useCookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: res.status, res, buf: Buffer.from(await res.arrayBuffer()) };
}
async function reqJ(path, opts = {}) {
  const r = await req(path, opts);
  let j = {}; try { j = JSON.parse(r.buf.toString("utf8")); } catch { /* binary */ }
  return { ...r, j };
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n} ${x}`); };

const login = await reqJ("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PW } });
check("login", login.status === 200);

const stamp = Date.now();
const app = await reqJ("/api/applicants", { method: "POST", body: { fullName: "Pdf Report Temp", passportNumber: `R${stamp}`.slice(0, 9), applyingPosition: "Welder" } });
const applicantId = app.j.data?.id;
const iv = await reqJ("/api/interviews", { method: "POST", body: { applicantId, type: "EMBASSY_MOCK", mode: "ASSESSMENT" } });
const interviewId = iv.j.data?.id || iv.j.data?.interview?.id;
const reference = iv.j.data?.reference;
const token = String(iv.j.data?.link || "").split("token=")[1] || "";
check("temp interview created", iv.status === 201 && !!token, `ref=${reference}`);

// Answer Q1 so the PDF has Q&A content
await reqJ(`/api/applicant/${reference}/start`, { method: "POST", body: { token }, useCookie: false });
const ans = await reqJ(`/api/applicant/${reference}/answer`, { method: "POST", body: { token, answer: "I have three years of welding experience in a manufacturing workshop." }, useCookie: false });
check("answer recorded", ans.status === 200, `status=${ans.status}`);

const pdf = await req(`/api/interviews/${interviewId}/report-pdf`);
check("report PDF -> 200 application/pdf", pdf.status === 200 && (pdf.res.headers.get("content-type") || "").includes("application/pdf"), `status=${pdf.status} ct=${pdf.res.headers.get("content-type")}`);
check("PDF signature + size", pdf.buf.subarray(0, 5).toString("utf8") === "%PDF-" && pdf.buf.length > 2000, `len=${pdf.buf.length}`);
check("PDF filename header", (pdf.res.headers.get("content-disposition") || "").includes(`${reference}`), pdf.res.headers.get("content-disposition"));
const pdfText = pdf.buf.toString("latin1");
// Body text is glyph-encoded by the embedded font; the PDF Title metadata carries the reference in plain text.
check("PDF title metadata contains reference", pdfText.includes(`Report ${reference}`), "content-check");

const unauth = await req(`/api/interviews/${interviewId}/report-pdf`, { useCookie: false });
check("unauthenticated PDF -> 401", unauth.status === 401, `status=${unauth.status}`);

await reqJ(`/api/interviews/${interviewId}`, { method: "DELETE" });
await reqJ(`/api/applicants/${applicantId}`, { method: "DELETE" });

console.log(`\nREPORT-PDF TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
