import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, guard } from "@/lib/api";

/**
 * Staff live-watch feed for an in-progress mock interview: latest applicant
 * presence (Sarah speaking/listening, live recognized answer text, current
 * question), Q&A so far, and the (growing) recording metadata. Staff watch
 * silently — no camera/mic, and nothing is shown to the applicant.
 */
export async function GET(_req: Request, ctx: { params: { id: string } }) {
  try {
    await guard("dashboard:view");
    const interview = await prisma.interview.findFirst({
      where: { OR: [{ id: ctx.params.id }, { reference: ctx.params.id }] },
      select: {
        id: true, reference: true, status: true, type: true, mode: true, language: true,
        startedAt: true, scheduledAt: true, completedAt: true,
        applicant: { select: { fullName: true, applicantCode: true } },
        questions: { orderBy: { order: "asc" }, select: { order: true, text: true } },
        responses: { orderBy: { order: "asc" }, select: { order: true, answerText: true, createdAt: true } },
        recordings: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, sizeBytes: true, type: true, createdAt: true, consentGiven: true } },
      },
    });
    if (!interview) return fail("Interview not found", 404);
    let presence: any = null;
    try {
      const row = await prisma.systemSetting.findUnique({ where: { key: `watch:${interview.id}` } });
      if (row) presence = JSON.parse(row.value);
    } catch { /* no presence yet */ }
    const ageSec = presence?.ts ? Math.max(0, Math.round((Date.now() - presence.ts) / 1000)) : null;
    const live = ageSec !== null && ageSec <= 15;
    return ok({
      interview: {
        id: interview.id, reference: interview.reference, status: interview.status, type: interview.type,
        mode: interview.mode, language: interview.language, startedAt: interview.startedAt,
        scheduledAt: interview.scheduledAt, completedAt: interview.completedAt,
        applicant: interview.applicant,
      },
      presence: live ? presence : null,
      presenceStale: presence && !live ? presence : null,
      presenceAgeSec: ageSec,
      currentQuestion: presence?.order ? (interview.questions.find((q) => q.order === presence.order) || null) : null,
      questions: interview.questions,
      responses: interview.responses,
      recording: interview.recordings[0] || null,
      totalQuestions: interview.questions.length,
      answeredCount: interview.responses.length,
    });
  } catch (e) { return handleError(e); }
}
