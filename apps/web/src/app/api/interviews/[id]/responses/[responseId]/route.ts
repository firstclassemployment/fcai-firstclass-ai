import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit } from "@/lib/auth";

/** Edit an applicant answer recorded in this interview (staff correction, e.g. transcription fix; audited). */
export async function PUT(req: Request, ctx: { params: { id: string; responseId: string } }) {
  try {
    const u = await guard("interviews:manage");
    const b = await jsonBody(req);
    if (typeof b.answerText !== "string") return fail("answerText is required", 400);
    const resp = await prisma.interviewResponse.findFirst({ where: { id: ctx.params.responseId, interviewId: ctx.params.id } });
    if (!resp) return fail("Answer not found in this interview", 404);
    const updated = await prisma.interviewResponse.update({ where: { id: resp.id }, data: { answerText: b.answerText } });
    await audit(u.id, "EDIT_INTERVIEW_RESPONSE", "InterviewResponse", resp.id, `interview=${ctx.params.id} order=${resp.order}`);
    return ok(updated);
  } catch (e) { return handleError(e); }
}

/**
 * Delete one recorded answer (and its AI evaluation) from this interview.
 * The question itself stays (shown as not answered); response orders are kept
 * as-is so later answers stay aligned with their questions.
 */
export async function DELETE(_r: Request, ctx: { params: { id: string; responseId: string } }) {
  try {
    const u = await guard("interviews:manage");
    const resp = await prisma.interviewResponse.findFirst({ where: { id: ctx.params.responseId, interviewId: ctx.params.id } });
    if (!resp) return fail("Answer not found in this interview", 404);
    await prisma.interviewEvaluation.deleteMany({ where: { responseId: resp.id } }).catch(() => null);
    await prisma.interviewResponse.delete({ where: { id: resp.id } });
    const evs = await prisma.interviewEvaluation.findMany({ where: { interviewId: ctx.params.id, score: { not: null } } });
    const overall = evs.length ? Math.round((evs.reduce((s, e) => s + (e.score || 0), 0) / evs.length) * 10) / 10 : null;
    await prisma.interview.update({ where: { id: ctx.params.id }, data: { overallScore: overall } }).catch(() => null);
    await prisma.interviewReport.deleteMany({ where: { interviewId: ctx.params.id } }).catch(() => null);
    await audit(u.id, "DELETE_INTERVIEW_RESPONSE", "InterviewResponse", resp.id, `interview=${ctx.params.id} order=${resp.order}`);
    return ok({ deleted: true });
  } catch (e) { return handleError(e); }
}
