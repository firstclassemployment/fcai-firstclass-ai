import { prisma } from "../prisma";
import { sha256Hex } from "../auth";
export async function loadInterview(ref: string, token?: string | null) {
  const interview = await prisma.interview.findUnique({ where: { reference: ref }, include: {
    applicant: true, employer: true, country: true, job: { include: { occupation: true } }, visaCategory: true,
    questions: { orderBy: { order: "asc" }, include: { question: { include: { approvedAnswers: { orderBy: { version: "desc" }, take: 1 } } } } },
    responses: { orderBy: { order: "asc" } },
  } });
  if (!interview) return null;
  if (token) {
    if (!interview.tokenHash || sha256Hex(token) !== interview.tokenHash) return null;
    if (interview.tokenExpiresAt && interview.tokenExpiresAt < new Date() && !["COMPLETED","REVIEWED"].includes(interview.status)) return null;
  }
  return interview;
}
export function tokenFrom(req: Request, body?: any): string | null {
  const url = new URL(req.url);
  return body?.token || url.searchParams.get("token") || req.headers.get("x-interview-token") || null;
}
