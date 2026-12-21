
import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, pagination, guard } from "@/lib/api";
import { audit, maskPassport } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { nextApplicantCode } from "@/lib/interview-ref";
import { promoteIntakeDocuments, discardIntake, INTAKE_TYPES, type IntakeType } from "@/lib/services/document-intake";
const s = (v: any): any => (v === "" || v === undefined || v === null ? undefined : String(v));
const INCLUDE = { employer: true, country: true, job: true, _count: { select: { interviews: true, documents: true } } } as const;
function shape(a: any, canSeePassport: boolean) {
  return { ...a, passportNumber: canSeePassport ? a.passportNumber : maskPassport(a.passportNumber) };
}
export async function GET(req: Request) {
  try {
    const u = await guard("dashboard:view");
    const { page, pageSize, q, skip } = pagination(req);
    const where: any = q ? { OR: [{ fullName: { contains: q } }, { email: { contains: q } }, { telephone: { contains: q } }, { applicantCode: { contains: q } }, { applyingPosition: { contains: q } }] } : {};
    const [items, total] = await Promise.all([
      prisma.applicant.findMany({ where, skip, take: pageSize, orderBy: { createdAt: "desc" }, include: INCLUDE }),
      prisma.applicant.count({ where }),
    ]);
    const can = hasPermission(u.role, "applicants:passport");
    return ok({ items: items.map(a => shape(a, can)), total, page, pageSize });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const u = await guard("applicants:manage");
    const b = await jsonBody(req);
    if (!b.fullName) return fail("Full name is required", 400);
    let code = b.applicantCode ? String(b.applicantCode) : await nextApplicantCode();
    let created: any = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        created = await prisma.applicant.create({ data: {
          applicantCode: code, fullName: s(b.fullName), dateOfBirth: s(b.dateOfBirth), gender: s(b.gender), nationality: s(b.nationality),
          telephone: s(b.telephone), email: s(b.email), address: s(b.address), passportNumber: s(b.passportNumber),
          passportIssueDate: s(b.passportIssueDate), passportExpiryDate: s(b.passportExpiryDate), passportCountry: s(b.passportCountry),
          applyingPosition: s(b.applyingPosition), employerId: s(b.employerId), countryId: s(b.countryId), jobId: s(b.jobId),
          workExperience: s(b.workExperience), previousEmployment: s(b.previousEmployment), currentEmployment: s(b.currentEmployment),
          skills: s(b.skills), qualifications: s(b.qualifications), status: s(b.status) || "ACTIVE",
        }, include: INCLUDE });
        break;
      } catch (e: any) {
        // Concurrent creates can still race on the code — regenerate and retry (auto codes only).
        if (attempt < 2 && !b.applicantCode && String(e?.message || e).includes("applicantCode")) {
          code = await nextApplicantCode();
          continue;
        }
        throw e;
      }
    }
    await audit(u.id, "CREATE_APPLICANT", "Applicant", created.id, created.applicantCode);
    // Document-first intake: promote staged passport/CV/contract files into this
    // applicant's private documents (draftId + intakeDocs sent by the creation form).
    const draftId = typeof b.draftId === "string" ? b.draftId.trim() : "";
    const intakeDocs = Array.isArray(b.intakeDocs) ? b.intakeDocs : [];
    if (draftId && intakeDocs.length) {
      const docs = intakeDocs
        .filter((d: any) => d && (INTAKE_TYPES as readonly string[]).includes(String(d.type || "").toUpperCase()) && d.storedName)
        .map((d: any) => ({ type: String(d.type).toUpperCase() as IntakeType, storedName: String(d.storedName), fileName: String(d.fileName || d.storedName), mimeType: String(d.mimeType || ""), sizeBytes: Number(d.sizeBytes || 0) }));
      if (docs.length) await promoteIntakeDocuments(created.id, draftId, docs).catch(() => null);
      await discardIntake(draftId).catch(() => null);
    }
    return ok(shape(created, hasPermission(u.role, "applicants:passport")), 201);
  } catch (e) { return handleError(e); }
}
