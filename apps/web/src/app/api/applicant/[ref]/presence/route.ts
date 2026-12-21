import { prisma } from "@/lib/prisma";
import { loadInterview, tokenFrom } from "@/lib/services/public-interview";
import { ok, fail, handleError, jsonBody } from "@/lib/api";

/**
 * Applicant presence heartbeat for staff live-watch (mock interviews).
 * Stores only ephemeral state (Sarah speaking/listening, current question,
 * live recognized answer text, answered count) under `watch:<interviewId>`.
 * Nothing is shown to the applicant and staff never join the session.
 */
export async function POST(req: Request, ctx: { params: { ref: string } }) {
  try {
    const b = await jsonBody(req).catch(() => ({} as any));
    const interview = await loadInterview(ctx.params.ref, tokenFrom(req, b));
    if (!interview) return fail("Invalid or expired interview link.", 401);
    if (interview.type === "LIVE") return ok({ stored: false });
    const presence = {
      ts: Date.now(),
      speaking: !!b.speaking,
      listening: !!b.listening,
      draft: String(b.draft || "").slice(0, 2000),
      order: b.order !== null && b.order !== undefined && !isNaN(Number(b.order)) ? Number(b.order) : null,
      answered: !isNaN(Number(b.answered)) ? Number(b.answered) : (interview.responses?.length || 0),
    };
    await prisma.systemSetting.upsert({
      where: { key: `watch:${interview.id}` },
      update: { value: JSON.stringify(presence) },
      create: { key: `watch:${interview.id}`, value: JSON.stringify(presence) },
    });
    return ok({ stored: true });
  } catch (e) { return handleError(e); }
}
