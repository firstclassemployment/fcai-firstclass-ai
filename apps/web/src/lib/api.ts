import { NextResponse } from "next/server";
import { getSessionUser, audit } from "./auth";
import { hasPermission } from "./rbac";

export function ok(data: unknown, status = 200, extra?: Record<string, unknown>) {
  return NextResponse.json({ success: true, data, ...(extra || {}) }, { status });
}
export function fail(message: string, status = 400) {
  return NextResponse.json({ success: false, error: message }, { status });
}
export function handleError(e: unknown) {
  const msg = e instanceof Error ? e.message : "Server error";
  if (msg === "UNAUTHORIZED") return fail("Not signed in", 401);
  if (msg === "FORBIDDEN") return fail("You do not have permission for this action", 403);
  console.error(e);
  return fail(msg, 500);
}
/** Guard: returns session user or throws UNAUTHORIZED/FORBIDDEN */
export async function guard(permission?: string) {
  const u = await getSessionUser();
  if (!u) throw new Error("UNAUTHORIZED");
  if (permission && !hasPermission(u.role, permission)) throw new Error("FORBIDDEN");
  return u;
}
export async function guardAny(permissions: string[]) {
  const u = await getSessionUser();
  if (!u) throw new Error("UNAUTHORIZED");
  if (!permissions.some((p) => hasPermission(u.role, p)) && !hasPermission(u.role, "dashboard:view")) throw new Error("FORBIDDEN");
  return u;
}
export { audit };
export async function jsonBody(req: Request) {
  try { return await req.json(); } catch { return {}; }
}
export function pagination(req: Request) {
  const url = new URL(req.url);
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1"));
  const pageSize = Math.min(100, Math.max(1, parseInt(url.searchParams.get("pageSize") || "25")));
  const q = url.searchParams.get("q") || "";
  return { page, pageSize, q, skip: (page - 1) * pageSize };
}
export function parseJsonArray(text?: string | null): string[] {
  if (!text) return [];
  try { const v = JSON.parse(text); return Array.isArray(v) ? v.map(String) : [String(v)]; } catch { return text.split(/\n|;/).map(s=>s.trim()).filter(Boolean); }
}
export function stringifyList(v: unknown): string {
  if (Array.isArray(v)) return JSON.stringify(v.map(String));
  if (typeof v === "string") { const s = v.trim(); if (s.startsWith("[")) return s; return JSON.stringify(s.split(/\n|;/).map(x=>x.trim()).filter(Boolean)); }
  return "[]";
}
