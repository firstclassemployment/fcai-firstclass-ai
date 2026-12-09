import { prisma } from "./prisma";
import { ok, fail, handleError, jsonBody, pagination, guard } from "./api";
import { audit } from "./auth";
import { hasPermission } from "./rbac";
import { getSessionUser } from "./auth";

type Delegate = any;
interface CrudOpts {
  model: Delegate; entity: string; managePermission: string; viewPermission?: string;
  searchFields: string[]; include?: any; orderBy?: any; pick: (body: any, partial?: boolean) => Record<string, unknown>;
  uniqueWhere?: (body: any) => any;
}

/** Generic guarded CRUD handler factory used by all admin modules (RBAC + audit + pagination). */
export function crudHandlers(opts: CrudOpts) {
  const viewPerm = opts.viewPermission || opts.managePermission;
  async function GET(req: Request) {
    try {
      const u = await getSessionUser();
      if (!u) throw new Error("UNAUTHORIZED");
      const allowed = hasPermission(u.role, viewPerm) || hasPermission(u.role, "dashboard:view") || hasPermission(u.role, "reports:view");
      if (!allowed && opts.entity !== "countries") { /* employers/jobs etc still need staff; fallthrough check below */ }
      if (!hasPermission(u.role, "dashboard:view") && !hasPermission(u.role, viewPerm)) throw new Error("FORBIDDEN");
      const { page, pageSize, q, skip } = pagination(req);
      const where: any = {};
      if (q && opts.searchFields.length) where.OR = opts.searchFields.map(f => ({ [f]: { contains: q } }));
      const url = new URL(req.url);
      const status = url.searchParams.get("status");
      if (status && "status" in (opts.model as any)) { /* applied by callers via field if present */ }
      const [items, total] = await Promise.all([
        opts.model.findMany({ where, skip, take: pageSize, orderBy: opts.orderBy || { createdAt: "desc" }, include: opts.include }),
        opts.model.count({ where }),
      ]);
      return ok({ items, total, page, pageSize });
    } catch (e) { return handleError(e); }
  }
  async function POST(req: Request) {
    try {
      const u = await guard(opts.managePermission);
      const body = await jsonBody(req);
      const data = opts.pick(body);
      const created = await opts.model.create({ data, include: opts.include });
      await audit(u.id, `CREATE_${opts.entity.toUpperCase()}`, opts.entity, created.id);
      return ok(created, 201);
    } catch (e) { return handleError(e); }
  }
  return { GET, POST };
}

export function crudItemHandlers(opts: CrudOpts & { param?: string }) {
  const viewPerm = opts.viewPermission || opts.managePermission;
  async function GET(_req: Request, ctx: { params: { id: string } }) {
    try {
      const u = await getSessionUser();
      if (!u) throw new Error("UNAUTHORIZED");
      if (!hasPermission(u.role, "dashboard:view") && !hasPermission(u.role, viewPerm)) throw new Error("FORBIDDEN");
      const item = await opts.model.findUnique({ where: { id: ctx.params.id }, include: opts.include });
      if (!item) return fail("Not found", 404);
      return ok(item);
    } catch (e) { return handleError(e); }
  }
  async function PUT(req: Request, ctx: { params: { id: string } }) {
    try {
      const u = await guard(opts.managePermission);
      const body = await jsonBody(req);
      const updated = await opts.model.update({ where: { id: ctx.params.id }, data: opts.pick(body, true), include: opts.include });
      await audit(u.id, `UPDATE_${opts.entity.toUpperCase()}`, opts.entity, ctx.params.id);
      return ok(updated);
    } catch (e) { return handleError(e); }
  }
  async function DELETE(_req: Request, ctx: { params: { id: string } }) {
    try {
      const u = await guard(opts.managePermission);
      await opts.model.delete({ where: { id: ctx.params.id } });
      await audit(u.id, `DELETE_${opts.entity.toUpperCase()}`, opts.entity, ctx.params.id);
      return ok({ deleted: true });
    } catch (e) { return handleError(e); }
  }
  return { GET, PUT, DELETE };
}

export const s = (v: any): any => (v === "" || v === undefined || v === null ? undefined : String(v));
export const b = (v: any, d = false) => (typeof v === "boolean" ? v : v === undefined ? d : !!v);
export { prisma };
