
import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
/** Human review: correct/approve AI evaluations. AI scores are advisory — a reviewer finalises. */
export async function POST(req: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("evaluations:review"); const b = await jsonBody(req);
    const interview = await prisma.interview.findUnique({ where: { id: ctx.params.id } });
    if (!interview) return fail("Interview not found", 404);
    if (Array.isArray(b.evaluations)) {
      for (const ev of b.evaluations) {
        if (!ev.id) continue;
        await prisma.interviewEvaluation.update({ where: { id: ev.id }, data: {
          score: ev.score !== undefined ? Number(ev.score) : undefined,
          humanReviewStatus: ev.humanReviewStatus || "CORRECTED", reviewerId: u.id, reviewerComment: ev.reviewerComment ? String(ev.reviewerComment) : undefined,
        } }).catch(() => null);
      }
    }
    const updated = await prisma.interview.update({ where: { id: ctx.params.id }, data: {
      staffRemarks: b.staffRemarks !== undefined ? String(b.staffRemarks) : undefined,
      result: b.result !== undefined ? String(b.result) : undefined,
      status: b.finalise ? "REVIEWED" : interview.status,
    }, include: { evaluations: true } });
    // Recompute overall from (possibly corrected) evaluations
    const evs = await prisma.interviewEvaluation.findMany({ where: { interviewId: ctx.params.id, score: { not: null } } });
    if (evs.length) await prisma.interview.update({ where: { id: ctx.params.id }, data: { overallScore: evs.reduce((s, e) => s + (e.score || 0), 0) / evs.length } });
    await audit(u.id, "REVIEW_INTERVIEW", "Interview", ctx.params.id, b.finalise ? "finalised" : "updated");
    const { tokenHash, ...safeUpdated } = updated as any; return ok(safeUpdated);
  } catch (e) { return handleError(e); }
}
