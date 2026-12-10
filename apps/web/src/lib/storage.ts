import path from "path";
import os from "os";
import { stat } from "fs/promises";

/**
 * Persistent private-storage root for uploads (recordings, applicant
 * documents, branding logo, Sarah avatar).
 *
 * IMPORTANT (Hostinger): git redeploys replace the app folder, which wiped
 * everything under the old default `./uploads` inside the app dir — recorded
 * videos and the logo disappeared on every deploy. So:
 * - STORAGE_LOCAL_PATH set to an ABSOLUTE path -> used as-is (recommended on
 *   the server, e.g. /home/<user>/fcai-storage/uploads — set it in the
 *   Hostinger panel env vars).
 * - A RELATIVE value (default "./uploads") -> resolved under the OS home
 *   directory (<home>/fcai-storage/uploads), OUTSIDE the deployed app folder,
 *   so redeploys cannot wipe it.
 * Reads fall back to the legacy cwd-relative location so files uploaded
 * before this change (local dev) keep working.
 */
function relClean(env: string): string {
  let rel = env.replace(/\\/g, "/");
  while (rel.startsWith("./") || rel.startsWith("../")) rel = rel.replace(/^\.\.\//, "").replace(/^\.\//, "");
  return rel || "uploads";
}

export function storageRoot(): string {
  const env = process.env.STORAGE_LOCAL_PATH || "./uploads";
  if (path.isAbsolute(env)) return env;
  return path.join(os.homedir(), "fcai-storage", ...relClean(env).split("/").filter(Boolean));
}

function legacyRoot(): string {
  return path.join(process.cwd(), process.env.STORAGE_LOCAL_PATH || "./uploads");
}

/** Absolute path under the persistent storage root (for writes and primary reads). */
export function storagePath(...segments: string[]): string {
  return path.join(storageRoot(), ...segments);
}

/** Candidate locations for an existing stored file, persistent first, then legacy app-dir locations. */
export function storageCandidates(...segments: string[]): string[] {
  const env = process.env.STORAGE_LOCAL_PATH || "./uploads";
  const rel = relClean(env);
  const candidates = [
    storagePath(...segments),
    path.join(legacyRoot(), ...segments),
    // Previous deployment layouts: one level up from the app cwd, and home-relative
    path.join(process.cwd(), "..", rel, ...segments),
  ];
  return Array.from(new Set(candidates));
}

/** First candidate that exists on disk, else the primary persistent path. */
export async function resolveExistingStoragePath(...segments: string[]): Promise<string> {
  const candidates = storageCandidates(...segments);
  for (const c of candidates) {
    try { await stat(c); return c; } catch { /* try next */ }
  }
  return candidates[0];
}
