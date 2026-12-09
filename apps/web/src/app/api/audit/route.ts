
import { prisma } from "@/lib/prisma";
import { ok, handleError, pagination, guard } from "@/lib/api";
export async function GET(req: Request) {
  try {
    await guard("audit:view");
    const { page, pageSize, q, skip } = pagination(req);
    const where: any = q ? { OR: [{ action: { contains: q } }, { entity: { contains: q } }, { details: { contains: q } }] } : {};
    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({ where, skip, take: pageSize, orderBy: { createdAt: "desc" }, include: { user: { select: { fullName: true, email: true } } } }),
      prisma.auditLog.count({ where }),
    ]);
    return ok({ items, total, page, pageSize });
  } catch (e) { return handleError(e); }
}
