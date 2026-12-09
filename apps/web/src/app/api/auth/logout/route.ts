import { destroySession, getSessionUser, audit } from "@/lib/auth";
import { ok } from "@/lib/api";
export async function POST() { const u = await getSessionUser(); if (u) await audit(u.id, "LOGOUT"); destroySession(); return ok({ signedOut: true }); }
