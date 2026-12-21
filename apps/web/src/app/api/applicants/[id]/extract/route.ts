import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { resolveExistingStoragePath } from "@/lib/storage";
import { readFile } from "fs/promises";
import { extractIntakeDocument, matchEmployersCountriesJobs, type IntakeType } from "@/lib/services/document-intake";

/** Re-run document extraction on an existing applicant's uploaded passport/CV/contract
 *  (or a specific document) and return suggested fields for the edit form. */
export async function POST(req: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("applicants:manage");
    const applicant = await prisma.applicant.findUnique({ where: { id: ctx.params.id }, include: { documents: true } });
    if (!applicant) return fail("Applicant not found", 404);
    const targets = (applicant.documents || []).filter((d) => ["PASSPORT_BIO", "CV", "CONTRACT"].includes(d.type));
    if (!targets.length) return fail("No passport, CV or contract documents are uploaded for this applicant yet.", 400);
    const merged: any = {};
    const sources: Record<string, string> = {};
    const perDocument: any[] = [];
    for (const doc of targets) {
      try {
        const full = await resolveExistingStoragePath(...doc.filePath.split("/"));
        const buf = await readFile(full);
        const ex = await extractIntakeDocument(doc.type as IntakeType, doc.fileName, buf, doc.mimeType || "");
        perDocument.push({ documentId: doc.id, type: doc.type, fileName: doc.fileName, fields: ex.fields, engine: ex.engine, needsReview: ex.needsReview });
        for (const [k, v] of Object.entries(ex.fields)) {
          if (v && !merged[k]) { merged[k] = v; sources[k] = ex.sources[k] || doc.type; }
        }
      } catch { /* unreadable file — skip */ }
    }
    const matches = await matchEmployersCountriesJobs(merged);
    await audit(u.id, "APPLICANT_REEXTRACT", "Applicant", applicant.id, `docs=${targets.length}`);
    return ok({ fields: merged, sources, matches, perDocument });
  } catch (e) { return handleError(e); }
}
