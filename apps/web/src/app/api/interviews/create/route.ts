import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit, maskPassport } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { createInterview } from "@/lib/services/interview";

/**
 * Interview creation used by the web UI — identical to POST /api/interviews,
 * kept as a separate route file so the current question-selection code
 * (type flows incl. AGENCY/LIVE + pinned) is loaded fresh even while a
 * long-running production worker still holds the older /api/interviews
 * bundle in memory. The original route remains for WordPress/external API
 * compatibility and behaves the same once workers recycle.
 */
function shape(i: any, can: boolean) {
  const { tokenHash, ...rest } = i || {};
  return { ...rest, applicant: i.applicant ? { ...i.applicant, passportNumber: can ? i.applicant.passportNumber : maskPassport(i.applicant.passportNumber) } : i.applicant };
}

export async function POST(req: Request) {
  try {
    const u = await guard("interviews:manage");
    const b = await jsonBody(req);
    if (!b.applicantId) return fail("applicantId is required", 400);
    const { interview, link, questionCount } = await createInterview({ ...b, createdById: u.id });
    await audit(u.id, "CREATE_INTERVIEW", "Interview", interview.id, interview.reference);
    await prisma.notification.create({ data: { userId: b.assignedStaffId || u.id, title: "Interview created", message: `${interview.reference} for ${questionCount} questions. Link generated.` } }).catch(() => null);
    return ok({ ...shape(interview, hasPermission(u.role, "applicants:passport")), link, questionCount }, 201);
  } catch (e) { return handleError(e); }
}
