import { prisma } from "../prisma";
import { nextInterviewReference, randomToken } from "../interview-ref";
import { sha256Hex } from "../auth";
import { SARAH_DEFAULTS, sarahGreeting } from "../ai/sarah";
import { getPinnedQuestionIds } from "./pinned-questions";

/**
 * Parse a scheduled-at value. Timezone-aware values (ISO with Z/offset) are
 * used as-is; naive wall-clock values ("2026-12-21T14:30") are interpreted as
 * Sri Lanka time (Asia/Colombo, UTC+5:30) — never the server's timezone, so
 * times entered by Sri Lankan staff stay correct on any host.
 */
export function parseScheduledAt(value?: string | null): Date | undefined {
  if (!value) return undefined;
  const s = String(value).trim();
  const naive = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (naive) {
    const [, y, mo, d, h, mi, sec] = naive;
    return new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +(sec || 0)) - (5 * 60 + 30) * 60000);
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? undefined : d;
}

export interface CreateInterviewInput {
  applicantId: string; employerId?: string; countryId?: string; jobId?: string; visaCategoryId?: string;
  language?: string; type?: string; mode?: string; scheduledAt?: string; assignedStaffId?: string; createdById?: string;
  /** Questions clicked/pinned for THIS interview only (forced in, in the given order). */
  pinQuestionIds?: string[]; extraQuestionIds?: string[];
}

/** Select occupation/country/employer-aware questions.
 *  Default flow: intro -> embassy -> technical -> employer -> communication.
 *  AGENCY flow:  intro -> agency screening (opportunity/documents/terms/readiness) -> technical -> employer -> communication -> embassy purpose. */
async function selectFlowQuestions(interview: {
  occupationName?: string | null; countryId?: string | null; employerId?: string | null; visaCategoryId?: string | null; type: string; jobId?: string | null;
}, max = 12) {
  const occupation = interview.occupationName
    ? await prisma.occupation.findUnique({ where: { name: interview.occupationName } })
    : null;
  const job = interview.jobId ? await prisma.job.findFirst({ where: { id: interview.jobId }, include: { occupation: true } }) : null;
  const occId = occupation?.id || job?.occupationId || null;
  const base = { isActive: true, isApproved: true };
  if (interview.type === "LIVE") {
    // Staff-conducted live interview guide: intro -> live-specific questions ->
    // occupation technical -> employer -> communication.
    const intro = await prisma.question.findMany({ where: { ...base, category: "INTRODUCTION" }, take: 1 });
    const live = await prisma.question.findMany({ where: { ...base, OR: [{ category: "LIVE" }, { interviewType: "LIVE" }] }, take: 4, orderBy: { createdAt: "asc" } });
    const technical = occId
      ? await prisma.question.findMany({ where: { ...base, occupationId: occId }, take: 3, orderBy: { createdAt: "asc" } })
      : [];
    const employer = await prisma.question.findMany({ where: { ...base, category: "EMPLOYER", OR: [{ employerId: interview.employerId || undefined }, { employerId: null }] }, take: 1 });
    const communication = await prisma.question.findMany({ where: { ...base, category: "COMMUNICATION" }, take: 1 });
    const seenLive = new Set<string>(); const outLive: { id: string; text: string; category: string | null }[] = [];
    for (const q of [...intro, ...live, ...technical, ...employer, ...communication]) {
      if (seenLive.has(q.id)) continue; seenLive.add(q.id); outLive.push(q);
    }
    if (outLive.length < 5) {
      const extra = await prisma.question.findMany({ where: { ...base, interviewType: "LIVE" }, take: max });
      for (const q of extra) { if (!seenLive.has(q.id)) { seenLive.add(q.id); outLive.push(q); } if (outLive.length >= max) break; }
    }
    if (outLive.length < 5) {
      const anyApproved = await prisma.question.findMany({ where: { ...base }, take: max, orderBy: { createdAt: "asc" } });
      for (const q of anyApproved) { if (!seenLive.has(q.id)) { seenLive.add(q.id); outLive.push(q); } if (outLive.length >= max) break; }
    }
    return outLive.slice(0, max);
  }
  if (interview.type === "AGENCY") {
    const intro = await prisma.question.findMany({ where: { ...base, category: "INTRODUCTION" }, take: 1 });
    const agency = await prisma.question.findMany({ where: { ...base, OR: [{ category: "AGENCY" }, { interviewType: "AGENCY" }] }, take: 4, orderBy: { createdAt: "asc" } });
    const technical = occId
      ? await prisma.question.findMany({ where: { ...base, occupationId: occId }, take: 2, orderBy: { createdAt: "asc" } })
      : [];
    const employer = await prisma.question.findMany({ where: { ...base, category: "EMPLOYER", OR: [{ employerId: interview.employerId || undefined }, { employerId: null }] }, take: 1 });
    const communication = await prisma.question.findMany({ where: { ...base, category: "COMMUNICATION" }, take: 1 });
    const embassy = await prisma.question.findMany({ where: { ...base, category: "EMBASSY", OR: [{ countryId: interview.countryId || undefined }, { countryId: null }] }, take: 1, orderBy: { createdAt: "asc" } });
    const seen = new Set<string>(); const out: { id: string; text: string; category: string | null }[] = [];
    for (const q of [...intro, ...agency, ...technical, ...employer, ...communication, ...embassy]) {
      if (seen.has(q.id)) continue; seen.add(q.id); out.push(q);
    }
    // Top up: remaining AGENCY questions first, then any approved questions for this type.
    if (out.length < 5) {
      const extra = await prisma.question.findMany({ where: { ...base, interviewType: "AGENCY" }, take: max });
      for (const q of extra) { if (!seen.has(q.id)) { seen.add(q.id); out.push(q); } if (out.length >= max) break; }
    }
    if (out.length < 5) {
      const anyApproved = await prisma.question.findMany({ where: { ...base }, take: max, orderBy: { createdAt: "asc" } });
      for (const q of anyApproved) { if (!seen.has(q.id)) { seen.add(q.id); out.push(q); } if (out.length >= max) break; }
    }
    return out.slice(0, max);
  }
  const intro = await prisma.question.findMany({ where: { ...base, category: "INTRODUCTION" }, take: 1 });
  const embassy = await prisma.question.findMany({ where: { ...base, category: "EMBASSY", OR: [{ countryId: interview.countryId || undefined }, { countryId: null }] }, take: 3, orderBy: { createdAt: "asc" } });
  const technical = occId
    ? await prisma.question.findMany({ where: { ...base, occupationId: occId }, take: 4, orderBy: { createdAt: "asc" } })
    : [];
  const employer = await prisma.question.findMany({ where: { ...base, category: "EMPLOYER", OR: [{ employerId: interview.employerId || undefined }, { employerId: null }] }, take: 2 });
  const communication = await prisma.question.findMany({ where: { ...base, category: "COMMUNICATION" }, take: 2 });
  const seen = new Set<string>(); const out: { id: string; text: string; category: string | null }[] = [];
  for (const q of [...intro, ...embassy, ...technical, ...employer, ...communication]) {
    if (seen.has(q.id)) continue; seen.add(q.id); out.push(q);
  }
  // Fallback safety: top up with any active approved questions for the type
  if (out.length < 5) {
    const extra = await prisma.question.findMany({ where: { ...base, interviewType: interview.type }, take: max });
    for (const q of extra) { if (!seen.has(q.id)) { seen.add(q.id); out.push(q); } if (out.length >= max) break; }
  }
  // If the occupation bank is the focus (TECHNICAL), technical questions first after intro
  if (interview.type === "TECHNICAL" && technical.length) {
    const introQ = out.filter(q => q.category === "INTRODUCTION");
    const techQ = out.filter(q => technical.some(t => t.id === q.id));
    const rest = out.filter(q => !introQ.includes(q) && !techQ.includes(q));
    return [...introQ, ...techQ, ...rest].slice(0, max);
  }
  return out.slice(0, max);
}

/**
 * Final question selection = normal type flow, with pinned questions forced in:
 *  1) globally pinned questions (Question Bank 📌 — always asked), then
 *  2) questions clicked for this interview only (pinQuestionIds from the New Interview form).
 * Order: 📌 pinned/forced questions ON TOP (first), then introduction, then the normal flow (deduped), capped at `max`.
 * Only active + approved questions can be pinned/forced in.
 */
export async function selectQuestions(interview: {
  occupationName?: string | null; countryId?: string | null; employerId?: string | null; visaCategoryId?: string | null; type: string; jobId?: string | null;
}, max = 12, forcedIds: string[] = []) {
  const flow = await selectFlowQuestions(interview, max);
  const globalPinned = await getPinnedQuestionIds().catch(() => [] as string[]);
  const wanted = Array.from(new Set([...globalPinned, ...(forcedIds || []).filter(Boolean)]));
  if (!wanted.length) return flow.slice(0, max);
  const pinnedRows = await prisma.question.findMany({
    where: { id: { in: wanted }, isActive: true, isApproved: true },
  });
  const byId = new Map(pinnedRows.map((q) => [q.id, q]));
  const forced = wanted.map((id) => byId.get(id)).filter(Boolean) as typeof pinnedRows;
  if (!forced.length) return flow.slice(0, max);
  const intro = flow.find((q) => q.category === "INTRODUCTION");
  const seen = new Set<string>();
  const out: { id: string; text: string; category: string | null }[] = [];
  const push = (q: { id: string; text: string; category: string | null }) => {
    if (seen.has(q.id)) return;
    seen.add(q.id);
    out.push(q);
  };
  // Pinned questions on top — asked first, before the introduction and all other flow questions.
  for (const q of forced) push(q);
  if (intro) push(intro);
  for (const q of flow) push(q);
  return out.slice(0, max);
}

export async function createInterview(input: CreateInterviewInput) {
  const applicant = await prisma.applicant.findUnique({ where: { id: input.applicantId } });
  if (!applicant) throw new Error("Applicant not found");
  let job = input.jobId ? await prisma.job.findUnique({ where: { id: input.jobId }, include: { occupation: true, employer: true } }) : null;
  if (!job && applicant.jobId) job = await prisma.job.findUnique({ where: { id: applicant.jobId }, include: { occupation: true, employer: true } });
  const occupationName = job?.occupation?.name || applicant.applyingPosition || null;
  const reference = await nextInterviewReference();
  const token = randomToken(24);
  const ttlHours = Number(process.env.INTERVIEW_TOKEN_TTL_HOURS || 72);
  const interview = await prisma.interview.create({
    data: {
      reference,
      applicantId: applicant.id,
      employerId: input.employerId || applicant.employerId || job?.employerId || undefined,
      countryId: input.countryId || applicant.countryId || job?.countryId || undefined,
      jobId: input.jobId || applicant.jobId || undefined,
      occupationName,
      visaCategoryId: input.visaCategoryId || undefined,
      language: input.language || job?.interviewLanguage || "English",
      type: input.type || job?.interviewType || "EMBASSY_MOCK",
      mode: input.mode || (input.type === "PRACTICE" ? "PRACTICE" : "ASSESSMENT"),
      scheduledAt: input.scheduledAt ? parseScheduledAt(input.scheduledAt) : undefined,
      status: "LINK_GENERATED",
      tokenHash: sha256Hex(token),
      tokenExpiresAt: new Date(Date.now() + ttlHours * 3600 * 1000),
      assignedStaffId: input.assignedStaffId || undefined,
      createdById: input.createdById || undefined,
    },
    include: { applicant: true, employer: true, country: true, job: { include: { occupation: true } } },
  });
  const questions = await selectQuestions(interview, 12, [...(input.pinQuestionIds || []), ...(input.extraQuestionIds || [])]);
  await prisma.interviewQuestion.createMany({
    data: questions.map((q, i) => ({ interviewId: interview.id, questionId: q.id, order: i + 1, text: q.text, category: q.category })),
  });
  const base = (process.env.INTERVIEW_LINK_BASE || `${process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "https://fcai.firstclassemployment.com"}/ai-interview`).replace(/\/$/, "");
  return { interview, token, link: `${base}/${reference}?token=${token}`, questionCount: questions.length };
}

export function sarahOpening(interview: { applicant: { fullName: string } }) {
  return {
    greeting: sarahGreeting({ applicantName: interview.applicant.fullName }),
    introduction: SARAH_DEFAULTS.introduction,
    closing: SARAH_DEFAULTS.closing,
  };
}
