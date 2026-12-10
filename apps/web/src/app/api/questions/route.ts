
import { prisma } from "@/lib/prisma";
import { ok, handleError, jsonBody, pagination, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { stringifyList, parseJsonArray } from "@/lib/api";
import { getPinnedQuestionIds, setQuestionPinned } from "@/lib/services/pinned-questions";
const s = (v: any): any => (v === "" || v === undefined || v === null ? undefined : String(v));
const INCLUDE = { occupation: true, country: true, employer: true, visaCategory: true, approvedAnswers: true, _count: { select: { approvedAnswers: true } } } as const;
export async function GET(req: Request) {
  try {
    await guard("dashboard:view");
    const { page, pageSize, q, skip } = pagination(req);
    const url = new URL(req.url);
    const where: any = {};
    if (q) where.OR = [{ text: { contains: q } }, { category: { contains: q } }];
    if (url.searchParams.get("occupationId")) where.occupationId = url.searchParams.get("occupationId");
    if (url.searchParams.get("category")) where.category = url.searchParams.get("category");
    if (url.searchParams.get("isActive") !== null && url.searchParams.get("isActive")) where.isActive = url.searchParams.get("isActive") === "true";
    const pinnedIds = await getPinnedQuestionIds().catch(() => [] as string[]);
    if (url.searchParams.get("pinnedOnly") === "true") where.id = { in: pinnedIds.length ? pinnedIds : ["__none__"] };
    const pinnedSet = new Set(pinnedIds);
    // 📌 Pinned questions on top: pinned first (in pin order), then the rest by creation date — across all pages.
    const sortPinnedFirst = (rows: any[]) => {
      const rank = new Map(pinnedIds.map((id, i) => [id, i]));
      return [...rows].sort((a, b) => {
        const ra = rank.has(a.id) ? rank.get(a.id)! : Number.MAX_SAFE_INTEGER;
        const rb = rank.has(b.id) ? rank.get(b.id)! : Number.MAX_SAFE_INTEGER;
        if (ra !== rb) return ra - rb;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });
    };
    let items: any[]; let total: number;
    if (pinnedIds.length && url.searchParams.get("pinnedOnly") !== "true") {
      const [all, count] = await Promise.all([
        prisma.question.findMany({ where, orderBy: { createdAt: "asc" }, include: INCLUDE }),
        prisma.question.count({ where }),
      ]);
      total = count;
      items = sortPinnedFirst(all).slice(skip, skip + pageSize);
    } else {
      [items, total] = await Promise.all([
        prisma.question.findMany({ where, skip, take: pageSize, orderBy: { createdAt: "asc" }, include: INCLUDE }),
        prisma.question.count({ where }),
      ]);
      if (pinnedIds.length) items = sortPinnedFirst(items);
    }
    const annotated = items.map((i: any) => ({ ...i, pinned: pinnedSet.has(i.id) }));
    return ok({ items: annotated, total, page, pageSize, pinnedIds });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const u = await guard("questions:manage");
    const b = await jsonBody(req);
    if (!b.text) return ok({ success: false, error: "Question text required" }, 400);
    const q = await prisma.question.create({ data: {
      text: s(b.text), category: s(b.category), countryId: s(b.countryId), employerId: s(b.employerId), occupationId: s(b.occupationId), visaCategoryId: s(b.visaCategoryId),
      interviewType: s(b.interviewType), language: s(b.language) || "English", difficulty: s(b.difficulty) || "MEDIUM",
      expectedAnswer: s(b.expectedAnswer), alternativeAnswers: stringifyList(b.alternativeAnswers), evaluationCriteria: s(b.evaluationCriteria),
      maxScore: Number(b.maxScore || 10), followUpQuestions: stringifyList(b.followUpQuestions),
      source: s(b.source) || "MANUAL", isApproved: b.isApproved !== false, isActive: b.isActive !== false,
    }, include: INCLUDE });
    if (b.approvedAnswer || b.mainAnswer) {
      await prisma.approvedAnswer.create({ data: { questionId: q.id, mainAnswer: String(b.mainAnswer || b.approvedAnswer), alternativeAnswers: stringifyList(b.alternativeAnswers), keyPoints: stringifyList(b.keyPoints), requiredInfo: s(b.requiredInfo), incorrectInfo: s(b.incorrectInfo), criteria: s(b.criteria), referenceDocs: s(b.referenceDocs), version: 1 } });
    }
    await audit(u.id, "CREATE_QUESTION", "Question", q.id);
    const created = await prisma.question.findUnique({ where: { id: q.id }, include: INCLUDE });
    if (b.pinned === true) { await setQuestionPinned(q.id, true).catch(() => null); return ok({ ...created, pinned: true }, 201); }
    return ok(created, 201);
  } catch (e) { return handleError(e); }
}
