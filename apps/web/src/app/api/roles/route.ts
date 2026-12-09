import { prisma } from "@/lib/prisma";
import { ok, handleError, guard } from "@/lib/api";
export async function GET() {
  try { await guard("dashboard:view"); return ok(await prisma.role.findMany({ orderBy: { name: "asc" }, include: { permissions: { include: { permission: true } }, _count: { select: { users: true } } } })); }
  catch (e) { return handleError(e); }
}
