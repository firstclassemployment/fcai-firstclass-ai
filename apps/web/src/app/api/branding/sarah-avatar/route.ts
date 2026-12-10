import { readSarahAvatar, getSarahAvatarMeta } from "@/lib/services/sarah-avatar";

// Always dynamic: reads DB + file at request time (must NOT prerender at build).
export const dynamic = "force-dynamic";

/** Public read-only Sarah profile image (applicant portal). 404 when none uploaded — portal then shows the default "S" circle. */
export async function GET() {
  const avatar = await readSarahAvatar();
  if (!avatar) return Response.json({ success: false, error: "No Sarah profile image uploaded" }, { status: 404 });
  const meta = await getSarahAvatarMeta();
  return new Response(new Uint8Array(avatar.buffer), {
    headers: {
      "Content-Type": avatar.mime,
      "Cache-Control": "no-cache, must-revalidate",
      ...(meta ? { "X-Avatar-Updated-At": meta.updatedAt } : {}),
    },
  });
}
