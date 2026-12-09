import { loadInterview, tokenFrom } from "@/lib/services/public-interview";
import { ok, fail, handleError, jsonBody } from "@/lib/api";
import { SARAH_DEFAULTS } from "@/lib/ai/sarah";
export async function POST(req: Request, ctx: { params: { ref: string } }) {
  try {
    const b = await jsonBody(req);
    const interview = await loadInterview(ctx.params.ref, tokenFrom(req, b));
    if (!interview) return fail("Invalid or expired interview link.", 401);
    const idx = interview.responses.length;
    const q = interview.questions[idx];
    if (!q) return fail("No current question.", 400);
    return ok({ text: `${SARAH_DEFAULTS.repeatPhrase} ${q.text}`, currentQuestion: { order: idx + 1, text: q.text } });
  } catch (e) { return handleError(e); }
}
