import { prisma } from "./prisma";

/** Format: FCEI-DDMMYYYY-000125 (zero-padded daily sequence, unique) */
export async function nextInterviewReference(): Promise<string> {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = String(now.getFullYear());
  const prefix = `FCEI-${dd}${mm}${yyyy}-`;
  const last = await prisma.interview.findFirst({
    where: { reference: { startsWith: prefix } },
    orderBy: { reference: "desc" },
  });
  let seq = 1;
  if (last) {
    const n = parseInt(last.reference.slice(prefix.length), 10);
    if (!Number.isNaN(n)) seq = n + 1;
  }
  return `${prefix}${String(seq).padStart(6, "0")}`;
}

export async function nextApplicantCode(): Promise<string> {
  // Max existing numeric suffix + 1 (count-based numbering collides after deletions:
  // e.g. codes up to APP-000009 exist with count 8 -> APP-000009 duplicate -> 500).
  const rows = await prisma.applicant.findMany({ select: { applicantCode: true } });
  let max = 0;
  for (const r of rows) {
    const n = parseInt(String(r.applicantCode || "").replace(/^APP-/i, ""), 10);
    if (!Number.isNaN(n) && n > max) max = n;
  }
  return `APP-${String(max + 1).padStart(6, "0")}`;
}

export function randomToken(bytes = 32): string {
  const { randomBytes } = require("crypto") as typeof import("crypto");
  return randomBytes(bytes).toString("hex");
}

export const INTERVIEW_STATUSES = [
  "DRAFT","PENDING","INVITATION_SENT","LINK_GENERATED","NOT_STARTED","STARTED","IN_PROGRESS","COMPLETED","EXPIRED","CANCELLED","REVIEWED",
] as const;

export const INTERVIEW_TYPES: Record<string,string> = {
  EMBASSY_MOCK: "Embassy Mock Interview",
  AGENCY: "Agency Interview",
  LIVE: "Live Interview (staff-conducted)",
  EMPLOYER: "Employer Interview",
  TECHNICAL: "Occupation-Specific Technical Interview",
  COMMUNICATION: "General Communication Interview",
  PRACTICE: "Practice Interview",
};
