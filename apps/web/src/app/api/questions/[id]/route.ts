
import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { stringifyList } from "@/lib/api";
const s = (v: any): any => (v === "" || v === undefined || v === null ? undefined : String(v));
const INCLUDE = { occupation: true, country: true, employer: true, visaCategory: true, approvedAnswers: { orderBy: { version: "desc" as const } } } as const;
export async function GET(_r: Request, ctx: { params: { id: string } }) {
  try { await guard("dashboard:view"); const item = await prisma.question.findUnique({ where: { id: ctx.params.id }, include: INCLUDE }); if (!item) return fail("Not found", 404); return ok(item); } catch (e) { return handleError(e); }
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
    return ok(updated);
  } catch (e) { return handleError(e); }
}
export async function DELETE(_r: Request, ctx: { params: { id: string } }) {
  try { const u = await guard("questions:manage"); await prisma.question.delete({ where: { id: ctx.params.id } }); await audit(u.id, "DELETE_QUESTION", "Question", ctx.params.id); return ok({ deleted: true }); } catch (e) { return handleError(e); }
}
