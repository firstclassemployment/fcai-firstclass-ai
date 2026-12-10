import { prisma } from "@/lib/prisma";
import { loadInterview, tokenFrom } from "@/lib/services/public-interview";
import { ok, fail, handleError, jsonBody } from "@/lib/api";
import { summariseInterview } from "@/lib/ai/evaluate";
import { SARAH_DEFAULTS } from "@/lib/ai/sarah";
export async function POST(req: Request, ctx: { params: { ref: string } }) {
  try {
    const b = await jsonBody(req);
    const interview = await loadInterview(ctx.params.ref, tokenFrom(req, b));
    if (!interview) return fail("Invalid or expired interview link.", 401);
    if (interview.status === "COMPLETED" || interview.status === "REVIEWED") return ok({ alreadyCompleted: true, closing: SARAH_DEFAULTS.closing, reference: interview.reference });
    const evals = await prisma.interviewEvaluation.findMany({ where: { interviewId: interview.id }, include: { response: true } });
    const overall = evals.length ? Math.round((evals.reduce((s, e) => s + (e.score || 0), 0) / evals.length) * 10) / 10 : null;
    const durationSec = interview.startedAt ? Math.round((Date.now() - interview.startedAt.getTime()) / 1000) : null;
    // FAST CONFIRMATION: mark completed + overall immediately; the AI summary
    // (LLM call can take tens of seconds) is generated in the background and stored moments later.
    await prisma.interview.update({ where: { id: interview.id }, data: {
      status: "COMPLETED", completedAt: new Date(), durationSec: durationSec || undefined, overallScore: overall || undefined,
      result: overall === null ? null : overall >= 70 ? "PASS_RECOMMENDED" : overall >= 50 ? "BORDERLINE_REVIEW" : "DEVELOPMENT_RECOMMENDED",
    } });
    await prisma.interviewReport.upsert({
      where: { interviewId: interview.id },
      update: {},
      create: { interviewId: interview.id, summary: "Evaluation summary is being generated…" },
    }).catch(() => null);
    void summariseInterview({
      applicantName: interview.applicant.fullName, jobTitle: interview.job?.title || interview.occupationName,
      items: evals.filter(e => e.response).map(e => ({ question: e.response!.questionText, answer: e.response!.answerText, score: e.score || 0 })),
    }).then(async (summary) => {
      await prisma.interview.update({ where: { id: interview.id }, data: { strengths: JSON.stringify(summary.strengths), improvements: JSON.stringify(summary.improvements) } }).catch(() => null);
      await prisma.interviewReport.upsert({ where: { interviewId: interview.id }, update: { summary: summary.summary, strengths: JSON.stringify(summary.strengths), improvements: JSON.stringify(summary.improvements) }, create: { interviewId: interview.id, summary: summary.summary, strengths: JSON.stringify(summary.strengths), improvements: JSON.stringify(summary.improvements) } }).catch(() => null);
    }).catch(() => null);
    return ok({ completed: true, reference: interview.reference, closing: SARAH_DEFAULTS.closing, overallScore: overall, advisoryNote: "Your responses have been recorded for evaluation by First Class Employment staff." });
  } catch (e) { return handleError(e); }
}
