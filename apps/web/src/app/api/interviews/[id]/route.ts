
import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit, maskPassport, sha256Hex } from "@/lib/auth";
import { randomToken } from "@/lib/interview-ref";
import { hasPermission } from "@/lib/rbac";
import { parseScheduledAt } from "@/lib/services/interview";
const INCLUDE = {
  applicant: true, employer: true, country: true, job: { include: { occupation: true } }, visaCategory: true,
  assignedStaff: { select: { id: true, fullName: true, email: true } },
  questions: { orderBy: { order: "asc" as const }, include: { question: { include: { approvedAnswers: true } } } },
  responses: { orderBy: { order: "asc" as const }, include: { evaluation: true } },
  evaluations: { include: { response: true } }, recordings: true, report: true,
} as const;
function shape(i: any, can: boolean) { const { tokenHash, ...rest } = i || {}; return { ...rest, applicant: i.applicant ? { ...i.applicant, passportNumber: can ? i.applicant.passportNumber : maskPassport(i.applicant.passportNumber) } : i.applicant }; }
export async function GET(_r: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("dashboard:view");
    const item = await prisma.interview.findFirst({ where: { OR: [{ id: ctx.params.id }, { reference: ctx.params.id }] }, include: INCLUDE });
    if (!item) return fail("Interview not found", 404);
    return ok(shape(item, hasPermission(u.role, "applicants:passport")));
  } catch (e) { return handleError(e); }
}
export async function PUT(req: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("interviews:manage"); const b = await jsonBody(req);
    const data: any = {};
    if (b.status) data.status = String(b.status);
    if (b.staffRemarks !== undefined) data.staffRemarks = String(b.staffRemarks);
    if (b.result !== undefined) data.result = String(b.result);
    if (b.assignedStaffId !== undefined) data.assignedStaffId = b.assignedStaffId || null;
    if (b.scheduledAt !== undefined) data.scheduledAt = b.scheduledAt ? parseScheduledAt(String(b.scheduledAt)) : null;
    if (b.regenerateLink) {
      const token = randomToken(24);
      data.tokenHash = sha256Hex(token);
      data.tokenExpiresAt = new Date(Date.now() + Number(process.env.INTERVIEW_TOKEN_TTL_HOURS || 72) * 3600 * 1000);
      data.status = "LINK_GENERATED";
      const updated = await prisma.interview.update({ where: { id: ctx.params.id }, data, include: INCLUDE });
      await audit(u.id, "REGENERATE_INTERVIEW_LINK", "Interview", ctx.params.id);
      const base = (process.env.INTERVIEW_LINK_BASE || `${process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "https://fcai.firstclassemployment.com"}/ai-interview`).replace(/\/$/, "");
      return ok({ ...shape(updated, hasPermission(u.role, "applicants:passport")), link: `${base}/${updated.reference}?token=${token}` });
    }
    const updated = await prisma.interview.update({ where: { id: ctx.params.id }, data, include: INCLUDE });
    await audit(u.id, "UPDATE_INTERVIEW", "Interview", ctx.params.id);
    return ok(shape(updated, hasPermission(u.role, "applicants:passport")));
  } catch (e) { return handleError(e); }
}
export async function DELETE(_r: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("interviews:manage");
    const interview = await prisma.interview.findUnique({ where: { id: ctx.params.id }, select: { id: true, reference: true, recordings: { select: { filePath: true } } } });
    if (!interview) return fail("Interview not found", 404);
    await prisma.interview.delete({ where: { id: ctx.params.id } });
    // Best-effort: remove private recording files (DB rows cascade with the interview)
    try {
      const { unlink } = await import("fs/promises");
      const { storageCandidates } = await import("@/lib/storage");
      for (const r of interview.recordings || []) {
        for (const full of storageCandidates(...r.filePath.split("/"))) {
          await unlink(full).catch(() => null);
        }
      }
    } catch { /* files may already be gone */ }
    await audit(u.id, "DELETE_INTERVIEW", "Interview", ctx.params.id, interview.reference);
    return ok({ deleted: true });
  } catch (e) { return handleError(e); }
}
