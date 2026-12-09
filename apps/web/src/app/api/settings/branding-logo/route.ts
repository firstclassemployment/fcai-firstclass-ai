import { ok, handleError, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { saveBrandingLogo, removeBrandingLogo, getBrandingLogoMeta } from "@/lib/services/branding";

/** Upload/replace the central branding logo (settings:manage, multipart file). */
export async function POST(req: Request) {
  try {
    const u = await guard("settings:manage");
    const form = await req.formData();
    const file = form.get("file") as File | null;
    if (!file) return ok({ success: false, error: "No logo file received (field name: file)." }, 400);
    const meta = await saveBrandingLogo(file);
    await audit(u.id, "UPLOAD_BRANDING_LOGO", "SystemSetting", "brandingLogo", meta.fileName);
    return ok({ ...meta, message: "Branding logo saved. It now appears in the sidebar, login page, reports and desktop app." }, 201);
  } catch (e) { return handleError(e); }
}

export async function DELETE() {
  try {
    const u = await guard("settings:manage");
    await removeBrandingLogo();
    await audit(u.id, "DELETE_BRANDING_LOGO", "SystemSetting", "brandingLogo");
    return ok({ removed: true });
  } catch (e) { return handleError(e); }
}

export async function GET() {
  try {
    await guard("dashboard:view");
    return ok(await getBrandingLogoMeta());
  } catch (e) { return handleError(e); }
}
