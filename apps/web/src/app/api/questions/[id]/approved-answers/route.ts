
import { prisma } from "@/lib/prisma";
import { ok, handleError, jsonBody, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { stringifyList } from "@/lib/api";
const s = (v: any): any => (v === "" || v === undefined || v === null ? undefined : String(v));
export async function GET(_r: Request, ctx: { params: { id: string } }) {
  try { await guard("dashboard:view"); const items = await prisma.approvedAnswer.findMany({ where: { questionId: ctx.params.id }, orderBy: { version: "desc" } }); return ok(items); } catch (e) { return handleError(e); }
}
export async function POST(req: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("answers:manage"); const b = await jsonBody(req);
    const last = await prisma.approvedAnswer.findFirst({ where: { questionId: ctx.params.id }, orderBy: { version: "desc" } });
    const created = await prisma.approvedAnswer.create({ data: {
      questionId: ctx.params.id, mainAnswer: String(b.mainAnswer || ""), alternativeAnswers: stringifyList(b.alternativeAnswers),
      keyPoints: stringifyList(b.keyPoints), requiredInfo: s(b.requiredInfo), incorrectInfo: s(b.incorrectInfo), criteria: s(b.criteria), referenceDocs: s(b.referenceDocs),
      version: (last?.version || 0) + 1,
    } });
    await audit(u.id, "CREATE_APPROVED_ANSWER", "ApprovedAnswer", created.id, `v${created.version}`);
    return ok(created, 201);
  } catch (e) { return handleError(e); }
}
