
import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit, maskPassport } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { storageCandidates } from "@/lib/storage";
import { rm, unlink } from "fs/promises";
const s = (v: any): any => (v === "" || v === undefined || v === null ? undefined : String(v));
const INCLUDE = { employer: true, country: true, job: true, documents: true, interviews: { include: { evaluations: true }, orderBy: { createdAt: "desc" as const } } } as const;
function shape(a: any, can: boolean) { return { ...a, passportNumber: can ? a.passportNumber : maskPassport(a.passportNumber), interviews: (a.interviews || []).map(({ tokenHash, ...r }: any) => r) }; }
export async function GET(_req: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("dashboard:view");
    const item = await prisma.applicant.findUnique({ where: { id: ctx.params.id }, include: INCLUDE });
    if (!item) return fail("Applicant not found", 404);
    return ok(shape(item, hasPermission(u.role, "applicants:passport")));
  } catch (e) { return handleError(e); }
}
export async function PUT(req: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("applicants:manage");
    const b = await jsonBody(req);
    const updated = await prisma.applicant.update({ where: { id: ctx.params.id }, data: {
      fullName: s(b.fullName), dateOfBirth: s(b.dateOfBirth), gender: s(b.gender), nationality: s(b.nationality), telephone: s(b.telephone),
      email: s(b.email), address: s(b.address),
      ...(hasPermission(u.role, "applicants:passport") ? { passportNumber: s(b.passportNumber) } : {}),
      passportIssueDate: s(b.passportIssueDate), passportExpiryDate: s(b.passportExpiryDate), passportCountry: s(b.passportCountry),
      applyingPosition: s(b.applyingPosition), employerId: b.employerId === "" ? null : s(b.employerId), countryId: b.countryId === "" ? null : s(b.countryId), jobId: b.jobId === "" ? null : s(b.jobId),
      workExperience: s(b.workExperience), previousEmployment: s(b.previousEmployment), currentEmployment: s(b.currentEmployment), skills: s(b.skills), qualifications: s(b.qualifications), status: s(b.status),
    }, include: INCLUDE });
    await audit(u.id, "UPDATE_APPLICANT", "Applicant", ctx.params.id);
    return ok(shape(updated, hasPermission(u.role, "applicants:passport")));
  } catch (e) { return handleError(e); }
}
export async function DELETE(_req: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("applicants:manage");
    const applicant = await prisma.applicant.findUnique({
      where: { id: ctx.params.id },
      include: {
        documents: { select: { filePath: true } },
        interviews: { select: { id: true, recordings: { select: { filePath: true } } } },
        _count: { select: { interviews: true, documents: true } },
      },
    });
    if (!applicant) return fail("Applicant not found", 404);

    const interviewIds = applicant.interviews.map((i) => i.id);
    const recordingPaths = applicant.interviews.flatMap((i) => i.recordings.map((r) => r.filePath));
    const documentPaths = applicant.documents.map((d) => d.filePath);

    // Interview.applicant has no cascade in the deployed schema, while its
    // child rows do. Remove children explicitly, then the interviews, then
    // the applicant (documents cascade from the applicant row).
    if (interviewIds.length) {
      await prisma.interviewEvaluation.deleteMany({ where: { interviewId: { in: interviewIds } } });
      await prisma.interviewResponse.deleteMany({ where: { interviewId: { in: interviewIds } } });
      await prisma.interviewQuestion.deleteMany({ where: { interviewId: { in: interviewIds } } });
      await prisma.interviewRecording.deleteMany({ where: { interviewId: { in: interviewIds } } });
      await prisma.interviewReport.deleteMany({ where: { interviewId: { in: interviewIds } } });
      await prisma.interview.deleteMany({ where: { id: { in: interviewIds } } });
    }
    await prisma.applicant.delete({ where: { id: ctx.params.id } });

    // Best-effort private-file cleanup after the DB rows are gone.
    for (const filePath of [...documentPaths, ...recordingPaths]) {
      for (const candidate of storageCandidates(...filePath.split("/"))) {
        await unlink(candidate).catch(() => null);
      }
    }
    await rm(storageCandidates("applicants", ctx.params.id)[0], { recursive: true, force: true }).catch(() => null);

    await audit(
      u.id,
      "DELETE_APPLICANT",
      "Applicant",
      ctx.params.id,
      `${applicant.applicantCode} ${applicant.fullName}; interviews=${applicant._count.interviews}; documents=${applicant._count.documents}`
    );
    return ok({
      deleted: true,
      deletedInterviews: applicant._count.interviews,
      deletedDocuments: applicant._count.documents,
      deletedRecordings: recordingPaths.length,
    });
  } catch (e) { return handleError(e); }
}
