import { prisma } from "../prisma";

/**
 * Live (staff-conducted) interview signaling session, stored as JSON in
 * SystemSetting under `livecall:<interviewId>` — no schema migration needed,
 * works identically on SQLite/Postgres/MySQL and survives redeploys of code
 * (the row is in the DB). Media itself is peer-to-peer WebRTC between the
 * staff and applicant browsers; this store only carries offer/answer/ICE
 * candidates + presence + the current question sent by the interviewer.
 * Clients poll it every ~1.5s.
 */
export interface LiveSession {
  state: "waiting" | "live" | "ended" | "completed";
  staffId?: string;
  staffName?: string;
  applicantName?: string;
  applicantConsent?: boolean;
  staffJoinedAt?: string;
  applicantJoinedAt?: string;
  callStartedAt?: string;
  endedAt?: string;
  offer: { type: string; sdp: string } | null;
  answer: { type: string; sdp: string } | null;
  candidatesStaff: any[];
  candidatesApplicant: any[];
  currentQuestion: { text: string; order?: number; at: string } | null;
}

export function emptyLiveSession(): LiveSession {
  return {
    state: "waiting",
    offer: null,
    answer: null,
    candidatesStaff: [],
    candidatesApplicant: [],
    currentQuestion: null,
  };
}

const keyFor = (interviewId: string) => `livecall:${interviewId}`;

export async function getLiveSession(interviewId: string): Promise<LiveSession> {
  try {
    const row = await prisma.systemSetting.findUnique({ where: { key: keyFor(interviewId) } });
    if (!row) return emptyLiveSession();
    return { ...emptyLiveSession(), ...JSON.parse(row.value) };
  } catch {
    return emptyLiveSession();
  }
}

export async function saveLiveSession(interviewId: string, session: LiveSession): Promise<LiveSession> {
  const value = JSON.stringify(session);
  await prisma.systemSetting.upsert({
    where: { key: keyFor(interviewId) },
    update: { value },
    create: { key: keyFor(interviewId), value },
  });
  return session;
}

/** Read-modify-write helper (polling clients are low-frequency; last-write-wins races are acceptable here). */
export async function updateLiveSession(interviewId: string, fn: (s: LiveSession) => LiveSession): Promise<LiveSession> {
  const current = await getLiveSession(interviewId);
  return saveLiveSession(interviewId, fn(current));
}
