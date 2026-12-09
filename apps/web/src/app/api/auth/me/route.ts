import { getSessionUser } from "@/lib/auth";
import { ok, fail } from "@/lib/api";
import { PERMISSIONS } from "@/lib/rbac";
export async function GET() {
  const u = await getSessionUser();
  if (!u) return fail("Not signed in", 401);
  const permissions = Object.keys(PERMISSIONS).filter(p => (PERMISSIONS[p] as readonly string[]).includes(u.role));
  return ok({ user: u, permissions });
}
