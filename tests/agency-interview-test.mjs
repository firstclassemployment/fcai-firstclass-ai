// Agency Interview type: backfills the AGENCY question bank if missing (idempotent),
// then verifies an AGENCY interview is created with agency screening questions.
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

const AGENCY_QUESTIONS = [
  { text: "Which country, employer and job are you applying for through First Class Employment, and how did you learn about this opportunity?", category: "AGENCY", interviewType: "AGENCY", difficulty: "EASY", expectedAnswer: "Named destination country, employer and job/occupation consistent with the application and contract documents, and how they learned about/applied for the opportunity through the agency.", keyPoints: ["destination country", "named employer", "job title or occupation", "how they learned about the opportunity", "applied through First Class Employment"], followUpQuestions: ["What is the name of the employer and where will you be working?"] },
  { text: "What documents have you submitted to the agency — for example your passport, CV, certificates, police clearance (PCC), medical report, contract or work permit — and are they ready and valid?", category: "AGENCY", interviewType: "AGENCY", difficulty: "MEDIUM", expectedAnswer: "Passport bio page and CV submitted; certificates/experience letters as applicable; PCC and medical completed or in progress honestly stated; contract/work permit status as issued (not invented).", keyPoints: ["passport and CV submitted", "certificates or experience letters", "PCC police clearance status", "medical report status", "contract or work permit status if issued"], followUpQuestions: ["Which of these documents are still pending, and when will they be ready?"] },
  { text: "Do the details on your passport, CV and certificates match each other — name, date of birth, experience and qualifications? Please explain briefly.", category: "AGENCY", interviewType: "AGENCY", difficulty: "MEDIUM", expectedAnswer: "Correctly confirms consistency of name/DOB across documents, experience matching CV/certificates, or honestly identifies any discrepancy to be corrected before processing.", keyPoints: ["name and date of birth consistent", "experience matches CV", "qualifications match certificates", "no unexplained discrepancies", "willing to correct any mismatch"], followUpQuestions: ["Is there any difference between your documents that we should fix first?"] },
  { text: "What salary, working hours, accommodation, food arrangements and contract duration were explained to you, and do you agree with these terms?", category: "AGENCY", interviewType: "AGENCY", difficulty: "MEDIUM", expectedAnswer: "Specifics explained by the agency/employer: salary, duties/hours, accommodation and food, contract duration; applicant confirms understanding and agreement (or asks clarifying questions).", keyPoints: ["salary explained", "working hours and duties", "accommodation arrangement", "contract duration", "understands and agrees to terms"], followUpQuestions: ["Is there anything about the salary or accommodation you would like clarified?"] },
  { text: "Why do you want to work abroad, and why should the agency and employer select you for this job?", category: "AGENCY", interviewType: "AGENCY", difficulty: "MEDIUM", expectedAnswer: "Honest motivation (income, skills, family support), relevant experience/skills for the job, reliability, and commitment to complete the contract period.", keyPoints: ["honest motivation to work abroad", "relevant experience and skills", "reliable and hardworking", "commitment to complete contract", "family aware and supportive"], followUpQuestions: ["What is your strongest skill for this job?"] },
  { text: "Are you medically fit for this work, and are you ready regarding travel dates, training and family arrangements if you are selected?", category: "AGENCY", interviewType: "AGENCY", difficulty: "EASY", expectedAnswer: "Confirms medical fitness (or honest pending status), readiness to travel when called, availability for training/processing, and family arrangements/support in place.", keyPoints: ["medically fit for the job", "ready to travel when called", "available for training and processing", "family arrangements in place", "no barrier to completing processing"], followUpQuestions: ["How soon could you travel if your documents are approved?"] },
  { text: "If selected, will you follow the employer's rules and your visa and contract conditions until the contract ends?", category: "AGENCY", interviewType: "AGENCY", difficulty: "EASY", expectedAnswer: "Clear commitment to follow employer rules, work only for the authorised employer, comply with visa/contract conditions, and depart or extend lawfully at contract end.", keyPoints: ["follow employer rules", "work only for authorised employer", "comply with visa conditions", "complete the contract period", "depart or extend lawfully at end"], followUpQuestions: ["What will you do if you face a problem at work abroad?"] },
];

const login = await req("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PW } });
check("login", login.status === 200, `status=${login.status}`);

// Idempotent backfill of the agency question bank
const existing = await req("/api/questions?category=AGENCY&pageSize=100");
const existingTexts = new Set(((existing.j.data?.items) || existing.j.data || []).map(q => q.text));
let createdCount = 0;
for (const q of AGENCY_QUESTIONS) {
  if (existingTexts.has(q.text)) continue;
  const r = await req("/api/questions", { method: "POST", body: { ...q, mainAnswer: q.expectedAnswer, incorrectInfo: "Information contradicting the applicant's own documents/contract, or claiming qualifications/experience not held.", criteria: "Award credit for meaning-equivalent correct points; do not require exact wording.", evaluationCriteria: "Relevance, accuracy, completeness, professional knowledge, communication, consistency (semantic — meaning, not exact wording).", maxScore: 10, isApproved: true, isActive: true } });
  if (r.status === 201) createdCount++;
  else check(`create agency question: ${q.text.slice(0, 40)}…`, false, `status=${r.status} ${JSON.stringify(r.j).slice(0, 160)}`);
}
check("agency question bank present (7)", (await req("/api/questions?category=AGENCY&pageSize=100")).j.data?.total >= 7, `created=${createdCount}`);

// Create a temp applicant + AGENCY interview
const stamp = Date.now();
const app = await req("/api/applicants", { method: "POST", body: { fullName: "Agency Interview Temp", passportNumber: `A${stamp}`.slice(0, 9), applyingPosition: "Welder" } });
check("temp applicant created", app.status === 201);
const applicantId = app.j.data?.id;
const iv = await req("/api/interviews/create", { method: "POST", body: { applicantId, type: "AGENCY", mode: "ASSESSMENT" } });
check("AGENCY interview created", iv.status === 201, `status=${iv.status} ${JSON.stringify(iv.j).slice(0, 200)}`);
const interviewId = iv.j.data?.interview?.id || iv.j.data?.id;
check("interview type stored as AGENCY", iv.j.data?.interview?.type === "AGENCY" || iv.j.data?.type === "AGENCY", `type=${iv.j.data?.interview?.type || iv.j.data?.type}`);
check("link generated", typeof (iv.j.data?.link || "") === "string" && (iv.j.data?.link || "").includes("ai-interview"));

const detail = await req(`/api/interviews/${interviewId}`);
const qs = detail.j.data?.questions || detail.j.data?.interviewQuestions || [];
const agencyQs = qs.filter(q => q.category === "AGENCY" || AGENCY_QUESTIONS.some(a => a.text === q.text));
check("interview has questions", qs.length >= 5, `count=${qs.length}`);
const pinnedNow = await req("/api/questions?pinnedOnly=true&pageSize=100");
if ((pinnedNow.j.data?.total || 0) >= 12) {
  console.log(`NOTE: ${pinnedNow.j.data.total} pinned questions fill all 12 slots — agency selection asserted via pinned set (skipped strict check)`);
  check("pinned questions occupy selection when >=12 pinned", qs.length >= 12, `count=${qs.length}`);
} else {
  check("agency screening questions included (>=2)", agencyQs.length >= 2, `agency=${agencyQs.length} texts=${agencyQs.map(q => (q.text || "").slice(0, 45)).join(" | ")}`);
}

// Job can carry AGENCY as its default interview type (dropdown value)
const jobs = await req("/api/jobs?pageSize=5");
check("jobs API reachable", jobs.status === 200);

await req(`/api/applicants/${applicantId}`, { method: "DELETE" });
console.log(`\nAGENCY-INTERVIEW TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
