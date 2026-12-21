// Document-first applicant intake: staged passport/CV/contract uploads are
// extracted (deterministic parsing; AI only enriches when configured), fields
// prefill the creation form, and creation promotes the files into the
// applicant's private documents with the extracted values saved.
const BASE = process.env.BASE || "http://localhost:3000";
const EMAIL = process.env.ADMIN_EMAIL || "admin@firstclassemployment.com";
const PW = process.env.ADMIN_PW || "Admin@123";
let cookie = "";
async function req(path, { method = "GET", body, raw = false } = {}) {
  const res = await fetch(BASE + path, { method, headers: raw ? { Cookie: cookie } : { "Content-Type": "application/json", Cookie: cookie }, body: raw ? body : (body ? JSON.stringify(body) : undefined) });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: res.status, j: await res.json().catch(() => ({})) };
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n} ${x}`); };

const login = await req("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PW } });
check("login", login.status === 200);

const stamp = Date.now();
const passportNo = `N${String(stamp).slice(-8)}`;
const passportText = [
  "DEMOCRATIC SOCIALIST REPUBLIC OF SRI LANKA",
  "Passport",
  "Type P  Country Code LKA  Passport No. " + passportNo,
  "Surname PERERA",
  "Given Names KASUN BANDARA",
  "Nationality SRI LANKAN",
  "Date of Birth 14/03/1992",
  "Sex M",
  "Place of Birth KANDY",
  "Date of Issue 10/01/2020",
  "Date of Expiry 09/01/2030",
  "Issuing Authority DEPARTMENT OF IMMIGRATION AND EMIGRATION",
  "P<LKA PERERA<<KASUN<BANDARA<<<<<<<<<<<<<<<<<<<",
  passportNo + "7LKA9203146M3001099<<<<<<<<<<<<<<00",
].join("\n");

const cvText = [
  "KASUN BANDARA PERERA",
  "Electrician",
  "Email: kasun.perera@example.com",
  "Mobile: 0771234567",
  "Address: 42 Temple Road, Kandy, Sri Lanka",
  "Date of Birth: 14/03/1992",
  "Nationality: Sri Lankan",
  "",
  "WORK EXPERIENCE",
  "Senior Electrician at Ceylon Hotel Group, Kandy (2021-Present): hotel wiring, fault finding and preventive maintenance.",
  "Electrician at Lanka Builders (2017-2021): commercial wiring installations and testing.",
  "",
  "SKILLS",
  "Wiring systems, fault finding, testing instruments, electrical drawings, safety compliance, team leadership.",
  "",
  "QUALIFICATIONS",
  "NVQ Level 4 Electrical Installation. Trade certificate 2017.",
].join("\n");

const contractText = [
  "EMPLOYMENT CONTRACT",
  "Employer: Aegean Hospitality Group (Sample)",
  "Job Title: Electrician",
  "Country of Employment: Greece",
  "Work Location: Athens, Greece",
  "Salary: EUR 950 per month",
  "Contract Duration: 24 months",
  "Employee: KASUN BANDARA PERERA",
  "Passport Number: " + passportNo,
].join("\n");

async function uploadIntake(type, fileName, content, draftId) {
  const fd = new FormData();
  fd.append("file", new Blob([content], { type: "text/plain" }), fileName);
  fd.append("type", type);
  if (draftId) fd.append("draftId", draftId);
  return req("/api/applicants/intake", { method: "POST", body: fd, raw: true });
}

const p = await uploadIntake("PASSPORT_BIO", "passport.txt", passportText);
check("passport intake accepted", p.status === 201, `status=${p.status} ${JSON.stringify(p.j).slice(0, 300)}`);
const pf = p.j.data?.fields || {};
check("passport: number recognised", pf.passportNumber === passportNo, `got=${pf.passportNumber}`);
check("passport: name recognised", /PERERA/.test(pf.fullName || ""), `got=${pf.fullName}`);
check("passport: DOB recognised", pf.dateOfBirth === "1992-03-14", `got=${pf.dateOfBirth}`);
check("passport: issue/expiry recognised", pf.passportIssueDate === "2020-01-10" && pf.passportExpiryDate === "2030-01-09", `issue=${pf.passportIssueDate} expiry=${pf.passportExpiryDate}`);
const draftId = p.j.data?.draftId;
check("draft session created", !!draftId, `draft=${draftId}`);

const c = await uploadIntake("CV", "cv.txt", cvText, draftId);
const cf = c.j.data?.fields || {};
check("CV intake accepted", c.status === 201, `status=${c.status}`);
check("CV: email recognised", cf.email === "kasun.perera@example.com", `got=${cf.email}`);
check("CV: phone recognised", String(cf.telephone || "").includes("771234567"), `got=${cf.telephone}`);
check("CV: skills recognised", /Wiring/.test(cf.skills || ""), `got=${String(cf.skills || "").slice(0, 60)}`);
check("CV: address recognised", /Kandy/.test(cf.address || ""), `got=${cf.address}`);

const k = await uploadIntake("CONTRACT", "contract.txt", contractText, draftId);
const kf = k.j.data?.fields || {};
check("contract intake accepted", k.status === 201, `status=${k.status}`);
check("contract: employer recognised", /Aegean/.test(kf.employerName || ""), `got=${kf.employerName}`);
check("contract: position recognised", /Electrician/.test(kf.applyingPosition || kf.jobTitle || ""), `got=${kf.applyingPosition || kf.jobTitle}`);

// Create applicant from extracted values (as the wizard would submit) + promote docs
const created = await req("/api/applicants", { method: "POST", body: {
  fullName: pf.fullName || cf.fullName,
  dateOfBirth: pf.dateOfBirth, gender: pf.gender, nationality: pf.nationality,
  passportNumber: pf.passportNumber, passportIssueDate: pf.passportIssueDate, passportExpiryDate: pf.passportExpiryDate,
  telephone: cf.telephone, email: cf.email, address: cf.address,
  workExperience: cf.workExperience, skills: cf.skills, qualifications: cf.qualifications,
  applyingPosition: kf.applyingPosition || kf.jobTitle,
  draftId,
  intakeDocs: [
    { type: "PASSPORT_BIO", storedName: p.j.data?.storedName, fileName: p.j.data?.fileName, mimeType: "text/plain", sizeBytes: 10 },
    { type: "CV", storedName: c.j.data?.storedName, fileName: c.j.data?.fileName, mimeType: "text/plain", sizeBytes: 10 },
    { type: "CONTRACT", storedName: k.j.data?.storedName, fileName: k.j.data?.fileName, mimeType: "text/plain", sizeBytes: 10 },
  ],
}});
check("applicant created from intake", created.status === 201, `status=${created.status} ${JSON.stringify(created.j).slice(0, 300)}`);
const applicantId = created.j.data?.id;
const detail = (await req(`/api/applicants/${applicantId}`)).j.data || {};
check("saved passport fields", detail.passportNumber === passportNo && detail.dateOfBirth === "1992-03-14", `pn=${detail.passportNumber} dob=${detail.dateOfBirth}`);
check("saved CV fields", detail.email === "kasun.perera@example.com" && /Kandy/.test(detail.address || ""), `email=${detail.email}`);
check("documents promoted (3)", (detail.documents || []).length >= 3, `docs=${(detail.documents || []).map((d) => d.type).join(",")}`);

// Re-extract on the existing applicant returns the same fields
const re = await req(`/api/applicants/${applicantId}/extract`, { method: "POST", body: {} });
check("re-extract returns passport number", re.status === 200 && re.j.data?.fields?.passportNumber === passportNo, `status=${re.status} got=${re.j.data?.fields?.passportNumber}`);

// Edit/modify preserves the current profile upload section and fields, then updates them.
const updated = await req(`/api/applicants/${applicantId}`, { method: "PUT", body: { fullName: detail.fullName, email: "modified.kasun@example.com", skills: "Modified skills for deletion test" } });
check("applicant edit/modify works", updated.status === 200 && updated.j.data?.email === "modified.kasun@example.com", `status=${updated.status} email=${updated.j.data?.email}`);

// Create an interview so deletion must cascade interview children safely.
const ivDel = await req("/api/interviews/create", { method: "POST", body: { applicantId, type: "EMBASSY_MOCK", mode: "ASSESSMENT" } });
const delInterviewId = ivDel.j.data?.id || ivDel.j.data?.interview?.id;
check("interview created for applicant deletion cascade", ivDel.status === 201 && !!delInterviewId, `status=${ivDel.status}`);

// Delete applicant: documents + interviews cascade, private files are cleaned up.
const del = await req(`/api/applicants/${applicantId}`, { method: "DELETE" });
check("applicant delete succeeds with dependents", del.status === 200 && del.j.data?.deleted === true && (del.j.data?.deletedDocuments || 0) >= 3 && (del.j.data?.deletedInterviews || 0) >= 1, `status=${del.status} ${JSON.stringify(del.j.data).slice(0, 220)}`);
const gone = await req(`/api/applicants/${applicantId}`);
check("cleanup: applicant deleted", gone.status === 404, `status=${gone.status}`);
if (delInterviewId) {
  const goneIv = await req(`/api/interviews/${delInterviewId}`);
  check("cleanup: dependent interview deleted", goneIv.status === 404, `status=${goneIv.status}`);
}

console.log(`\nAPPLICANT-INTAKE TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
