
import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit, hashPassword } from "@/lib/auth";
export async function GET(_r: Request, ctx: { params: { id: string } }) {
  try { await guard("users:manage"); const item = await prisma.user.findUnique({ where: { id: ctx.params.id }, include: { role: true } }); if (!item) return fail("Not found", 404); const { passwordHash, ...safe } = item as any; return ok(safe); } catch (e) { return handleError(e); }
}
export async function PUT(req: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("users:manage"); const b = await jsonBody(req);
    const data: any = {};
    if (b.fullName) data.fullName = String(b.fullName);
    if (b.email) data.email = String(b.email).toLowerCase();
    if (b.roleId) data.roleId = String(b.roleId);
    if (typeof b.isActive === "boolean") data.isActive = b.isActive;
    if (b.password) data.passwordHash = await hashPassword(String(b.password));
    const updated = await prisma.user.update({ where: { id: ctx.params.id }, data, include: { role: true } });
    const { passwordHash, ...safe } = updated as any;
    await audit(u.id, "UPDATE_USER", "User", ctx.params.id);
    return ok(safe);
  } catch (e) { return handleError(e); }
}
export async function DELETE(_r: Request, ctx: { params: { id: string } }) {
  try { const u = await guard("users:manage"); if (u.id === ctx.params.id) return ok({ success: false, error: "You cannot deactivate yourself" }, 400); await prisma.user.update({ where: { id: ctx.params.id }, data: { isActive: false } }); await audit(u.id, "DEACTIVATE_USER", "User", ctx.params.id); return ok({ deactivated: true }); } catch (e) { return handleError(e); }
}
