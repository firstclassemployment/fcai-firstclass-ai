import { prisma } from "@/lib/prisma";
import { loadInterview, tokenFrom } from "@/lib/services/public-interview";
import { ok, fail, handleError, jsonBody } from "@/lib/api";
import { sarahOpening } from "@/lib/services/interview";
export async function POST(req: Request, ctx: { params: { ref: string } }) {
  try {
    const b = await jsonBody(req);
    const interview = await loadInterview(ctx.params.ref, tokenFrom(req, b));
    if (!interview) return fail("Invalid or expired interview link.", 401);
    if (interview.status === "COMPLETED" || interview.status === "REVIEWED") return fail("This interview has already been completed.", 403);
    if (interview.status === "CANCELLED") return fail("This interview has been cancelled.", 403);
    if (!interview.startedAt) await prisma.interview.update({ where: { id: interview.id }, data: { startedAt: new Date(), status: "STARTED" } });
    else await prisma.interview.update({ where: { id: interview.id }, data: { status: "IN_PROGRESS" } });
    const opening = sarahOpening(interview);
    const first = interview.questions[0];
    let interviewSettings = { autoSubmitVoice: true, autoSubmitPauseSec: 10, voiceOnly: true, ttsEnabled: true, showTtsControls: true };
    const setting = await prisma.systemSetting.findUnique({ where: { key: "interview" } });
    if (setting) { try { interviewSettings = { ...interviewSettings, ...JSON.parse(setting.value) }; } catch { /* defaults */ } }
    return ok({
      ...opening, reference: interview.reference, interviewSettings,
      applicantName: interview.applicant.fullName, mode: interview.mode, type: interview.type, language: interview.language,
      totalQuestions: interview.questions.length,
      currentQuestion: first ? { order: 1, text: first.text } : null,
      alreadyAnswered: interview.responses.length,
    });
  } catch (e) { return handleError(e); }
}
