import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { ROLES, PERMISSIONS } from "../src/lib/rbac";
import { COUNTRIES, EMPLOYERS, OCCUPATIONS, VISAS, JOBS, QUESTIONS } from "../src/lib/seed-data";

const prisma = new PrismaClient();
const j = (v: string[]) => JSON.stringify(v);

async function main() {
  console.log("Seeding FCAI…");
  // Roles + permissions
  const roleIds: Record<string, string> = {};
  for (const [name, desc] of Object.entries(ROLES)) {
    const r = await prisma.role.upsert({ where: { name }, update: { description: desc }, create: { name, description: desc } });
    roleIds[name] = r.id;
  }
  const permIds: Record<string, string> = {};
  for (const code of Object.keys(PERMISSIONS)) {
    const p = await prisma.permission.upsert({ where: { code }, update: {}, create: { code } });
    permIds[code] = p.id;
  }
  for (const [code, roles] of Object.entries(PERMISSIONS)) {
    for (const roleName of roles) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: roleIds[roleName], permissionId: permIds[code] } },
        update: {}, create: { roleId: roleIds[roleName], permissionId: permIds[code] },
      });
    }
  }
  const pw = await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD || "Admin123!", 12);
  const staff: [string, string, string][] = [
    ["admin@firstclassemployment.com", "First Class Administrator", "SUPER_ADMIN"],
    ["superadmin@firstclass.lk", "Super Administrator", "SUPER_ADMIN"],
    ["admin@firstclass.lk", "First Class Admin", "ADMIN"],
    ["manager@firstclass.lk", "Recruitment Manager", "RECRUITMENT_MANAGER"],
    ["interviewer@firstclass.lk", "Sarah Coordinator", "INTERVIEW_OFFICER"],
  ];
  for (const [email, fullName, role] of staff) {
    await prisma.user.upsert({
      where: { email },
      update: { roleId: roleIds[role], fullName },
      create: { email, fullName, passwordHash: pw, roleId: roleIds[role] },
    });
  }
  console.log("Users: admin@firstclassemployment.com (Super Admin) + superadmin/admin/manager/interviewer @firstclass.lk — password from SEED_ADMIN_PASSWORD env (change immediately in production)");

  // Countries
  const countryIds: Record<string, string> = {};
  for (const c of COUNTRIES) {
    const row = await prisma.country.create({ data: { ...c } });
    countryIds[c.code] = row.id;
  }
  // Employers
  const employerIds: Record<string, string> = {};
  for (const e of EMPLOYERS) {
    const { countryCode, ...rest } = e as any;
    const row = await prisma.employer.create({ data: { ...rest, countryId: countryIds[countryCode], countryName: COUNTRIES.find(c=>c.code===countryCode)?.name } });
    employerIds[e.companyName] = row.id;
  }
  // Occupations
  const occIds: Record<string, string> = {};
  for (const o of OCCUPATIONS) {
    const row = await prisma.occupation.create({ data: o });
    occIds[o.name] = row.id;
  }
  // Visas
  for (const v of VISAS) {
    await prisma.visaCategory.create({ data: { name: v.name, type: v.type, eligibility: v.eligibility, requiredDocuments: v.requiredDocuments, interviewRequirements: v.interviewRequirements, commonQuestions: v.commonQuestions, topics: v.topics, instructions: v.instructions, countryId: v.countryCode !== "*" ? countryIds[v.countryCode] : undefined } });
  }
  // Jobs
  for (const job of JOBS) {
    await prisma.job.create({ data: {
      title: job.title, occupationId: occIds[job.occupation], occupationCategory: job.occupation,
      employerId: employerIds[job.employer], countryId: countryIds[job.countryCode],
      description: job.description, responsibilities: job.responsibilities, requiredExperience: job.experience,
      requiredQualifications: job.qualifications, requiredSkills: job.skills, salary: job.salary,
      contractDuration: job.contractDuration, employmentConditions: job.conditions, workLocation: job.workLocation,
      interviewType: job.interviewType, interviewLanguage: job.interviewLanguage, status: "OPEN",
    } });
  }
  // Question bank + approved answers
  for (const q of QUESTIONS) {
    const row = await prisma.question.create({ data: {
      text: q.text, category: q.category, interviewType: q.interviewType, difficulty: q.difficulty,
      occupationId: q.occupation ? occIds[q.occupation] : undefined,
      countryId: q.countryCode ? countryIds[q.countryCode] : undefined,
      language: "English", expectedAnswer: q.expectedAnswer, alternativeAnswers: j([]),
      evaluationCriteria: "Relevance, accuracy, completeness, professional knowledge, communication, consistency (semantic — meaning, not exact wording).",
      maxScore: 10, followUpQuestions: j(q.followUps), source: "MANUAL", isApproved: true, isActive: true,
    } });
    await prisma.approvedAnswer.create({ data: {
      questionId: row.id, mainAnswer: q.expectedAnswer, alternativeAnswers: j([]), keyPoints: j(q.keyPoints),
      requiredInfo: q.keyPoints.join("; "), incorrectInfo: "Information contradicting the applicant's own documents/contract, or claiming qualifications/experience not held.",
      criteria: "Award credit for meaning-equivalent correct points; do not require exact wording.", version: 1,
    } });
  }
  // System settings (scoring weights, Sarah scripts — all configurable)
  const settings: Record<string, unknown> = {
    scoringWeights: { relevance: 20, accuracy: 25, completeness: 15, professionalKnowledge: 15, communication: 15, consistency: 10 },
    sarah: {
      greeting: "Good morning. Welcome to your interview session. My name is Sarah. I will be conducting your mock interview today. Please make sure that your microphone and camera are working properly. Are you ready to begin?",
      introduction: "Please introduce yourself and briefly explain your professional background and work experience.",
      closing: "Thank you for participating in this interview. Your responses have been recorded for evaluation. We appreciate your time. Have a nice day.",
    },
    interview: { linkTtlHours: 72, maxQuestions: 12, passMark: 60 },
    branding: { company: "First Class Employment (Private) Limited", product: "FCAI – First Class AI" },
  };
  for (const [key, value] of Object.entries(settings)) {
    await prisma.systemSetting.upsert({ where: { key }, update: { value: JSON.stringify(value) }, create: { key, value: JSON.stringify(value) } });
  }
  // WordPress API config placeholder (secret comes from env, never seeded in plaintext UI)
  await prisma.apiConfiguration.create({ data: { provider: "WORDPRESS", name: "WordPress integration (firstclassemployment.com <-> fcai.firstclassemployment.com)", configJson: JSON.stringify({ wpSiteUrl: "https://firstclassemployment.com", baseUrl: "https://fcai.firstclassemployment.com", apiBaseUrl: "https://fcai.firstclassemployment.com", auth: "WORDPRESS_API_KEY env / Settings", note: "Integrated pair: WordPress plugin on apex https://firstclassemployment.com <-> FCAI central API on https://fcai.firstclassemployment.com. Point fcai subdomain DNS/hosting to the FCAI server (HTTPS) to go live; until then local testing uses http://localhost:3000." }), isActive: true } });
  console.log(`Seeded: ${COUNTRIES.length} countries, ${EMPLOYERS.length} employers, ${OCCUPATIONS.length} occupations, ${VISAS.length} visas, ${JOBS.length} jobs, ${QUESTIONS.length} questions.`);
}
main().then(async () => { await prisma.$disconnect(); process.exit(0); }).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
