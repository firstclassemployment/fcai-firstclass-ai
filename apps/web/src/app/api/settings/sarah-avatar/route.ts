import { ok, handleError, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { saveSarahAvatar, removeSarahAvatar, getSarahAvatarMeta } from "@/lib/services/sarah-avatar";

/** Upload/replace Sarah's profile image (settings:manage, multipart file). */
export async function POST(req: Request) {
  try {
    const u = await guard("settings:manage");
    const form = await req.formData();
    const file = form.get("file") as File | null;
    if (!file) return ok({ success: false, error: "No image file received (field name: file)." }, 400);
    const meta = await saveSarahAvatar(file);
    await audit(u.id, "UPLOAD_SARAH_AVATAR", "SystemSetting", "sarahAvatar", meta.fileName);
    return ok({ ...meta, message: "Sarah's profile image saved. It now appears on the applicant interview screen." }, 201);
  } catch (e) { return handleError(e); }
}

export async function DELETE() {
  try {
    const u = await guard("settings:manage");
    await removeSarahAvatar();
    await audit(u.id, "DELETE_SARAH_AVATAR", "SystemSetting", "sarahAvatar");
    return ok({ removed: true });
  } catch (e) { return handleError(e); }
}

export async function GET() {
  try {
    await guard("dashboard:view");
    return ok(await getSarahAvatarMeta());
  } catch (e) { return handleError(e); }
}
