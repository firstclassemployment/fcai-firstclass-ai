import { prisma } from "@/lib/prisma";
import { verifyPassword, createSession, audit } from "@/lib/auth";
import { ok, fail, handleError, jsonBody } from "@/lib/api";

export async function POST(req: Request) {
  try {
    const { email, password } = await jsonBody(req);
    if (!email || !password) return fail("Email and password are required", 400);
    const user = await prisma.user.findUnique({ where: { email: String(email).toLowerCase().trim() }, include: { role: true } });
    if (!user || !user.isActive) return fail("Invalid email or password", 401);
    if (!(await verifyPassword(String(password), user.passwordHash))) return fail("Invalid email or password", 401);
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const session = { id: user.id, email: user.email, fullName: user.fullName, role: user.role.name, roleName: user.role.description || user.role.name };
    await createSession(session);
    await audit(user.id, "LOGIN", "User", user.id);
    return ok({ user: session });
  } catch (e) { return handleError(e); }
}
