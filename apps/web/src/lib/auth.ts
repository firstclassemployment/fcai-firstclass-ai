import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { prisma } from "./prisma";
import { hasPermission } from "./rbac";

const SECRET = new TextEncoder().encode(
  process.env.AUTH_SECRET || process.env.SESSION_SECRET || "dev-only-change-me-auth-secret-at-least-32-chars"
);
export const COOKIE = "fcai_session";

export interface SessionUser { id: string; email: string; fullName: string; role: string; roleName: string }

export async function hashPassword(pw: string) { return bcrypt.hash(pw, 12); }
export async function verifyPassword(pw: string, hash: string) { return bcrypt.compare(pw, hash); }

export async function createSession(user: SessionUser) {
  const token = await new SignJWT({ ...user })
    .setProtectedHeader({ alg: "HS256" }).setIssuedAt()
    .setExpirationTime("8h").sign(SECRET);
  cookies().set(COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 8 * 3600, secure: process.env.NODE_ENV === "production" });
  return token;
}
export function destroySession() {
  // Explicitly expire the cookie with the same attributes it was set with,
  // so the browser reliably drops the session on sign-out.
  cookies().set(COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0, secure: process.env.NODE_ENV === "production" });
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const t = cookies().get(COOKIE)?.value;
  if (!t) return null;
  try {
    const { payload } = await jwtVerify(t, SECRET);
    return payload as unknown as SessionUser;
  } catch { return null; }
}

export async function requirePermission(code: string): Promise<SessionUser> {
  const u = await getSessionUser();
  if (!u) throw new Error("UNAUTHORIZED");
  if (!hasPermission(u.role, code)) throw new Error("FORBIDDEN");
  return u;
}

export async function audit(userId: string | null, action: string, entity?: string, entityId?: string, details?: string) {
  try {
    await prisma.auditLog.create({ data: { userId: userId || undefined, action, entity, entityId, details: details?.slice(0, 4000) } });
  } catch { /* audit must never break the request */ }
}

export function sha256Hex(input: string): string {
  // Node crypto available server-side only (this file is server-only via next/headers usage)
  const { createHash } = require("crypto") as typeof import("crypto");
  return createHash("sha256").update(input).digest("hex");
}
export function maskPassport(p?: string | null): string {
  if (!p) return "";
  if (p.length <= 4) return "•".repeat(p.length);
  return "•".repeat(Math.max(4, p.length - 4)) + p.slice(-4);
}
