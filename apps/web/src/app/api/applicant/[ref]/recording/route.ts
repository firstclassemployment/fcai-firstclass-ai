import { prisma } from "@/lib/prisma";
import { loadInterview, tokenFrom } from "@/lib/services/public-interview";
import { ok, fail, handleError } from "@/lib/api";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
/** Private recording upload (800KB-ish chunks/files). Stored outside any public folder; staff playback via authenticated API. */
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
    const dir = path.join(process.cwd(), process.env.STORAGE_LOCAL_PATH || "./uploads", "recordings", interview.reference);
    await mkdir(dir, { recursive: true });
    const name = `${Date.now()}-${type.toLowerCase()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    await writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()));
    const rec = await prisma.interviewRecording.create({ data: { interviewId: interview.id, type, filePath: `recordings/${interview.reference}/${name}`, sizeBytes: file.size, consentGiven: consent } });
    return ok({ id: rec.id, stored: true }, 201);
  } catch (e) { return handleError(e); }
}
