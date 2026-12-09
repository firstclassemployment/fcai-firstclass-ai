import { readFile, stat } from "fs/promises";
import { createReadStream } from "fs";
import { Readable } from "stream";
import path from "path";

/**
 * Serves desktop auto-update artifacts for electron-updater (generic provider):
 *   GET /api/desktop-updates/latest.yml
 *   GET /api/desktop-updates/FCAI-Setup.exe
 *   GET /api/desktop-updates/FCAI-Setup.exe.blockmap
 * Files are read from DESKTOP_UPDATE_DIR (default: <server>/desktop-updates/).
 * After each desktop build, copy release/latest.yml + FCAI-Setup.exe +
 * FCAI-Setup.exe.blockmap into that directory on the server.
 */
const ALLOWED: Record<string, string> = {
  "latest.yml": "text/plain; charset=utf-8",
  "FCAI-Setup.exe": "application/octet-stream",
  "FCAI-Setup.exe.blockmap": "application/json",
};

export async function GET(_req: Request, ctx: { params: { file: string } }) {
  const file = decodeURIComponent(ctx.params.file);
  const mime = ALLOWED[file];
  if (!mime) return Response.json({ success: false, error: "Unknown update file" }, { status: 404 });
  const dir = process.env.DESKTOP_UPDATE_DIR || path.join(process.cwd(), "desktop-updates");
  const full = path.join(dir, path.basename(file));
  try {
    const st = await stat(full);
    if (!st.isFile()) throw new Error("not a file");
    if (file === "FCAI-Setup.exe") {
      const stream = Readable.toWeb(createReadStream(full)) as ReadableStream;
      return new Response(stream, {
        headers: {
          "Content-Type": mime,
          "Content-Length": String(st.size),
          "Cache-Control": "public, max-age=300",
          "Content-Disposition": `attachment; filename="${file}"`,
        },
      });
    }
    const buf = await readFile(full);
    return new Response(new Uint8Array(buf), {
      headers: { "Content-Type": mime, "Cache-Control": "no-cache, must-revalidate" },
    });
  } catch {
    return Response.json({ success: false, error: "Update file not published on this server yet" }, { status: 404 });
  }
}
