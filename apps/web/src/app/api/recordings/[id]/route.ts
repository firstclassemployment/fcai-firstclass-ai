import { prisma } from "@/lib/prisma";
import { ok, fail, guard, handleError } from "@/lib/api";
import { audit } from "@/lib/auth";
import { readFile, unlink, stat } from "fs/promises";
import path from "path";
import { storageCandidates, resolveExistingStoragePath } from "@/lib/storage";

/** Authenticated private playback/download — recordings are never publicly accessible. Supports Range (seeking in players). */
export async function GET(req: Request, ctx: { params: { id: string } }) {
  try {
    await guard("recordings:view");
    const rec = await prisma.interviewRecording.findUnique({ where: { id: ctx.params.id } });
    if (!rec) return Response.json({ success: false, error: "Recording not found" }, { status: 404 });
    const full = await resolveExistingStoragePath(...rec.filePath.split("/"));
    let size: number;
    try {
      size = (await stat(full)).size;
    } catch {
      return Response.json(
        { success: false, error: "This recording file is not available on the server. Recordings made before persistent storage was enabled were lost when the app was redeployed — new interviews now store one persistent video file. You can delete this entry from the interview page." },
        { status: 404 }
      );
    }
    const ct = rec.filePath.toLowerCase().endsWith(".mp4") ? "video/mp4" : rec.type === "AUDIO" ? "audio/webm" : "video/webm";
    const baseHeaders: Record<string, string> = {
      "Content-Type": ct,
      "Content-Disposition": `inline; filename="${path.basename(rec.filePath)}"`,
      "Accept-Ranges": "bytes",
    };
    const range = req.headers.get("range");
    const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
    if (m && (m[1] || m[2])) {
      const start = m[1] ? parseInt(m[1], 10) : 0;
      const end = m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= size) {
        return new Response("Range Not Satisfiable", { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      }
      const buf = await readFile(full);
      const slice = buf.subarray(start, end + 1);
      return new Response(new Uint8Array(slice), {
        status: 206,
        headers: { ...baseHeaders, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(slice.length) },
      });
    }
    const buf = await readFile(full);
    return new Response(new Uint8Array(buf), { headers: { ...baseHeaders, "Content-Length": String(buf.length) } });
  } catch (e) { return handleError(e); }
}
/** Permanently delete a recording (row + private file). Staff-only, audited. */
export async function DELETE(_r: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("interviews:manage");
    const rec = await prisma.interviewRecording.findUnique({ where: { id: ctx.params.id } });
    if (!rec) return fail("Recording not found", 404);
    await prisma.interviewRecording.delete({ where: { id: rec.id } });
    for (const full of storageCandidates(...rec.filePath.split("/"))) {
      await unlink(full).catch(() => null); // best-effort: row is gone even if the file was already missing
    }
    await audit(u.id, "DELETE_RECORDING", "InterviewRecording", rec.id, `interview=${rec.interviewId} file=${path.basename(rec.filePath)}`);
    return ok({ deleted: true });
  } catch (e) { return handleError(e); }
}
