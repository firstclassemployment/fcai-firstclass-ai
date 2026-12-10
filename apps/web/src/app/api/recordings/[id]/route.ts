
import { prisma } from "@/lib/prisma";
import { ok, fail, guard, handleError } from "@/lib/api";
import { audit } from "@/lib/auth";
import { readFile, unlink } from "fs/promises";
import path from "path";
/** Authenticated private playback/download — recordings are never publicly accessible. */
export async function GET(_r: Request, ctx: { params: { id: string } }) {
  try {
    await guard("recordings:view");
    const rec = await prisma.interviewRecording.findUnique({ where: { id: ctx.params.id } });
    if (!rec) return new Response("Not found", { status: 404 });
    const full = path.join(process.cwd(), process.env.STORAGE_LOCAL_PATH || "./uploads", rec.filePath);
    const buf = await readFile(full);
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": rec.type === "AUDIO" ? "audio/webm" : "video/webm", "Content-Disposition": `inline; filename="${path.basename(rec.filePath)}"` } });
  } catch (e) { return handleError(e); }
}
/** Permanently delete a recording (row + private file). Staff-only, audited. */
export async function DELETE(_r: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("interviews:manage");
    const rec = await prisma.interviewRecording.findUnique({ where: { id: ctx.params.id } });
    if (!rec) return fail("Recording not found", 404);
    await prisma.interviewRecording.delete({ where: { id: rec.id } });
    const full = path.join(process.cwd(), process.env.STORAGE_LOCAL_PATH || "./uploads", rec.filePath);
    await unlink(full).catch(() => null); // best-effort: row is gone even if the file was already missing
    await audit(u.id, "DELETE_RECORDING", "InterviewRecording", rec.id, `interview=${rec.interviewId} file=${path.basename(rec.filePath)}`);
    return ok({ deleted: true });
  } catch (e) { return handleError(e); }
}
