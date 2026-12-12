import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { getStoredDialogCreds, testDialogLogin } from "@/lib/services/invite";

/**
 * Dialog eSMS credentials management (Super Admin / settings:manage).
 * Stored server-side in SystemSetting `dialogEsmsCreds` — the password is
 * NEVER returned by GET (only hasPassword) and never written to the audit log.
 * Used as fallback when DIALOG_ESMS_* env vars are not set on the server.
 */
export async function GET() {
  try {
    await guard("settings:manage");
    const stored = await getStoredDialogCreds().catch(() => null);
    return ok({
      username: stored?.username || process.env.DIALOG_ESMS_USERNAME || "",
      mask: stored?.mask || process.env.DIALOG_ESMS_MASK || "FIRST CLASS",
      hasPassword: !!(stored?.password || process.env.DIALOG_ESMS_PASSWORD),
      source: stored ? "settings" : process.env.DIALOG_ESMS_USERNAME ? "environment" : "none",
    });
  } catch (e) { return handleError(e); }
}

export async function PUT(req: Request) {
  try {
    const u = await guard("settings:manage");
    const b = await jsonBody(req);

    if (b.test === true) {
      const result = await testDialogLogin(
        typeof b.username === "string" && b.username.trim() ? b.username.trim() : undefined,
        typeof b.password === "string" && b.password ? b.password : undefined
      );
      return ok({ ok: result.ok, message: result.message });
    }

    const existing = await getStoredDialogCreds().catch(() => null);
    const username = typeof b.username === "string" && b.username.trim() ? b.username.trim() : existing?.username || process.env.DIALOG_ESMS_USERNAME || "";
    if (!username) return fail("Dialog eSMS API username is required.", 400);
    const password = typeof b.password === "string" && b.password ? b.password : existing?.password || process.env.DIALOG_ESMS_PASSWORD || "";
    if (!password) return fail("Dialog eSMS API password is required.", 400);
    const mask = (typeof b.mask === "string" && b.mask.trim() ? b.mask.trim() : existing?.mask || process.env.DIALOG_ESMS_MASK || "FIRST CLASS").slice(0, 11);

    const value = JSON.stringify({ username, password, mask });
    await prisma.systemSetting.upsert({
      where: { key: "dialogEsmsCreds" },
      update: { value },
      create: { key: "dialogEsmsCreds", value },
    });
    await audit(u.id, "UPDATE_DIALOG_ESMS_SETTINGS", "SystemSetting", "dialogEsmsCreds", `username=${username} mask=${mask}`);
    return ok({ username, mask, hasPassword: true, message: "Dialog eSMS settings saved. SMS sending now uses these credentials (no server restart needed)." });
  } catch (e) { return handleError(e); }
}
