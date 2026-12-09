import { readBrandingLogo, getBrandingLogoMeta } from "@/lib/services/branding";

/** Public read-only brand logo (used by sidebar/login/reports/desktop). 404 when none uploaded. */
export async function GET() {
  const logo = await readBrandingLogo();
  if (!logo) return Response.json({ success: false, error: "No branding logo uploaded" }, { status: 404 });
  const meta = await getBrandingLogoMeta();
  return new Response(new Uint8Array(logo.buffer), {
    headers: {
      "Content-Type": logo.mime,
      "Cache-Control": "public, max-age=3600",
      ...(meta ? { "X-Logo-Updated-At": meta.updatedAt } : {}),
    },
  });
}
