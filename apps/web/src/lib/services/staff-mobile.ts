import { prisma } from "../prisma";

/**
 * Staff mobile numbers for OTP login, stored per-user in SystemSetting
 * (`userMobile:<userId>` = normalised 9-digit subscriber number, e.g. 771234567).
 * Kept out of the User table so this works on every deployed database without
 * a schema migration (same pattern as pinned questions / live-call sessions).
 */
export function normalizeMobile9(raw: unknown): string | null {
  let d = String(raw ?? "").replace(/[^\d]/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("94") && d.length === 11) d = d.slice(2);
  else if (d.startsWith("0") && d.length === 10) d = d.slice(1);
  return /^7\d{8}$/.test(d) ? d : null;
}

export function formatMobile9(nine: string | null | undefined): string | null {
  return nine ? `0${nine}` : null;
}

export async function getUserMobile9(userId: string): Promise<string | null> {
  try {
    const row = await prisma.systemSetting.findUnique({ where: { key: `userMobile:${userId}` } });
    const v = row?.value ? normalizeMobile9(row.value) : null;
    return v;
  } catch {
    return null;
  }
}

export async function setUserMobile(userId: string, raw: unknown): Promise<string | null> {
  const rawStr = String(raw ?? "").trim();
  if (!rawStr) {
    await prisma.systemSetting.delete({ where: { key: `userMobile:${userId}` } }).catch(() => null);
    return null;
  }
  const nine = normalizeMobile9(rawStr);
  if (!nine) throw new Error("Invalid Sri Lankan mobile number (expected 07XXXXXXXX).");
  await prisma.systemSetting.upsert({
    where: { key: `userMobile:${userId}` },
    update: { value: nine },
    create: { key: `userMobile:${userId}`, value: nine },
  });
  return nine;
}

export async function getAllUserMobiles(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const rows = await prisma.systemSetting.findMany({ where: { key: { startsWith: "userMobile:" } } });
    for (const r of rows) {
      const nine = normalizeMobile9(r.value);
      if (nine) map.set(r.key.slice("userMobile:".length), nine);
    }
  } catch { /* no mobiles stored yet */ }
  return map;
}

export async function findUserByMobile9(nine: string): Promise<any | null> {
  const mobiles = await getAllUserMobiles();
  if (!mobiles.size) return null;
  const ids = Array.from(mobiles.entries()).filter(([, v]) => v === nine).map(([k]) => k);
  if (!ids.length) return null;
  return prisma.user.findFirst({ where: { id: { in: ids } }, include: { role: true } });
}
