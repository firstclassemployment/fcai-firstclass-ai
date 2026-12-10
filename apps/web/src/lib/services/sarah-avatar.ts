import { prisma } from "../prisma";
import { storagePath, storageCandidates } from "../storage";
import { mkdir, writeFile, rm, readFile } from "fs/promises";
import path from "path";

/**
 * Sarah's profile image ("avatar"), uploaded once by an admin in Settings.
 * Stored on the server under uploads/branding/ and served read-only at
 * GET /api/branding/sarah-avatar. The applicant portal shows it next to
 * Sarah's name; when nothing is uploaded it falls back to the gold "S" circle.
 */
const EXT_MIME: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
};

function avatarDir(): string {
  return storagePath("branding"); // persistent (outside the deployed app folder)
}

export async function getSarahAvatarMeta(): Promise<{ fileName: string; mime: string; updatedAt: string } | null> {
  const row = await prisma.systemSetting.findUnique({ where: { key: "sarahAvatar" } });
  if (!row) return null;
  try {
    const v = JSON.parse(row.value);
    if (v && typeof v.fileName === "string" && EXT_MIME[path.extname(v.fileName).slice(1).toLowerCase()]) return v;
  } catch { /* ignore */ }
  return null;
}

export async function saveSarahAvatar(file: File): Promise<{ fileName: string; mime: string; updatedAt: string; sizeBytes: number }> {
  const ext = path.extname(file.name || "").slice(1).toLowerCase() || (file.type ? file.type.split("/")[1] || "png" : "png");
  if (!EXT_MIME[ext]) throw new Error("Sarah's image must be PNG, JPG or WebP.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Sarah's image file is larger than 5 MB.");
  const dir = avatarDir();
  await mkdir(dir, { recursive: true });
  const fileName = `sarah-avatar${ext === "jpeg" ? ".jpg" : `.${ext}`}`;
  for (const e of Object.keys(EXT_MIME)) {
    const old = path.join(dir, `sarah-avatar${e === "jpeg" ? ".jpg" : `.${e}`}`);
    if (old !== path.join(dir, fileName)) await rm(old, { force: true }).catch(() => null);
  }
  await writeFile(path.join(dir, fileName), Buffer.from(await file.arrayBuffer()));
  const meta = { fileName, mime: EXT_MIME[ext], updatedAt: new Date().toISOString() };
  await prisma.systemSetting.upsert({
    where: { key: "sarahAvatar" },
    update: { value: JSON.stringify(meta) },
    create: { key: "sarahAvatar", value: JSON.stringify(meta) },
  });
  return { ...meta, sizeBytes: file.size };
}

export async function removeSarahAvatar(): Promise<void> {
  const meta = await getSarahAvatarMeta();
  if (meta) for (const c of storageCandidates("branding", path.basename(meta.fileName))) await rm(c, { force: true }).catch(() => null);
  await prisma.systemSetting.delete({ where: { key: "sarahAvatar" } }).catch(() => null);
}

export async function readSarahAvatar(): Promise<{ buffer: Buffer; mime: string } | null> {
  const meta = await getSarahAvatarMeta();
  if (!meta) return null;
  for (const fullPath of storageCandidates("branding", path.basename(meta.fileName))) {
    try {
      const buffer = await readFile(fullPath);
      return { buffer, mime: meta.mime };
    } catch { /* try next candidate */ }
  }
  console.error(`[sarah-avatar] FAILED to read avatar (tried ${storageCandidates("branding", path.basename(meta.fileName)).join(", ")})`);
  return null;
}
