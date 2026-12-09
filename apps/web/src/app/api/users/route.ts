
import { prisma } from "@/lib/prisma";
import { ok, handleError, jsonBody, pagination, guard } from "@/lib/api";
import { audit, hashPassword } from "@/lib/auth";
export async function GET(req: Request) {
  try {
    await guard("users:manage");
    const { page, pageSize, q, skip } = pagination(req);
    const where: any = q ? { OR: [{ fullName: { contains: q } }, { email: { contains: q } }] } : {};
    const [items, total] = await Promise.all([
      prisma.user.findMany({ where, skip, take: pageSize, orderBy: { createdAt: "asc" }, include: { role: true, _count: { select: { assignedInterviews: true } } } }),
      prisma.user.count({ where }),
    ]);
    return ok({ items: items.map(({ passwordHash, ...rest }: any) => rest), total, page, pageSize });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const u = await guard("users:manage"); const b = await jsonBody(req);
    if (!b.email || !b.password || !b.fullName || !b.roleId) return ok({ success: false, error: "email, password, fullName, roleId required" }, 400);
    const created = await prisma.user.create({ data: { email: String(b.email).toLowerCase(), fullName: String(b.fullName), passwordHash: await hashPassword(String(b.password)), roleId: String(b.roleId), isActive: b.isActive !== false }, include: { role: true } });
    const { passwordHash, ...safe } = created as any;
    await audit(u.id, "CREATE_USER", "User", created.id, created.role.name);
    return ok(safe, 201);
  } catch (e) { return handleError(e); }
}
