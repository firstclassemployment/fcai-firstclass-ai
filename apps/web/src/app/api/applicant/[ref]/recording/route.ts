import { prisma } from "@/lib/prisma";
import { loadInterview, tokenFrom } from "@/lib/services/public-interview";
import { ok, fail, handleError } from "@/lib/api";
import { mkdir, writeFile, appendFile } from "fs/promises";
import path from "path";
import { storagePath } from "@/lib/storage";

/**
 * Private recording upload. Staff playback is one video per interview:
 * the applicant portal sends consecutive parts (same continuous MediaRecorder
 * stream) with partIndex=0..N — the server APPENDS them in order to a single
 * file and keeps a single InterviewRecording row, so concatenating the parts
 * is byte-identical to one whole-interview recording.
 * Legacy uploads without partIndex keep the old separate-file behaviour.
 */
export async function POST(req: Request, ctx: { params: { ref: string } }) {
  try {
    const url = new URL(req.url);
    const token = url.searchParams.get("token") || req.headers.get("x-interview-token");
    const interview = await loadInterview(ctx.params.ref, token);
    if (!interview) return fail("Invalid or expired interview link.", 401);
    const form = await req.formData();
    const file = form.get("file") as File | null;
    const type = String(form.get("type") || "VIDEO");
    const consent = String(form.get("consent") || "") === "true";
    if (!file) return fail("No recording file received.", 400);
    if (file.size > 50 * 1024 * 1024) return fail("Recording segment too large.", 400);
    const bytes = Buffer.from(await file.arrayBuffer());
    const dir = storagePath("recordings", interview.reference); // persistent (survives redeploys)
    await mkdir(dir, { recursive: true });

    const partIndexRaw = form.get("partIndex");
    if (partIndexRaw !== null && partIndexRaw !== "") {
      const ext = /\.mp4$/i.test(file.name) ? "mp4" : "webm"; // iPhone Safari records MP4, Chrome WebM
      const singleName = `interview-${interview.reference.replace(/[^A-Za-z0-9-]/g, "")}.${ext}`;
      const filePath = `recordings/${interview.reference}/${singleName}`;
      await appendFile(path.join(dir, singleName), bytes);
      const existing = await prisma.interviewRecording.findFirst({
        where: { interviewId: interview.id, filePath },
        orderBy: { createdAt: "asc" },
      });
      let rec;
      if (existing) {
        rec = await prisma.interviewRecording.update({
          where: { id: existing.id },
          data: { sizeBytes: { increment: file.size }, consentGiven: consent || existing.consentGiven },
        });
      } else {
        rec = await prisma.interviewRecording.create({
          data: { interviewId: interview.id, type, filePath, sizeBytes: file.size, consentGiven: consent },
        });
      }
      return ok({ id: rec.id, stored: true, appended: true, partIndex: Number(partIndexRaw), totalBytes: rec.sizeBytes }, 201);
    }

    // Legacy single-file upload (no partIndex)
    const name = `${Date.now()}-${type.toLowerCase()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    await writeFile(path.join(dir, name), bytes);
    const rec = await prisma.interviewRecording.create({ data: { interviewId: interview.id, type, filePath: `recordings/${interview.reference}/${name}`, sizeBytes: file.size, consentGiven: consent } });
    return ok({ id: rec.id, stored: true }, 201);
  } catch (e) { return handleError(e); }
}
