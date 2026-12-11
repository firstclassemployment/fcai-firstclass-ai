import { prisma } from "../prisma";
import { mkdir, appendFile } from "fs/promises";
import path from "path";
import { storagePath } from "../storage";

/**
 * Append one recording part (same continuous MediaRecorder stream) to the
 * interview's single video file, keeping a single InterviewRecording row.
 * Used by both the applicant portal upload and the staff live-recording upload.
 */
export async function appendRecordingPart(
  interview: { id: string; reference: string },
  file: { name: string; size: number; bytes: Buffer },
  type: string,
  consent: boolean
) {
  const ext = /\.mp4$/i.test(file.name) ? "mp4" : "webm"; // iPhone Safari records MP4, Chrome WebM
  const singleName = `interview-${interview.reference.replace(/[^A-Za-z0-9-]/g, "")}.${ext}`;
  const filePath = `recordings/${interview.reference}/${singleName}`;
  const dir = storagePath("recordings", interview.reference); // persistent (survives redeploys)
  await mkdir(dir, { recursive: true });
  await appendFile(path.join(dir, singleName), file.bytes);
  const existing = await prisma.interviewRecording.findFirst({
    where: { interviewId: interview.id, filePath },
    orderBy: { createdAt: "asc" },
  });
  if (existing) {
    return prisma.interviewRecording.update({
      where: { id: existing.id },
      data: { sizeBytes: { increment: file.size }, consentGiven: consent || existing.consentGiven },
    });
  }
  return prisma.interviewRecording.create({
    data: { interviewId: interview.id, type, filePath, sizeBytes: file.size, consentGiven: consent },
  });
}
