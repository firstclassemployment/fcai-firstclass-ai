
import { prisma } from "@/lib/prisma";
import { guard, handleError } from "@/lib/api";
import { readFile } from "fs/promises";
import { storageCandidates } from "@/lib/storage";
export async function GET(_r: Request, ctx: { params: { id: string; docId: string } }) {
  try {
    await guard("applicants:manage");
    const doc = await prisma.applicantDocument.findFirst({ where: { id: ctx.params.docId, applicantId: ctx.params.id } });
    if (!doc) return Response.json({ success: false, error: "Document not found" }, { status: 404 });
    for (const full of storageCandidates(...doc.filePath.split("/"))) {
      try {
        const buf = await readFile(full);
        return new Response(new Uint8Array(buf), { headers: { "Content-Type": doc.mimeType || "application/octet-stream", "Content-Disposition": `attachment; filename="${doc.fileName}"` } });
      } catch { /* try next candidate */ }
    }
    return Response.json({ success: false, error: "Document file is not available on the server (it may have been lost when the app was redeployed before persistent storage was enabled). Please re-upload it." }, { status: 404 });
  } catch (e) { return handleError(e); }
}
