// Scanned-document intake regression test: a scanned (image-only) passport
// PDF must be OCR-read (number/name/DOB/issue/expiry), and a two-column CV
// PDF must be column-rebuilt (name/contact/address/DOB/skills/experience).
// Also covers Sri Lanka scheduled-time handling: naive wall-clock values are
// interpreted as Asia/Colombo (UTC+5:30), timezone-aware values untouched.
// Sample files default to the "GRC Cleaning" samples; override with
// PASSPORT_PDF / CV_PDF. The created test applicant is deleted at the end.
import { readFileSync, existsSync } from "fs";
const BASE = process.env.BASE || "http://localhost:3000";
const EMAIL = process.env.ADMIN_EMAIL || "admin@firstclassemployment.com";
const PW = process.env.ADMIN_PW || "Admin@123";
const PASSPORT_PDF = process.env.PASSPORT_PDF || "C:/Users/DELL/Downloads/GRC Cleaning/Silva Passport.pdf";
const CV_PDF = process.env.CV_PDF || "C:/Users/DELL/Downloads/GRC Cleaning/Silva CV.pdf";
let cookie = "";
async function req(path, { method = "GET", body, raw = false } = {}) {
  const res = await fetch(BASE + path, { method, headers: raw ? { Cookie: cookie } : { "Content-Type": "application/json", Cookie: cookie }, body: raw ? body : (body ? JSON.stringify(body) : undefined) });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: res.status, j: await res.json().catch(() => ({})) };
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n} ${x}`); };

check("sample passport exists", existsSync(PASSPORT_PDF), PASSPORT_PDF);
check("sample CV exists", existsSync(CV_PDF), CV_PDF);
if (!existsSync(PASSPORT_PDF) || !existsSync(CV_PDF)) process.exit(1);

const login = await req("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PW } });
check("login", login.status === 200);

async function uploadIntake(type, fileName, buf, draftId) {
  const fd = new FormData();
  fd.append("file", new Blob([buf], { type: "application/pdf" }), fileName);
  fd.append("type", type);
  if (draftId) fd.append("draftId", draftId);
  return req("/api/applicants/intake", { method: "POST", body: fd, raw: true });
}

const t0 = Date.now();
const p = await uploadIntake("PASSPORT_BIO", "Silva Passport.pdf", readFileSync(PASSPORT_PDF));
const pf = p.j.data?.fields || {};
check("scanned passport intake accepted", p.status === 201, `status=${p.status} in ${Date.now() - t0}ms`);
check("passport: OCR engine used", /ocr/.test(p.j.data?.engine || ""), `engine=${p.j.data?.engine}`);
check("passport: number recognised", pf.passportNumber === "N10918640", `got=${pf.passportNumber}`);
check("passport: name recognised", /SILVA/.test(pf.fullName || "") && /GUNATHILAKA/.test(pf.fullName || ""), `got=${pf.fullName}`);
check("passport: DOB recognised", pf.dateOfBirth === "1986-08-13", `got=${pf.dateOfBirth}`);
check("passport: issue recognised", pf.passportIssueDate === "2023-10-03", `got=${pf.passportIssueDate}`);
check("passport: expiry recognised", pf.passportExpiryDate === "2033-10-03", `got=${pf.passportExpiryDate}`);
check("passport: gender recognised", pf.gender === "Male", `got=${pf.gender}`);
const draftId = p.j.data?.draftId;
check("draft session created", !!draftId, `draft=${draftId}`);

const t1 = Date.now();
const c = await uploadIntake("CV", "Silva CV.pdf", readFileSync(CV_PDF), draftId);
const cf = c.j.data?.fields || {};
check("CV intake accepted", c.status === 201, `status=${c.status} in ${Date.now() - t1}ms`);
check("CV: name recognised", /DUMIDU/.test(cf.fullName || "") && /GUNATHILAKA/.test(cf.fullName || ""), `got=${cf.fullName}`);
check("CV: email recognised", cf.email === "fce.lk@outlook.com", `got=${cf.email}`);
check("CV: phone recognised", String(cf.telephone || "").replace(/[^\d]/g, "").includes("777173232"), `got=${cf.telephone}`);
check("CV: address recognised", /Piliyandala/i.test(cf.address || ""), `got=${cf.address}`);
check("CV: DOB recognised", cf.dateOfBirth === "1986-08-13", `got=${cf.dateOfBirth}`);
check("CV: nationality recognised", /Sri Lankan/i.test(cf.nationality || ""), `got=${cf.nationality}`);
check("CV: work experience recognised", /Cleaner Supervisor/.test(cf.workExperience || ""), `got=${String(cf.workExperience || "").slice(0, 80)}`);
check("CV: skills recognised", /MS Word|Team Collaboration/i.test(cf.skills || ""), `got=${String(cf.skills || "").slice(0, 80)}`);
check("CV: qualifications recognised", /Advanced Level|Customs/i.test(cf.qualifications || ""), `got=${String(cf.qualifications || "").slice(0, 80)}`);

// Create applicant from extracted values (as the wizard would) + promote docs.
const created = await req("/api/applicants", { method: "POST", body: {
  fullName: pf.fullName || cf.fullName,
  dateOfBirth: pf.dateOfBirth, gender: pf.gender, nationality: pf.nationality || cf.nationality,
  passportNumber: pf.passportNumber, passportIssueDate: pf.passportIssueDate, passportExpiryDate: pf.passportExpiryDate,
  telephone: cf.telephone, email: cf.email, address: cf.address,
  workExperience: cf.workExperience, skills: cf.skills, qualifications: cf.qualifications,
  applyingPosition: cf.applyingPosition || "Cleaner",
  draftId,
  intakeDocs: [
    { type: "PASSPORT_BIO", storedName: p.j.data?.storedName, fileName: p.j.data?.fileName, mimeType: "application/pdf" },
    { type: "CV", storedName: c.j.data?.storedName, fileName: c.j.data?.fileName, mimeType: "application/pdf" },
  ],
}});
check("applicant created from scanned intake", created.status === 201, `status=${created.status} ${JSON.stringify(created.j).slice(0, 250)}`);
const applicantId = created.j.data?.id;
const detail = (await req(`/api/applicants/${applicantId}`)).j.data || {};
check("saved passport fields", detail.passportNumber === "N10918640" && detail.dateOfBirth === "1986-08-13" && detail.passportExpiryDate === "2033-10-03", `pn=${detail.passportNumber} dob=${detail.dateOfBirth} exp=${detail.passportExpiryDate}`);
check("saved CV fields", detail.email === "fce.lk@outlook.com" && /Piliyandala/i.test(detail.address || ""), `email=${detail.email} addr=${detail.address}`);
check("documents promoted (2)", (detail.documents || []).length >= 2, `docs=${(detail.documents || []).map((d) => d.type).join(",")}`);

// Sri Lanka scheduled-time handling on interview create/update.
const iv = await req("/api/interviews/create", { method: "POST", body: { applicantId, type: "EMBASSY_MOCK", mode: "ASSESSMENT", scheduledAt: "2030-01-15T14:30" } });
const ivId = iv.j.data?.id || iv.j.data?.interview?.id;
const ivDetail = ivId ? (await req(`/api/interviews/${ivId}`)).j.data : {};
check("naive scheduled time read as Sri Lanka (UTC+5:30)", ivDetail.scheduledAt === "2030-01-15T09:00:00.000Z", `got=${ivDetail.scheduledAt}`);
if (ivId) {
  const upd = await req(`/api/interviews/${ivId}`, { method: "PUT", body: { scheduledAt: "2030-01-16T10:00:00.000Z" } });
  check("timezone-aware scheduled time unchanged", upd.j.data?.scheduledAt === "2030-01-16T10:00:00.000Z", `got=${upd.j.data?.scheduledAt}`);
}

// Cleanup: delete applicant (cascades documents + interview).
const del = await req(`/api/applicants/${applicantId}`, { method: "DELETE" });
check("cleanup: applicant deleted", del.status === 200, `status=${del.status}`);
const gone = await req(`/api/applicants/${applicantId}`);
check("cleanup: applicant gone", gone.status === 404, `status=${gone.status}`);

console.log(`\nAPPLICANT-INTAKE-SCANNED TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
