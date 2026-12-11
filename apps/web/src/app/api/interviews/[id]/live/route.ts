import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { loadInterview, tokenFrom } from "@/lib/services/public-interview";
import { getLiveSession, updateLiveSession, emptyLiveSession, saveLiveSession } from "@/lib/services/live-call";

/**
 * Live (staff-conducted) interview signaling — polling based.
 * POST {action:"join"|"state"|"signal"|"question"|"hangup"|"complete", role:"staff"|"applicant", ...}
 * GET  ?role=staff|applicant&token=...  -> current session (polling)
 * Staff are authenticated by staff session (interviews:manage);
 * applicants by their secure interview link token (same token as the portal).
 * The [id] segment may be the interview id OR its reference (FCEI-...).
 */
async function resolveInterview(idOrRef: string) {
  return prisma.interview.findFirst({
    where: { OR: [{ id: idOrRef }, { reference: idOrRef }] },
    include: { applicant: true },
  });
}

async function authorize(req: Request, interview: any, body: any): Promise<{ role: "staff" | "applicant"; user?: any } | null> {
  if (body?.role === "applicant") {
    const token = tokenFrom(req, body);
    const loaded = await loadInterview(interview.reference, token);
    if (!loaded || loaded.id !== interview.id) return null;
    return { role: "applicant" };
  }
  const u = await guard("interviews:manage"); // throws UNAUTHORIZED/FORBIDDEN -> handleError
  return { role: "staff", user: u };
}

export async function GET(req: Request, ctx: { params: { id: string } }) {
  try {
    const interview = await resolveInterview(ctx.params.id);
    if (!interview) return fail("Interview not found", 404);
    const url = new URL(req.url);
    const role = url.searchParams.get("role") || "staff";
    const auth = await authorize(req, interview, { role });
    if (!auth) return fail("Invalid or expired interview link.", 401);
    return ok(await getLiveSession(interview.id));
  } catch (e) { return handleError(e); }
}

export async function POST(req: Request, ctx: { params: { id: string } }) {
  try {
    const interview = await resolveInterview(ctx.params.id);
    if (!interview) return fail("Interview not found", 404);
    const b = await jsonBody(req);
    const action = String(b.action || "state");
    const auth = await authorize(req, interview, b);
    if (!auth) return fail("Invalid or expired interview link.", 401);
    const { role, user } = auth;
    const iid = interview.id;

    if (action === "state") {
      return ok(await getLiveSession(iid));
    }

    if (action === "join") {
      if (role === "staff") {
        const fresh = emptyLiveSession();
        fresh.state = "waiting";
        fresh.staffId = user.id;
        fresh.staffName = user.fullName;
        fresh.staffJoinedAt = new Date().toISOString();
        const saved = await saveLiveSession(iid, fresh);
        await audit(user.id, "LIVE_JOIN_STAFF", "Interview", iid, interview.reference);
        return ok(saved);
      }
      const saved = await updateLiveSession(iid, (s) => ({
        ...s,
        applicantName: interview.applicant?.fullName || s.applicantName,
        applicantConsent: typeof b.consent === "boolean" ? b.consent : s.applicantConsent,
        applicantJoinedAt: s.applicantJoinedAt || new Date().toISOString(),
        state: s.state === "completed" ? "completed" : s.state === "ended" ? "ended" : "waiting",
      }));
      return ok(saved);
    }

    if (action === "signal") {
      const kind = String(b.kind || "");
      const saved = await updateLiveSession(iid, (s) => {
        const next = { ...s, candidatesStaff: [...s.candidatesStaff], candidatesApplicant: [...s.candidatesApplicant] };
        if (kind === "offer" && role === "staff" && b.description) {
          next.offer = b.description;
          next.callStartedAt = next.callStartedAt || new Date().toISOString();
          next.state = "live";
        } else if (kind === "answer" && role === "applicant" && b.description) {
          next.answer = b.description;
          next.callStartedAt = next.callStartedAt || new Date().toISOString();
          next.state = "live";
        } else if (kind === "candidate" && b.candidate) {
          if (role === "staff" && next.candidatesStaff.length < 100) next.candidatesStaff.push(b.candidate);
          if (role === "applicant" && next.candidatesApplicant.length < 100) next.candidatesApplicant.push(b.candidate);
        }
        return next;
      });
      return ok(saved);
    }

    if (action === "question") {
      if (role !== "staff") return fail("Only the interviewer can send a question.", 403);
      const text = String(b.text || "").trim();
      if (!text) return fail("Question text is required.", 400);
      const saved = await updateLiveSession(iid, (s) => ({
        ...s,
        currentQuestion: { text, order: typeof b.order === "number" ? b.order : undefined, at: new Date().toISOString() },
      }));
      return ok(saved);
    }

    if (action === "hangup") {
      const saved = await updateLiveSession(iid, (s) => ({
        ...s,
        state: s.state === "completed" ? "completed" : "ended",
        endedAt: new Date().toISOString(),
      }));
      if (role === "staff") await audit(user.id, "LIVE_HANGUP_STAFF", "Interview", iid, interview.reference);
      return ok(saved);
    }

    if (action === "complete") {
      if (role !== "staff") return fail("Only staff can complete the interview.", 403);
      const session = await getLiveSession(iid);
      const end = new Date();
      const startRaw = session.callStartedAt || session.staffJoinedAt || interview.startedAt?.toISOString();
      const durationSec = startRaw ? Math.max(0, Math.round((end.getTime() - new Date(startRaw).getTime()) / 1000)) : undefined;
      await prisma.interview.update({
        where: { id: iid },
        data: {
          status: "COMPLETED",
          completedAt: end,
          ...(durationSec !== undefined ? { durationSec } : {}),
          ...(interview.startedAt ? {} : { startedAt: startRaw ? new Date(startRaw) : end }),
        },
      });
      const saved = await updateLiveSession(iid, (s) => ({ ...s, state: "completed", endedAt: end.toISOString() }));
      await audit(user.id, "LIVE_INTERVIEW_COMPLETED", "Interview", iid, `${interview.reference} durationSec=${durationSec ?? "?"}`);
      return ok({ ...saved, durationSec: durationSec ?? null });
    }

    return fail(`Unknown live action "${action}".`, 400);
  } catch (e) { return handleError(e); }
}
