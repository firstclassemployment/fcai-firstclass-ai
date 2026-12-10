
import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { stringifyList } from "@/lib/api";
import { setQuestionPinned, removePinnedQuestion } from "@/lib/services/pinned-questions";
const s = (v: any): any => (v === "" || v === undefined || v === null ? undefined : String(v));
const INCLUDE = { occupation: true, country: true, employer: true, visaCategory: true, approvedAnswers: { orderBy: { version: "desc" as const } } } as const;
export async function GET(_r: Request, ctx: { params: { id: string } }) {
  try { await guard("dashboard:view"); const item = await prisma.question.findUnique({ where: { id: ctx.params.id }, include: INCLUDE }); if (!item) return fail("Not found", 404); const { getPinnedQuestionIds } = await import("@/lib/services/pinned-questions"); const pinnedIds = await getPinnedQuestionIds().catch(() => [] as string[]); return ok({ ...item, pinned: pinnedIds.includes(item.id) }); } catch (e) { return handleError(e); }
}
export async function PUT(req: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("questions:manage"); const b = await jsonBody(req);
    const updated = await prisma.question.update({ where: { id: ctx.params.id }, data: {
      text: s(b.text), category: s(b.category), countryId: b.countryId === "" ? null : s(b.countryId), employerId: b.employerId === "" ? null : s(b.employerId),
      occupationId: b.occupationId === "" ? null : s(b.occupationId), visaCategoryId: b.visaCategoryId === "" ? null : s(b.visaCategoryId),
      interviewType: s(b.interviewType), language: s(b.language), difficulty: s(b.difficulty), expectedAnswer: s(b.expectedAnswer),
      alternativeAnswers: b.alternativeAnswers !== undefined ? stringifyList(b.alternativeAnswers) : undefined,
      evaluationCriteria: s(b.evaluationCriteria), maxScore: b.maxScore ? Number(b.maxScore) : undefined,
      followUpQuestions: b.followUpQuestions !== undefined ? stringifyList(b.followUpQuestions) : undefined,
      isApproved: typeof b.isApproved === "boolean" ? b.isApproved : undefined, isActive: typeof b.isActive === "boolean" ? b.isActive : undefined, source: s(b.source),
    }, include: INCLUDE });
    await audit(u.id, "UPDATE_QUESTION", "Question", ctx.params.id);
    // Pin / unpin (global): pinned questions are always included in new interviews.
    if (typeof b.pinned === "boolean") {
      const pinned = await setQuestionPinned(ctx.params.id, b.pinned);
      await audit(u.id, pinned ? "PIN_QUESTION" : "UNPIN_QUESTION", "Question", ctx.params.id);
      return ok({ ...updated, pinned });
    }
    return ok(updated);
  } catch (e) { return handleError(e); }
}
export async function DELETE(_r: Request, ctx: { params: { id: string } }) {
  try { const u = await guard("questions:manage"); await prisma.question.delete({ where: { id: ctx.params.id } }); await removePinnedQuestion(ctx.params.id).catch(() => null); await audit(u.id, "DELETE_QUESTION", "Question", ctx.params.id); return ok({ deleted: true }); } catch (e) { return handleError(e); }
}
