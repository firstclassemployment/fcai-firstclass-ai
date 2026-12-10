import { prisma } from "../prisma";
import { storagePath, storageCandidates } from "../storage";
import { mkdir, writeFile, rm, readFile } from "fs/promises";
import path from "path";

/**
 * Central branding logo: uploaded once by an admin (FCAI Settings or synced
 * from the desktop customiser), stored privately on the server under
 * uploads/branding/, served read-only at GET /api/branding/logo for the
 * sidebar, login page, reports and the desktop app.
 */
const EXT_MIME: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", svg: "image/svg+xml", webp: "image/webp",
};

function brandingDir(): string {
  return storagePath("branding"); // persistent (outside the deployed app folder)
}

export async function getBrandingLogoMeta(): Promise<{ fileName: string; mime: string; updatedAt: string } | null> {
  const row = await prisma.systemSetting.findUnique({ where: { key: "brandingLogo" } });
  if (!row) return null;
  try {
    const v = JSON.parse(row.value);
    if (v && typeof v.fileName === "string" && EXT_MIME[path.extname(v.fileName).slice(1).toLowerCase()]) return v;
  } catch { /* ignore */ }
  return null;
}

export async function saveBrandingLogo(file: File): Promise<{ fileName: string; mime: string; updatedAt: string; sizeBytes: number }> {
  const ext = path.extname(file.name || "").slice(1).toLowerCase() || (file.type === "image/svg+xml" ? "svg" : "png");
  const mime = EXT_MIME[ext] || file.type || "image/png";
  if (!EXT_MIME[ext]) throw new Error("Logo must be PNG, JPG, SVG or WebP.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Logo file is larger than 5 MB.");
  const dir = brandingDir();
  await mkdir(dir, { recursive: true });
  const fileName = `logo.${ext === "jpeg" ? "jpg" : ext}`;
  // Remove any previous logo file with a different extension
  for (const e of Object.keys(EXT_MIME)) {
    const old = path.join(dir, `logo.${e}`);
    if (old !== path.join(dir, fileName)) await rm(old, { force: true }).catch(() => null);
  }
  await writeFile(path.join(dir, fileName), Buffer.from(await file.arrayBuffer()));
  const meta = { fileName, mime, updatedAt: new Date().toISOString() };
  await prisma.systemSetting.upsert({
    where: { key: "brandingLogo" },
    update: { value: JSON.stringify(meta) },
    create: { key: "brandingLogo", value: JSON.stringify(meta) },
  });
  return { ...meta, sizeBytes: file.size };
}

export async function removeBrandingLogo(): Promise<void> {
  const meta = await getBrandingLogoMeta();
  if (meta) for (const c of storageCandidates("branding", path.basename(meta.fileName))) await rm(c, { force: true }).catch(() => null);
  await prisma.systemSetting.delete({ where: { key: "brandingLogo" } }).catch(() => null);
}

export async function readBrandingLogo(): Promise<{ buffer: Buffer; mime: string } | null> {
  const meta = await getBrandingLogoMeta();
  if (!meta) return null;
  for (const fullPath of storageCandidates("branding", path.basename(meta.fileName))) {
    try {
      const buffer = await readFile(fullPath);
      return { buffer, mime: meta.mime };
    } catch { /* try next candidate */ }
  }
  console.error(`[branding] FAILED to read logo (tried ${storageCandidates("branding", path.basename(meta.fileName)).join(", ")})`);
  return null;
}
