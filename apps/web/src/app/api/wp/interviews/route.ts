
import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody } from "@/lib/api";
import { createInterview } from "@/lib/services/interview";
import { nextApplicantCode } from "@/lib/interview-ref";
/** WordPress (JobApp.lk) integration API. Auth: X-FCAI-API-Key header vs WORDPRESS_API_KEY env or DB setting. Never exposed to frontend JS. */
async function wpAuth(req: Request): Promise<boolean> {
  const key = req.headers.get("x-fcai-api-key") || req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!key) return false;
  if (process.env.WORDPRESS_API_KEY && key === process.env.WORDPRESS_API_KEY) return true;
  const setting = await prisma.systemSetting.findUnique({ where: { key: "wordpressApiKey" } });
  if (setting) { try { return JSON.parse(setting.value) === key; } catch { return setting.value === key; } }
  return false;
}
export async function GET(req: Request) {
  try {
    if (!(await wpAuth(req))) return fail("Invalid WordPress API key", 401);
    const url = new URL(req.url);
    const reference = url.searchParams.get("reference");
    const status = url.searchParams.get("status");
    if (reference) {
      const i = await prisma.interview.findUnique({ where: { reference }, include: { applicant: { select: { fullName: true, applicantCode: true } }, evaluations: { select: { score: true } }, report: true } });
      if (!i) return fail("Interview not found", 404);
      return ok({ reference: i.reference, status: i.status, overallScore: i.overallScore, result: i.result, applicant: i.applicant, completedAt: i.completedAt, summary: i.report?.summary || null });
    }
    const where: any = status ? { status } : {};
    const items = await prisma.interview.findMany({ where, take: 50, orderBy: { createdAt: "desc" }, select: { reference: true, status: true, overallScore: true, result: true, createdAt: true, applicant: { select: { fullName: true, applicantCode: true } } } });
    return ok(items);
  } catch (e) { return handleError(e); }
}
/** Create (or find-by-passport) applicant + interview from JobApp.lk. Returns the secure applicant link ONCE. */
export async function POST(req: Request) {
  try {
    if (!(await wpAuth(req))) return fail("Invalid WordPress API key", 401);
    const b = await jsonBody(req);
    if (!b.fullName) return fail("fullName is required", 400);
    let applicant = b.passportNumber ? await prisma.applicant.findFirst({ where: { passportNumber: String(b.passportNumber) } }) : null;
    if (!applicant) {
      applicant = await prisma.applicant.create({ data: {
        applicantCode: b.applicantCode ? String(b.applicantCode) : await nextApplicantCode(),
        fullName: String(b.fullName), passportNumber: b.passportNumber ? String(b.passportNumber) : undefined,
        telephone: b.telephone ? String(b.telephone) : undefined, email: b.email ? String(b.email) : undefined,
        dateOfBirth: b.dateOfBirth ? String(b.dateOfBirth) : undefined, nationality: b.nationality ? String(b.nationality) : undefined,
        applyingPosition: b.applyingPosition ? String(b.applyingPosition) : undefined, jobId: b.jobId || undefined,
        employerId: b.employerId || undefined, countryId: b.countryId || undefined,
        workExperience: b.workExperience ? String(b.workExperience) : undefined, qualifications: b.qualifications ? String(b.qualifications) : undefined, skills: b.skills ? String(b.skills) : undefined,
      } });
    }
    const { interview, link } = await createInterview({
      applicantId: applicant.id, employerId: b.employerId, countryId: b.countryId, jobId: b.jobId, visaCategoryId: b.visaCategoryId,
      language: b.language, type: b.type, mode: b.mode, scheduledAt: b.scheduledAt,
    });
    return ok({ reference: interview.reference, applicantCode: applicant.applicantCode, status: interview.status, link }, 201);
  } catch (e) { return handleError(e); }
}
