import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit } from "@/lib/auth";

async function recomputeOverall(interviewId: string) {
  const evs = await prisma.interviewEvaluation.findMany({ where: { interviewId, score: { not: null } } });
  const overall = evs.length ? Math.round((evs.reduce((s, e) => s + (e.score || 0), 0) / evs.length) * 10) / 10 : null;
  await prisma.interview.update({ where: { id: interviewId }, data: { overallScore: overall } }).catch(() => null);
}

/** Edit the snapshot text of a question asked in this interview (staff correction; audited). */
export async function PUT(req: Request, ctx: { params: { id: string; questionId: string } }) {
  try {
    const u = await guard("interviews:manage");
    const b = await jsonBody(req);
    const text = String(b.text || "").trim();
    if (!text) return fail("Question text is required", 400);
    const iq = await prisma.interviewQuestion.findFirst({ where: { id: ctx.params.questionId, interviewId: ctx.params.id } });
    if (!iq) return fail("Question not found in this interview", 404);
    const updated = await prisma.interviewQuestion.update({ where: { id: iq.id }, data: { text } });
    // Keep the matching response's question snapshot in step (same order)
    await prisma.interviewResponse.updateMany({ where: { interviewId: ctx.params.id, order: iq.order }, data: { questionText: text } }).catch(() => null);
    await audit(u.id, "EDIT_INTERVIEW_QUESTION", "InterviewQuestion", iq.id, `interview=${ctx.params.id} order=${iq.order}`);
    return ok(updated);
  } catch (e) { return handleError(e); }
}

/**
 * Delete a previously asked question from this interview — together with its
 * answer and AI evaluation (same order). Remaining questions/responses are
 * renumbered, the overall score is recomputed and the (now stale) report cleared.
 */
export async function DELETE(_r: Request, ctx: { params: { id: string; questionId: string } }) {
  try {
    const u = await guard("interviews:manage");
    const iq = await prisma.interviewQuestion.findFirst({ where: { id: ctx.params.questionId, interviewId: ctx.params.id } });
    if (!iq) return fail("Question not found in this interview", 404);
    const order = iq.order;
    const resp = await prisma.interviewResponse.findFirst({ where: { interviewId: ctx.params.id, order } });
    if (resp) {
      await prisma.interviewEvaluation.deleteMany({ where: { responseId: resp.id } }).catch(() => null);
      await prisma.interviewResponse.delete({ where: { id: resp.id } }).catch(() => null);
    }
    await prisma.interviewQuestion.delete({ where: { id: iq.id } });
    // Renumber everything after the gap so questions stay aligned with responses by order
    const restQ = await prisma.interviewQuestion.findMany({ where: { interviewId: ctx.params.id, order: { gt: order } }, orderBy: { order: "asc" } });
    for (const q of restQ) await prisma.interviewQuestion.update({ where: { id: q.id }, data: { order: q.order - 1 } });
    const restR = await prisma.interviewResponse.findMany({ where: { interviewId: ctx.params.id, order: { gt: order } }, orderBy: { order: "asc" } });
    for (const r of restR) await prisma.interviewResponse.update({ where: { id: r.id }, data: { order: r.order - 1 } });
    await recomputeOverall(ctx.params.id);
    // The generated summary no longer matches the interview — clear it so staff regenerate from the Report tab flow
    await prisma.interviewReport.deleteMany({ where: { interviewId: ctx.params.id } }).catch(() => null);
    await audit(u.id, "DELETE_INTERVIEW_QUESTION", "InterviewQuestion", iq.id, `interview=${ctx.params.id} order=${order} hadResponse=${!!resp}`);
    return ok({ deleted: true, renumberedFrom: order });
  } catch (e) { return handleError(e); }
}
