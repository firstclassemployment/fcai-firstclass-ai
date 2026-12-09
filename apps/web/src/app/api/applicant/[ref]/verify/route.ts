import { loadInterview, tokenFrom } from "@/lib/services/public-interview";
import { ok, fail, handleError, jsonBody } from "@/lib/api";
/** Identity verification: secure link token AND passport number must match the applicant record. */
export async function POST(req: Request, ctx: { params: { ref: string } }) {
  try {
    const b = await jsonBody(req);
    const token = tokenFrom(req, b);
    const interview = await loadInterview(ctx.params.ref, token);
    if (!interview) return fail("Invalid or expired interview link. Please contact First Class Employment.", 401);
    if (["CANCELLED","EXPIRED"].includes(interview.status)) return fail("This interview link is no longer valid.", 403);
    const passport = String(b.passportNumber || "").replace(/\s/g, "").toUpperCase();
    const expected = (interview.applicant.passportNumber || "").replace(/\s/g, "").toUpperCase();
    if (expected && passport !== expected) return fail("Passport number does not match our records for this interview.", 401);
    if (!expected && !passport) return fail("Please enter your passport number to verify your identity.", 400);
    return ok({
      verified: true, reference: interview.reference, status: interview.status,
      applicantName: interview.applicant.fullName,
      jobTitle: interview.job?.title || interview.applicant.applyingPosition || interview.occupationName || "",
      employerName: interview.employer?.companyName || "", countryName: interview.country?.name || "",
      visaName: interview.visaCategory?.name || "", language: interview.language, type: interview.type, mode: interview.mode,
      questionCount: interview.questions.length,
    });
  } catch (e) { return handleError(e); }
}
