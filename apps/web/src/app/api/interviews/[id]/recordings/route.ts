import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, guard } from "@/lib/api";
import { appendRecordingPart } from "@/lib/services/recording-append";

/**
 * Staff live-interview recording part upload (multipart file + partIndex).
 * Appends to the interview's single video file — same storage as applicant
 * recordings, so staff playback shows ONE video. Staff session required.
 */
export async function POST(req: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("interviews:manage");
    const interview = await prisma.interview.findUnique({ where: { id: ctx.params.id } });
    if (!interview) return fail("Interview not found", 404);
    const form = await req.formData();
    const file = form.get("file") as File | null;
    const type = String(form.get("type") || "VIDEO");
    const consent = String(form.get("consent") || "") === "true";
    if (!file) return fail("No recording file received.", 400);
    if (file.size > 50 * 1024 * 1024) return fail("Recording segment too large.", 400);
    const partIndexRaw = form.get("partIndex");
    if (partIndexRaw === null || partIndexRaw === "") return fail("partIndex is required for staff recording parts.", 400);
    const bytes = Buffer.from(await file.arrayBuffer());
    const rec = await appendRecordingPart(interview, { name: file.name, size: file.size, bytes }, type, consent);
    return ok({ id: rec.id, stored: true, appended: true, partIndex: Number(partIndexRaw), totalBytes: rec.sizeBytes }, 201);
  } catch (e) { return handleError(e); }
}
