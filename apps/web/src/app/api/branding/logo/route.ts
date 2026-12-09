import { readBrandingLogo, getBrandingLogoMeta } from "@/lib/services/branding";

// Always dynamic: reads DB + file at request time (must NOT prerender at build —
// a DB query during `next build` fails the whole build when the DB isn't reachable yet).
export const dynamic = "force-dynamic";

/** Public read-only brand logo (used by sidebar/login/reports/desktop). 404 when none uploaded. */
export async function GET() {
  const logo = await readBrandingLogo();
  if (!logo) return Response.json({ success: false, error: "No branding logo uploaded" }, { status: 404 });
  const meta = await getBrandingLogoMeta();
  return new Response(new Uint8Array(logo.buffer), {
    headers: {
      "Content-Type": logo.mime,
      // Must-revalidate: a newly uploaded logo must appear immediately everywhere (no stale FCE tile for an hour).
      "Cache-Control": "no-cache, must-revalidate",
      ...(meta ? { "X-Logo-Updated-At": meta.updatedAt } : {}),
    },
  });
}
