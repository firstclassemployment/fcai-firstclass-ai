
import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit, hashPassword } from "@/lib/auth";
import { getUserMobile9, setUserMobile, formatMobile9, normalizeMobile9 } from "@/lib/services/staff-mobile";
export async function GET(_r: Request, ctx: { params: { id: string } }) {
  try { await guard("users:manage"); const item = await prisma.user.findUnique({ where: { id: ctx.params.id }, include: { role: true } }); if (!item) return fail("Not found", 404); const { passwordHash, ...safe } = item as any; const nine = await getUserMobile9(item.id).catch(() => null); return ok({ ...safe, telephone: formatMobile9(nine) }); } catch (e) { return handleError(e); }
}
export async function PUT(req: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("users:manage"); const b = await jsonBody(req);
    const mobileRaw = b.telephone ?? b.mobile;
    if (mobileRaw !== undefined && String(mobileRaw).trim() !== "" && !normalizeMobile9(mobileRaw)) return ok({ success: false, error: "Invalid mobile number (expected Sri Lankan format e.g. 0771234567)." }, 400);
    const data: any = {};
    if (b.fullName) data.fullName = String(b.fullName);
    if (b.email) data.email = String(b.email).toLowerCase();
    if (b.roleId) data.roleId = String(b.roleId);
    if (typeof b.isActive === "boolean") data.isActive = b.isActive;
    if (b.password) data.passwordHash = await hashPassword(String(b.password));
    const updated = await prisma.user.update({ where: { id: ctx.params.id }, data, include: { role: true } });
    if (mobileRaw !== undefined) await setUserMobile(ctx.params.id, mobileRaw).catch(() => null);
    const { passwordHash, ...safe } = updated as any;
    const nineNow = await getUserMobile9(ctx.params.id).catch(() => null);
    await audit(u.id, "UPDATE_USER", "User", ctx.params.id);
    return ok({ ...safe, telephone: formatMobile9(nineNow) });
  } catch (e) { return handleError(e); }
}
export async function DELETE(req: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("users:manage"); // SUPER_ADMIN only (see rbac.ts)
    const targetId = ctx.params.id;
    if (u.id === targetId) return ok({ success: false, error: "You cannot deactivate or delete your own account" }, 400);
    const url = new URL(req.url);
    const hard = url.searchParams.get("hard") === "true";
    const target = await prisma.user.findUnique({ where: { id: targetId }, include: { role: true } });
    if (!target) return fail("User not found", 404);
    if (!hard) {
      // Default DELETE = deactivate (soft, reversible via Activate)
      await prisma.user.update({ where: { id: targetId }, data: { isActive: false } });
      await audit(u.id, "DEACTIVATE_USER", "User", targetId, target.email);
      return ok({ deactivated: true });
    }
    // Permanent deletion (?hard=true) — Super Admin only.
    // Safety: only inactive/deactivated accounts may be permanently deleted.
    if (target.isActive) return ok({ success: false, error: "Deactivate this account first, then delete it permanently." }, 400);
    // Safety: never delete the last active Super Administrator.
    if (target.role?.name === "SUPER_ADMIN") {
      const superAdmins = await prisma.user.count({ where: { isActive: true, role: { name: "SUPER_ADMIN" } } });
      if (superAdmins <= 1) return ok({ success: false, error: "Cannot delete the last active Super Administrator." }, 400);
    }
    // Detach interview references (history is preserved; staff fields are nulled, audit rows keep their action with user=null)
    await prisma.interview.updateMany({ where: { OR: [{ assignedStaffId: targetId }, { createdById: targetId }] }, data: { assignedStaffId: null, createdById: null } });
    await prisma.systemSetting.deleteMany({ where: { key: { in: [`userMobile:${targetId}`, `otp:${targetId}`] } } }).catch(() => null);
    await prisma.user.delete({ where: { id: targetId } });
    await audit(u.id, "DELETE_USER_PERMANENT", "User", targetId, `${target.email} (${target.role?.name || ""})`);
    await prisma.notification.create({ data: { title: "Staff account deleted", message: `Super Admin permanently deleted deactivated account ${target.email}.` } }).catch(() => null);
    return ok({ deletedPermanently: true });
  } catch (e) { return handleError(e); }
}
