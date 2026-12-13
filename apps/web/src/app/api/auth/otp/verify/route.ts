import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody } from "@/lib/api";
import { createSession, audit } from "@/lib/auth";
import { normalizeMobile9, findUserByMobile9 } from "@/lib/services/staff-mobile";
import { verifyOtp } from "@/lib/services/otp";

/** Verify a 6-digit mobile OTP and start a staff session (same session as email+password login). */
export async function POST(req: Request) {
  try {
    const b = await jsonBody(req);
    const emailInput = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
    const nine = normalizeMobile9(b.mobile ?? b.phone ?? "");
    if (!emailInput && !nine) return fail("Enter your registered mobile number or email address.", 400);
    if (emailInput && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput)) return fail("Enter a valid email address.", 400);
    const user = emailInput
      ? await prisma.user.findUnique({ where: { email: emailInput }, include: { role: true } })
      : await findUserByMobile9(nine || "");
    if (!user || !user.isActive) return fail("Invalid or expired code. Please request a new code.", 401);
    const valid = await verifyOtp(user.id, String(b.otp ?? ""));
    if (!valid) return fail("Invalid or expired code. Please request a new code.", 401);
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const session = { id: user.id, email: user.email, fullName: user.fullName, role: user.role.name, roleName: user.role.description || user.role.name };
    await createSession(session);
    await audit(user.id, "LOGIN_OTP", "User", user.id);
    return ok({ user: session });
  } catch (e) { return handleError(e); }
}
