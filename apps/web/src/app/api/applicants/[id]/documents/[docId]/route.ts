
import { prisma } from "@/lib/prisma";
import { guard, handleError } from "@/lib/api";
import { readFile } from "fs/promises";
import path from "path";
export async function GET(_r: Request, ctx: { params: { id: string; docId: string } }) {
  try {
    await guard("applicants:manage");
    const doc = await prisma.applicantDocument.findFirst({ where: { id: ctx.params.docId, applicantId: ctx.params.id } });
    if (!doc) return new Response("Not found", { status: 404 });
    const full = path.join(process.cwd(), process.env.STORAGE_LOCAL_PATH || "./uploads", doc.filePath);
    const buf = await readFile(full);
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": doc.mimeType || "application/octet-stream", "Content-Disposition": `attachment; filename="${doc.fileName}"` } });
  } catch (e) { return handleError(e); }
}
