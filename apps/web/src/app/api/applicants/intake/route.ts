import { ok, fail, handleError, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { randomToken } from "@/lib/interview-ref";
import { INTAKE_TYPES, saveIntakeFile, readIntakeFile, extractIntakeDocument, matchEmployersCountriesJobs, discardIntake, type IntakeType } from "@/lib/services/document-intake";

/**
 * Document-first applicant intake (staged upload + extraction).
 * POST multipart: file, type (PASSPORT_BIO|CV|CONTRACT), draftId? (reuses the
 * same draft folder when provided; a new one is created otherwise).
 * Returns extracted fields + employer/country/job matches for form prefill.
 * The applicant creation endpoint accepts the same draftId and promotes the
 * staged files into the new applicant's private documents.
 */
export async function POST(req: Request) {
  try {
    const u = await guard("applicants:manage");
    const form = await req.formData();
    const file = form.get("file") as File | null;
    const typeRaw = String(form.get("type") || "").toUpperCase();
    if (!file) return fail("No file received.", 400);
    if (!(INTAKE_TYPES as readonly string[]).includes(typeRaw)) return fail(`type must be one of: ${INTAKE_TYPES.join(", ")}`, 400);
    if (file.size > 15 * 1024 * 1024) return fail("File exceeds 15MB limit.", 400);
    const type = typeRaw as IntakeType;
    const draftId = String(form.get("draftId") || "").trim() || randomToken(10);
    const saved = await saveIntakeFile(draftId, type, file);
    const buf = await readIntakeFile(draftId, saved.storedName);
    const extracted = await extractIntakeDocument(type, saved.fileName, buf, saved.mimeType);
    const matches = await matchEmployersCountriesJobs(extracted.fields);
    await audit(u.id, "INTAKE_EXTRACT", "ApplicantIntake", draftId, `${type} fields=${Object.keys(extracted.fields).length} engine=${extracted.engine}`);
    return ok({
      draftId,
      documentType: type,
      fileName: saved.fileName,
      storedName: saved.storedName,
      sizeBytes: saved.sizeBytes,
      fields: extracted.fields,
      sources: extracted.sources,
      matches,
      engine: extracted.engine,
      needsReview: extracted.needsReview,
      notes: extracted.notes,
      textLength: extracted.textLength,
      debug: extracted.debug,
    }, 201);
  } catch (e) { return handleError(e); }
}

export async function DELETE(req: Request) {
  try {
    await guard("applicants:manage");
    const url = new URL(req.url);
    const draftId = url.searchParams.get("draftId") || "";
    if (draftId) await discardIntake(draftId);
    return ok({ discarded: true });
  } catch (e) { return handleError(e); }
}
