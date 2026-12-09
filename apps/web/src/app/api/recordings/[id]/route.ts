
import { prisma } from "@/lib/prisma";
import { guard, handleError } from "@/lib/api";
import { readFile } from "fs/promises";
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
