
import { prisma } from "@/lib/prisma";
import { ok, handleError, jsonBody, pagination, guard } from "@/lib/api";
import { audit, hashPassword } from "@/lib/auth";
import { getAllUserMobiles, setUserMobile, formatMobile9, normalizeMobile9 } from "@/lib/services/staff-mobile";
export async function GET(req: Request) {
  try {
    await guard("users:manage");
    const { page, pageSize, q, skip } = pagination(req);
    const where: any = q ? { OR: [{ fullName: { contains: q } }, { email: { contains: q } }] } : {};
    const [items, total] = await Promise.all([
      prisma.user.findMany({ where, skip, take: pageSize, orderBy: { createdAt: "asc" }, include: { role: true, _count: { select: { assignedInterviews: true } } } }),
      prisma.user.count({ where }),
    ]);
    const mobiles = await getAllUserMobiles().catch(() => new Map<string, string>());
    return ok({ items: items.map(({ passwordHash, ...rest }: any) => ({ ...rest, telephone: formatMobile9(mobiles.get(rest.id)) })), total, page, pageSize });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const u = await guard("users:manage"); const b = await jsonBody(req);
    if (!b.email || !b.password || !b.fullName || !b.roleId) return ok({ success: false, error: "email, password, fullName, roleId required" }, 400);
    const mobileRaw = b.telephone ?? b.mobile;
    if (mobileRaw && !normalizeMobile9(mobileRaw)) return ok({ success: false, error: "Invalid mobile number (expected Sri Lankan format e.g. 0771234567)." }, 400);
    const created = await prisma.user.create({ data: { email: String(b.email).toLowerCase(), fullName: String(b.fullName), passwordHash: await hashPassword(String(b.password)), roleId: String(b.roleId), isActive: b.isActive !== false }, include: { role: true } });
    if (mobileRaw) await setUserMobile(created.id, mobileRaw).catch(() => null);
    const { passwordHash, ...safe } = created as any;
    (safe as any).telephone = formatMobile9(normalizeMobile9(mobileRaw));
    await audit(u.id, "CREATE_USER", "User", created.id, created.role.name);
    return ok(safe, 201);
  } catch (e) { return handleError(e); }
}
