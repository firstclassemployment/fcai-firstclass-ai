import { prisma } from "@/lib/prisma";
import { loadInterview, tokenFrom } from "@/lib/services/public-interview";
import { ok, fail, handleError, jsonBody } from "@/lib/api";
import { evaluateAnswer, evaluateAnswerHeuristic, DEFAULT_WEIGHTS } from "@/lib/ai/evaluate";
import { sarahAcknowledge, SARAH_DEFAULTS } from "@/lib/ai/sarah";
import { parseJsonArray } from "@/lib/api";
const hits = new Map<string, { n: number; at: number }>();
export async function POST(req: Request, ctx: { params: { ref: string } }) {
  try {
    const b = await jsonBody(req);
    const token = tokenFrom(req, b);
    // simple rate limit: 60 answers / 10 min per reference
    const now = Date.now(); const rec = hits.get(ctx.params.ref) || { n: 0, at: now };
    if (now - rec.at > 600000) { rec.n = 0; rec.at = now; }
    if (++rec.n > 60) return fail("Too many requests. Please slow down.", 429);
    hits.set(ctx.params.ref, rec);
    const interview = await loadInterview(ctx.params.ref, token);
    if (!interview) return fail("Invalid or expired interview link.", 401);
    if (["COMPLETED","REVIEWED","CANCELLED"].includes(interview.status)) return fail("This interview is closed.", 403);
    const answer = String(b.answer || "").trim();
    if (!answer) return fail("Please provide an answer.", 400);
    const order = interview.responses.length + 1;
    const current = interview.questions[order - 1];
    if (!current) return fail("No more questions. Please complete the interview.", 400);
    const response = await prisma.interviewResponse.create({ data: { interviewId: interview.id, questionId: current.questionId || undefined, order, questionText: current.text, answerText: answer } });
    // Approved answer (latest version) for semantic evaluation — never sent to the applicant in assessment mode
    const approved = current.question?.approvedAnswers?.[0];
    const keyPoints = approved ? parseJsonArray(approved.keyPoints) : [];
    let weights = DEFAULT_WEIGHTS;
    const setting = await prisma.systemSetting.findUnique({ where: { key: "scoringWeights" } });
    if (setting) { try { weights = { ...DEFAULT_WEIGHTS, ...JSON.parse(setting.value) }; } catch {} }
    const next = interview.questions[order];
    const isLast = !next;
    const evalInput = {
      question: current.text, answer, expectedAnswer: approved?.mainAnswer || current.question?.expectedAnswer,
      keyPoints, incorrectInfo: approved?.incorrectInfo, jobTitle: interview.job?.title, visaName: interview.visaCategory?.name, countryName: interview.country?.name, weights,
    };
    const evData = (e: any) => ({
      relevance: e.relevance, accuracy: e.accuracy, completeness: e.completeness, professionalKnowledge: e.professionalKnowledge,
      communication: e.communication, consistency: e.consistency, score: e.score,
      expectedPoints: JSON.stringify(e.expectedPoints), positiveObservations: JSON.stringify(e.positiveObservations),
      missingInfo: JSON.stringify(e.missingInfo), incorrectInfo: JSON.stringify(e.incorrectInfo),
      explanation: e.explanation, suggestion: e.suggestion, engine: e.engine,
    });
    let ev;
    if (isLast) {
      // FAST FINISH: store heuristic evaluation immediately so confirmation is instant;
      // the full LLM evaluation upgrades this row in the background (long-running Node process).
      ev = evaluateAnswerHeuristic(evalInput);
      const row = await prisma.interviewEvaluation.create({ data: { interviewId: interview.id, responseId: response.id, ...evData(ev), humanReviewStatus: "PENDING" } });
      void evaluateAnswer(evalInput).then(async (llmEv) => {
        if (llmEv.engine !== "mock-heuristic") await prisma.interviewEvaluation.update({ where: { id: row.id }, data: evData(llmEv) }).catch(() => null);
      }).catch(() => null);
    } else {
      ev = await evaluateAnswer(evalInput);
      await prisma.interviewEvaluation.create({ data: { interviewId: interview.id, responseId: response.id, ...evData(ev), humanReviewStatus: "PENDING" } });
    }
    await prisma.interview.update({ where: { id: interview.id }, data: { status: "IN_PROGRESS" } });
    const practiceFeedback = interview.mode === "PRACTICE" ? { score: ev.score, suggestion: ev.suggestion, missingInfo: ev.missingInfo, explanation: ev.explanation } : null;
    if (isLast) {
      return ok({ done: true, closing: SARAH_DEFAULTS.closing, totalQuestions: interview.questions.length, practiceFeedback });
    }
    const sarah = await sarahAcknowledge(
      { applicantName: interview.applicant.fullName, occupation: interview.occupationName, jobTitle: interview.job?.title, employerName: interview.employer?.companyName, countryName: interview.country?.name, visaName: interview.visaCategory?.name, language: interview.language, interviewType: interview.type, practiceMode: interview.mode === "PRACTICE" },
      current.text, answer, next.text
    );
    return ok({
      done: false, sarahText: sarah.text, engine: sarah.engine,
      currentQuestion: { order: order + 1, text: next.text },
      progress: { answered: order, total: interview.questions.length }, practiceFeedback,
    });
  } catch (e) { return handleError(e); }
}
