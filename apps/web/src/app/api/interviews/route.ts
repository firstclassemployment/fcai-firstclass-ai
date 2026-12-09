
import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, pagination, guard } from "@/lib/api";
import { audit, maskPassport } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { createInterview } from "@/lib/services/interview";
import { randomToken } from "@/lib/interview-ref";
import { sha256Hex } from "@/lib/auth";
const INCLUDE = { applicant: true, employer: true, country: true, job: true, visaCategory: true, assignedStaff: { select: { id: true, fullName: true, email: true } }, _count: { select: { responses: true, questions: true, recordings: true } } } as const;
function shape(i: any, can: boolean) { const { tokenHash, ...rest } = i || {}; return { ...rest, applicant: i.applicant ? { ...i.applicant, passportNumber: can ? i.applicant.passportNumber : maskPassport(i.applicant.passportNumber) } : i.applicant }; }
export async function GET(req: Request) {
  try {
    const u = await guard("dashboard:view");
    const { page, pageSize, q, skip } = pagination(req);
    const url = new URL(req.url);
    const where: any = {};
    if (q) where.OR = [{ reference: { contains: q } }, { applicant: { fullName: { contains: q } } }, { applicant: { applicantCode: { contains: q } } }];
    if (url.searchParams.get("status")) where.status = url.searchParams.get("status");
    const staffOnly = !hasPermission(u.role, "SUPER_ADMIN") && !hasPermission(u.role, "ADMIN");
    if (staffOnly && u.role === "EMPLOYER_USER") where.employerId = (u as any).employerId || "__none__";
    const [items, total] = await Promise.all([
      prisma.interview.findMany({ where, skip, take: pageSize, orderBy: { createdAt: "desc" }, include: INCLUDE }),
      prisma.interview.count({ where }),
    ]);
    const can = hasPermission(u.role, "applicants:passport");
    return ok({ items: items.map(i => shape(i, can)), total, page, pageSize });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const u = await guard("interviews:manage");
    const b = await jsonBody(req);
    if (!b.applicantId) return fail("applicantId is required", 400);
    const { interview, link, questionCount } = await createInterview({ ...b, createdById: u.id });
    await audit(u.id, "CREATE_INTERVIEW", "Interview", interview.id, interview.reference);
    await prisma.notification.create({ data: { userId: b.assignedStaffId || u.id, title: "Interview created", message: `${interview.reference} for ${questionCount} questions. Link generated.` } });
    return ok({ ...shape(interview, hasPermission(u.role, "applicants:passport")), link, questionCount }, 201);
  } catch (e) { return handleError(e); }
}
