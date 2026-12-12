import { prisma } from "../prisma";
import { createHash, randomInt, timingSafeEqual } from "crypto";

/**
 * One-time login codes: 6 digits, stored hashed (never plaintext) in
 * SystemSetting `otp:<userId>`, 10-minute expiry, max 5 attempts, 30s resend
 * cooldown, single-use (deleted on success/expiry/lockout).
 */
export interface OtpRecord {
  hash: string;
  expiresAt: number;
  attempts: number;
  sentAt: number;
  channel: "sms" | "email";
}

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_COOLDOWN_MS = 30 * 1000;
export const OTP_MAX_ATTEMPTS = 5;

const keyFor = (userId: string) => `otp:${userId}`;

function hashOtp(userId: string, otp: string): string {
  return createHash("sha256").update(`${userId}:${otp}:${process.env.AUTH_SECRET || "fcai-otp"}`).digest("hex");
}

export async function getOtpRecord(userId: string): Promise<OtpRecord | null> {
  try {
    const row = await prisma.systemSetting.findUnique({ where: { key: keyFor(userId) } });
    if (!row) return null;
    const parsed = JSON.parse(row.value);
    return parsed && typeof parsed.hash === "string" ? parsed : null;
  } catch {
    return null;
  }
}

export async function clearOtp(userId: string): Promise<void> {
  await prisma.systemSetting.delete({ where: { key: keyFor(userId) } }).catch(() => null);
}

/** Generate + store a new OTP for the user. Returns the plaintext code (for sending only — never stored). */
export async function createOtp(userId: string, channel: "sms" | "email"): Promise<string> {
  const otp = String(randomInt(0, 1000000)).padStart(6, "0");
  const record: OtpRecord = {
    hash: hashOtp(userId, otp),
    expiresAt: Date.now() + OTP_TTL_MS,
    attempts: 0,
    sentAt: Date.now(),
    channel,
  };
  const value = JSON.stringify(record);
  await prisma.systemSetting.upsert({
    where: { key: keyFor(userId) },
    update: { value },
    create: { key: keyFor(userId), value },
  });
  return otp;
}

/** Seconds left of resend cooldown (0 = can send now). */
export function otpCooldownRemaining(record: OtpRecord | null): number {
  if (!record) return 0;
  const left = Math.ceil((record.sentAt + OTP_COOLDOWN_MS - Date.now()) / 1000);
  return left > 0 ? left : 0;
}

export async function verifyOtp(userId: string, otpRaw: string): Promise<boolean> {
  const record = await getOtpRecord(userId);
  if (!record) return false;
  if (Date.now() > record.expiresAt || record.attempts >= OTP_MAX_ATTEMPTS) {
    await clearOtp(userId);
    return false;
  }
  const otp = String(otpRaw || "").replace(/[^\d]/g, "");
  if (!/^\d{6}$/.test(otp)) return false;
  const candidate = hashOtp(userId, otp);
  const a = Buffer.from(candidate);
  const b = Buffer.from(record.hash);
  const matches = a.length === b.length && timingSafeEqual(a, b);
  if (!matches) {
    const updated = { ...record, attempts: record.attempts + 1 };
    if (updated.attempts >= OTP_MAX_ATTEMPTS) {
      await clearOtp(userId);
    } else {
      await prisma.systemSetting.upsert({
        where: { key: keyFor(userId) },
        update: { value: JSON.stringify(updated) },
        create: { key: keyFor(userId), value: JSON.stringify(updated) },
      }).catch(() => null);
    }
    return false;
  }
  await clearOtp(userId); // single-use
  return true;
}
