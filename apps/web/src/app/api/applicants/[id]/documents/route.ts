
import { prisma } from "@/lib/prisma";
import { ok, handleError, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
// Secure private document upload: stored under persistent STORAGE_LOCAL_PATH (never public), staff-only download via /api/applicants/[id]/documents/[docId]
import { storagePath } from "@/lib/storage";
const ALLOWED_TYPES = new Set(["CV", "PASSPORT_BIO", "CONTRACT", "PCC", "MEDICAL", "WORK_PERMIT", "EDUCATION", "PROFESSIONAL_CERT", "EXPERIENCE_LETTER", "OTHER"]);
export async function POST(req: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("applicants:manage");
    const form = await req.formData();
    const file = form.get("file") as File | null;
    const type = String(form.get("type") || "OTHER").toUpperCase();
    if (!ALLOWED_TYPES.has(type)) return ok({ success: false, error: `Invalid document type "${type}". Allowed: ${Array.from(ALLOWED_TYPES).join(", ")}` }, 400);
    if (!file) return ok({ error: "No file" }, 400);
    if (file.size > 15 * 1024 * 1024) return ok({ error: "File exceeds 15MB limit" }, 400);
    const dir = storagePath("applicants", ctx.params.id); // persistent storage (survives redeploys)
    await mkdir(dir, { recursive: true });
    const safe = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    await writeFile(path.join(dir, safe), Buffer.from(await file.arrayBuffer()));
    const doc = await prisma.applicantDocument.create({ data: { applicantId: ctx.params.id, type, fileName: file.name, filePath: `applicants/${ctx.params.id}/${safe}`, mimeType: file.type, sizeBytes: file.size } });
    await audit(u.id, "UPLOAD_DOCUMENT", "ApplicantDocument", doc.id, type);
    return ok(doc, 201);
  } catch (e) { return handleError(e); }
}
