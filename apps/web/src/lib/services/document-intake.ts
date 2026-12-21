import { prisma } from "../prisma";
import { storagePath } from "../storage";
import { mkdir, writeFile, readFile, rm } from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import { aiChat, aiProviderName } from "../ai/provider";

/**
 * Document-first applicant intake.
 *
 * Staff upload a passport, CV and contract BEFORE creating the applicant.
 * Files are staged under storagePath("intake", draftId, ...) — never linked
 * to an applicant until creation succeeds, at which point they are moved
 * into the applicant's private document folder and registered as
 * ApplicantDocument rows. Extraction runs server-side at upload time:
 *  1. Text layer (PDF text via pdfjs with geometry-aware column rebuild,
 *     plain text, DOCX XML) — deterministic.
 *  2. Scanned/image PDFs and photos: rendered server-side (pdfjs + canvas)
 *     and OCR-read with tesseract.js (bundled eng model in ./tessdata);
 *     passports get an extra thresholded MRZ-band pass. If OCR yields
 *     nothing the result reports `needsReview` for manual entry.
 *  3. Patterns + MRZ (passport machine-readable zone) parsing for passports.
 *  4. The configured AI provider (aiChat) enriches structured fields from the
 *     extracted text when available; deterministic parsing always runs first
 *     and AI values only fill gaps / are reported with source attribution.
 *
 * Nothing is auto-saved into an applicant record here — callers review the
 * extracted values in the form and submit them explicitly.
 */

export const INTAKE_TYPES = ["PASSPORT_BIO", "CV", "CONTRACT"] as const;
export type IntakeType = (typeof INTAKE_TYPES)[number];

export interface ExtractedFields {
  fullName?: string;
  dateOfBirth?: string;
  gender?: string;
  nationality?: string;
  passportNumber?: string;
  passportIssueDate?: string;
  passportExpiryDate?: string;
  passportCountry?: string;
  telephone?: string;
  email?: string;
  address?: string;
  workExperience?: string;
  previousEmployment?: string;
  currentEmployment?: string;
  skills?: string;
  qualifications?: string;
  applyingPosition?: string;
  employerName?: string;
  countryName?: string;
  jobTitle?: string;
  salary?: string;
  contractDuration?: string;
}

export interface IntakeExtractResult {
  documentType: IntakeType;
  fileName: string;
  fields: ExtractedFields;
  /** Per-field origin: passport | cv | contract | ai | document */
  sources: Record<string, string>;
  engine: string;
  needsReview: boolean;
  notes: string[];
  textLength: number;
  /** Stage diagnostics (runtime/library failures) for support debugging. */
  debug?: string[];
}

// Temporary stage diagnostics surfaced in the intake API response so runtime
// library failures (pdfjs/canvas/tesseract on the host) are visible without
// server log access. Reset at the start of every extraction.
let intakeDebug: string[] = [];
function dbg(msg: string) { if (intakeDebug.length < 14) intakeDebug.push(msg); }

const intakeDir = (draftId: string) => storagePath("intake", draftId);
export const intakeFilePath = (draftId: string, fileName: string) => path.join(intakeDir(draftId), fileName);

export async function saveIntakeFile(draftId: string, type: IntakeType, file: File): Promise<{ fileName: string; storedName: string; sizeBytes: number; mimeType: string }> {
  const dir = intakeDir(draftId);
  await mkdir(dir, { recursive: true });
  const safeBase = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "document";
  const storedName = `${type.toLowerCase()}-${Date.now()}-${safeBase}`;
  await writeFile(path.join(dir, storedName), Buffer.from(await file.arrayBuffer()));
  return { fileName: file.name, storedName, sizeBytes: file.size, mimeType: file.type || "" };
}

export async function readIntakeFile(draftId: string, storedName: string): Promise<Buffer> {
  const safe = path.basename(storedName);
  return readFile(path.join(intakeDir(draftId), safe));
}

/** Move staged files into the applicant's private folder + register rows. */
export async function promoteIntakeDocuments(applicantId: string, draftId: string, docs: { type: IntakeType; storedName: string; fileName: string; mimeType: string; sizeBytes: number }[]): Promise<void> {
  const destDir = storagePath("applicants", applicantId);
  await mkdir(destDir, { recursive: true });
  for (const d of docs) {
    const src = intakeFilePath(draftId, path.basename(d.storedName));
    let bytes: Buffer;
    try { bytes = await readFile(src); } catch { continue; }
    const safe = `${Date.now()}-${path.basename(d.storedName)}`;
    await writeFile(path.join(destDir, safe), bytes);
    await prisma.applicantDocument.create({
      data: { applicantId, type: d.type, fileName: d.fileName, filePath: `applicants/${applicantId}/${safe}`, mimeType: d.mimeType, sizeBytes: d.sizeBytes },
    }).catch(() => null);
    await rm(src, { force: true }).catch(() => null);
  }
}

export async function discardIntake(draftId: string): Promise<void> {
  await rm(intakeDir(draftId), { recursive: true, force: true }).catch(() => null);
}

/* ---------------- text extraction ---------------- */

async function loadPdfJs(): Promise<any> {
  // pdfjs-dist legacy build works in Node without a DOM.
  return import("pdfjs-dist/legacy/build/pdf.mjs").catch(() => import("pdfjs-dist"));
}

interface PdfFrag { str: string; x: number; y: number; w: number; h: number }
interface PdfSegment { text: string; x0: number; x1: number; y: number; h: number }

const collapseWs = (s: string) => s.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

/**
 * Geometry-aware PDF text extraction. Naive content-stream order scrambles
 * two-column CVs (all sidebar headings first, labels separated from values),
 * so we also rebuild the page from fragment positions: visual lines sorted
 * top-to-bottom/left-to-right, plus a column-major variant (full-width lines,
 * then left column, then right column) when a clear gutter is detected.
 * The largest-font line on page 1 is returned as a name hint (CV headers).
 */
async function extractPdfVariants(buf: Buffer): Promise<{ text: string; headerName?: string }> {
  try {
    const pdfjs: any = await loadPdfJs();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), disableFontFace: true, verbosity: 0 }).promise;
    const columnPages: string[] = [];
    const visualPages: string[] = [];
    const streamPages: string[] = [];
    let headerName: string | undefined;
    const maxPages = Math.min(doc.numPages || 0, 12);
    for (let p = 1; p <= maxPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const items: any[] = tc.items || [];
      const vp1 = page.getViewport({ scale: 1 });
      const pageW: number = vp1.width || 595;

      // --- stream-order text (original behaviour, kept as a fallback variant) ---
      {
        let lastY: number | null = null;
        let line = "";
        const lines: string[] = [];
        for (const item of items) {
          const y = Array.isArray(item.transform) ? item.transform[5] : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) { lines.push(line); line = ""; }
          line += (item.str || "") + (item.hasEOL ? "\n" : " ");
          if (y !== null) lastY = y;
          if (item.hasEOL) { lines.push(line); line = ""; }
        }
        if (line.trim()) lines.push(line);
        streamPages.push(lines.join("\n"));
      }

      // --- geometry fragments ---
      const frags: PdfFrag[] = [];
      for (const item of items) {
        const str = String(item.str || "");
        if (!str.trim() || !Array.isArray(item.transform)) continue;
        const h = Number(item.height) || Math.abs(Number(item.transform[3])) || 10;
        let w = Number(item.width) || 0;
        if (!w) w = str.length * h * 0.55;
        frags.push({ str, x: Number(item.transform[4]) || 0, y: Number(item.transform[5]) || 0, w, h });
      }
      if (!frags.length) { columnPages.push(""); visualPages.push(""); continue; }

      // visual lines: cluster by y (pdf origin is bottom-left, so larger y = higher)
      const sorted = [...frags].sort((a, b) => (b.y - a.y) || (a.x - b.x));
      const rawLines: PdfFrag[][] = [];
      for (const f of sorted) {
        const cur = rawLines[rawLines.length - 1];
        const tol = Math.max(2, f.h * 0.45);
        if (cur && Math.abs(f.y - cur[0].y) <= tol) cur.push(f);
        else rawLines.push([f]);
      }
      interface VLine { y: number; h: number; segments: PdfSegment[]; text: string }
      const vlines: VLine[] = rawLines.map((fr) => {
        fr.sort((a, b) => a.x - b.x);
        const segments: PdfSegment[] = [];
        let seg: PdfFrag[] = [];
        let prev: PdfFrag | null = null;
        const flush = () => {
          if (!seg.length) return;
          let text = "";
          let p0: PdfFrag | null = null;
          for (const f of seg) {
            if (p0 && text && !text.endsWith(" ") && !f.str.startsWith(" ") && f.x - (p0.x + p0.w) > 1) text += " ";
            text += f.str;
            p0 = f;
          }
          const x0 = seg[0].x;
          const x1 = Math.max(...seg.map((f) => f.x + f.w));
          segments.push({ text: text.trim(), x0, x1, y: fr[0].y, h: Math.max(...seg.map((f) => f.h)) });
          seg = [];
        };
        for (const f of fr) {
          if (prev && f.x - (prev.x + prev.w) > 26) flush();
          seg.push(f);
          prev = f;
        }
        flush();
        return { y: fr[0].y, h: Math.max(...fr.map((f) => f.h)), segments, text: segments.map((s) => s.text).filter(Boolean).join("  ") };
      }).filter((l) => l.text);

      visualPages.push(vlines.map((l) => l.text).join("\n"));

      // header name hint: largest-font line on page 1
      if (p === 1 && vlines.length) {
        const heights = vlines.map((l) => l.h).sort((a, b) => a - b);
        const median = heights[Math.floor(heights.length / 2)] || 0;
        const biggest = [...vlines].sort((a, b) => b.h - a.h)[0];
        if (biggest && median > 0 && biggest.h >= median * 1.4) {
          const cand = biggest.text.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ\s.'-]/g, " ").replace(/\s+/g, " ").trim();
          const words = cand.split(" ").filter(Boolean);
          if (words.length >= 2 && words.length <= 5 && cand.length >= 5) headerName = cand;
        }
      }

      // --- gutter / column detection ---
      const allSegs = vlines.flatMap((l) => l.segments);
      let gutter: number | null = null;
      if (allSegs.length >= 8) {
        const starts = Array.from(new Set(allSegs.map((s) => Math.round(s.x0)))).sort((a, b) => a - b);
        let bestGap = 50;
        for (let i = 0; i < starts.length - 1; i++) {
          const lo = starts[i];
          const hi = starts[i + 1];
          const gap = hi - lo;
          if (gap <= bestGap || lo < pageW * 0.1 || lo > pageW * 0.55) continue;
          const leftCount = allSegs.filter((s) => Math.round(s.x0) <= lo + 2).length;
          const rightCount = allSegs.length - leftCount;
          if (leftCount < allSegs.length * 0.18 || rightCount < allSegs.length * 0.18) continue;
          bestGap = gap;
          gutter = (lo + hi) / 2;
        }
      }
      if (gutter === null) {
        columnPages.push(vlines.map((l) => l.text).join("\n"));
      } else {
        const g = gutter;
        const fullLines: string[] = [];
        const leftLines: string[] = [];
        const rightLines: string[] = [];
        for (const l of vlines) {
          const leftSegs = l.segments.filter((s) => s.x0 < g && s.x1 - s.x0 <= pageW * 0.62);
          const rightSegs = l.segments.filter((s) => s.x0 >= g);
          const fullSegs = l.segments.filter((s) => s.x0 < g && s.x1 - s.x0 > pageW * 0.62);
          for (const s of fullSegs) fullLines.push(s.text);
          const lt = leftSegs.map((s) => s.text).filter(Boolean).join("  ");
          if (lt) leftLines.push(lt);
          const rt = rightSegs.map((s) => s.text).filter(Boolean).join("  ");
          if (rt) rightLines.push(rt);
        }
        columnPages.push([...fullLines, ...leftLines, ...rightLines].join("\n"));
      }
    }
    const columnText = collapseWs(columnPages.join("\n\n"));
    const visualText = collapseWs(visualPages.join("\n\n"));
    const streamText = collapseWs(streamPages.join("\n\n"));
    const parts = [columnText];
    if (visualText && visualText !== columnText) parts.push(visualText);
    if (streamText && streamText !== columnText && streamText !== visualText) parts.push(streamText);
    return { text: parts.join("\n\n"), headerName };
  } catch (e: any) {
    dbg(`pdfText: ${(e as Error)?.message || String(e)}`.slice(0, 220));
    return { text: "" };
  }
}

/* ---------------- OCR for scanned files (no text layer) ---------------- */

function findTessdataDir(): string | undefined {
  const candidates = [
    process.env.FCAI_TESSDATA_PATH,
    path.join(process.cwd(), "tessdata"),
    path.join(process.cwd(), "apps", "web", "tessdata"),
    path.join(__dirname, "tessdata"),
    path.join(__dirname, "..", "tessdata"),
    path.join(__dirname, "..", "..", "..", "tessdata"),
  ].filter(Boolean) as string[];
  for (const c of candidates) {
    try { if (existsSync(path.join(c, "eng.traineddata.gz"))) return c; } catch { /* keep looking */ }
  }
  return undefined;
}

// OCR jobs run strictly one at a time: each tesseract worker is heavy and
// uploads are rare, so serialising avoids exhausting shared-host memory.
// The worker (with language data loaded) is cached and reused across
// requests — recreating it per upload cost several seconds on shared hosting.
let ocrChain: Promise<any> = Promise.resolve();
let cachedOcrWorker: any = null;
async function getOcrWorker(): Promise<any> {
  if (cachedOcrWorker) return cachedOcrWorker;
  const T: any = await import("tesseract.js").catch((e: any) => { dbg(`tesseractImport: ${(e as Error)?.message || String(e)}`.slice(0, 220)); return null; });
  if (!T?.createWorker) throw new Error("tesseract createWorker unavailable");
  const dir = findTessdataDir();
  dbg(`tessdata=${dir || "none(cdn)"}`);
  const t0 = Date.now();
  const wp = T.createWorker("eng", 1, dir ? { langPath: dir, cacheMethod: "readOnly" } : {});
  // Keep the worker if it finishes after we stop waiting (slow/shared hosts),
  // but never block the OCR queue forever on a stuck creation.
  wp.then((w: any) => { if (!cachedOcrWorker) cachedOcrWorker = w; }).catch(() => null);
  cachedOcrWorker = await Promise.race([
    wp,
    new Promise((_, reject) => setTimeout(() => reject(new Error("tesseract worker creation timeout 25s")), 25000)),
  ]);
  dbg(`workerInit ms=${Date.now() - t0}`);
  return cachedOcrWorker;
}

async function ocrBatch(jobs: { buf: Buffer; psm?: string }[], deadlineMs = 42000): Promise<string[]> {
  const run = async (): Promise<string[]> => {
    const started = Date.now();
    let worker: any;
    try {
      worker = await getOcrWorker();
    } catch (e: any) {
      dbg(`tesseractWorker: ${(e as Error)?.message || String(e)}`.slice(0, 220));
      cachedOcrWorker = null;
      return jobs.map(() => "");
    }
    const out: string[] = [];
    for (let ji = 0; ji < jobs.length; ji++) {
      const elapsed = Date.now() - started;
      if (elapsed > deadlineMs) {
        dbg(`ocrDeadline: stopped before job${ji} after ${elapsed}ms`);
        for (let k = ji; k < jobs.length; k++) out.push("");
        break;
      }
      const j = jobs[ji];
      const jobStart = Date.now();
      try {
        // Race the job against the remaining budget: on slow shared hosting a
        // single recognize() can run past the gateway timeout. Terminating
        // the worker on expiry also kills the zombie job hogging the CPU.
        const remaining = Math.max(1000, deadlineMs - elapsed);
        const r: any = await Promise.race([
          worker.recognize(j.buf, j.psm ? { psm: j.psm } : undefined),
          new Promise((_, reject) => setTimeout(() => reject(new Error(`ocr job timeout ${remaining}ms`)), remaining)),
        ]);
        const txt = r?.data?.text || "";
        dbg(`job${ji} psm=${j.psm || "auto"} len=${txt.length} ms=${Date.now() - jobStart}`);
        out.push(txt);
      } catch (e: any) {
        dbg(`ocrJob${ji} ms=${Date.now() - jobStart}: ${(e as Error)?.message || String(e)}`.slice(0, 220));
        out.push("");
        try { await worker?.terminate(); } catch { /* gone */ }
        cachedOcrWorker = null;
        break;
      }
    }
    while (out.length < jobs.length) out.push("");
    return out;
  };
  const result = ocrChain.then(run, run);
  ocrChain = result.then(() => null, () => null);
  return result;
}

async function renderPdfPagesToPng(buf: Buffer, maxPages = 3): Promise<Buffer[]> {
  try {
    const pdfjs: any = await loadPdfJs().catch((e: any) => { dbg(`pdfRenderLoad: ${(e as Error)?.message || String(e)}`.slice(0, 220)); return null; });
    if (!pdfjs) return [];
    const napi: any = await import("@napi-rs/canvas").catch((e: any) => { dbg(`canvasImport: ${(e as Error)?.message || String(e)}`.slice(0, 220)); return null; });
    if (!napi?.createCanvas) { dbg("canvas: createCanvas unavailable"); return []; }
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), disableFontFace: true, verbosity: 0 }).promise;
    const out: Buffer[] = [];
    const n = Math.min(doc.numPages || 0, maxPages);
    for (let p = 1; p <= n; p++) {
      const page = await doc.getPage(p);
      const vp1 = page.getViewport({ scale: 1 });
      const scale = Math.min(3, Math.max(1.3, 1800 / Math.max(1, vp1.width || 595)));
      const vp = page.getViewport({ scale });
      const canvas = napi.createCanvas(Math.floor(vp.width), Math.floor(vp.height));
      const ctx = canvas.getContext("2d");
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      out.push(canvas.toBuffer("image/png"));
    }
    return out;
  } catch (e: any) {
    dbg(`pdfRender: ${(e as Error)?.message || String(e)}`.slice(0, 220));
    return [];
  }
}

async function imageBufferToPng(buf: Buffer, maxW = 2000): Promise<Buffer | null> {
  try {
    const napi: any = await import("@napi-rs/canvas").catch(() => null);
    if (!napi?.createCanvas || !napi?.loadImage) return null;
    const img = await napi.loadImage(buf);
    const scale = img.width > maxW ? maxW / img.width : 1;
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = napi.createCanvas(w, h);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toBuffer("image/png");
  } catch {
    return null;
  }
}

/** Crop a horizontal band (fractions of height) and binarise it — this drops the
 *  pale ghost portrait/watermark that otherwise garbles passport MRZ OCR. */
async function thresholdCropPng(pngBuf: Buffer, y0Frac: number, y1Frac: number, threshold = 170): Promise<Buffer | null> {
  try {
    const napi: any = await import("@napi-rs/canvas").catch(() => null);
    if (!napi?.createCanvas || !napi?.loadImage) return null;
    const img = await napi.loadImage(pngBuf);
    const sy = Math.round(img.height * y0Frac);
    const sh = Math.max(1, Math.round(img.height * (y1Frac - y0Frac)));
    const canvas = napi.createCanvas(img.width, sh);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, sy, img.width, sh, 0, 0, img.width, sh);
    const id = ctx.getImageData(0, 0, img.width, sh);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = lum < threshold ? 0 : 255;
      d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
    return canvas.toBuffer("image/png");
  } catch {
    return null;
  }
}

/**
 * Extract embedded JPEG images (DCTDecode streams) straight from PDF bytes.
 * Scanner-produced PDFs embed one JPEG per page; pulling them out needs no
 * PDF renderer at all, which keeps OCR working on hosts where pdfjs/canvas
 * rendering is unavailable.
 */
function extractEmbeddedJpegImages(buf: Buffer, maxImages = 3): Buffer[] {
  const out: Buffer[] = [];
  let idx = 0;
  while (out.length < maxImages) {
    const sIdx = buf.indexOf("stream", idx);
    if (sIdx < 0) break;
    idx = sIdx + 6;
    const dict = buf.toString("latin1", Math.max(0, sIdx - 4096), sIdx);
    if (!/\/DCTDecode/.test(dict)) continue;
    let dataStart = sIdx + 6;
    if (buf[dataStart] === 13) dataStart++;
    if (buf[dataStart] === 10) dataStart++;
    const eIdx = buf.indexOf("endstream", dataStart);
    if (eIdx < 0) break;
    idx = eIdx + 9;
    let dataEnd = eIdx;
    while (dataEnd > dataStart && (buf[dataEnd - 1] === 10 || buf[dataEnd - 1] === 13)) dataEnd--;
    // Require a plausible scan size — this skips EXIF thumbnails/previews that
    // also start with the JPEG SOI marker inside the main image stream.
    if (dataEnd - dataStart > 30000 && buf[dataStart] === 0xff && buf[dataStart + 1] === 0xd8) {
      out.push(Buffer.from(buf.subarray(dataStart, dataEnd)));
    }
  }
  return out;
}

/** Crop a horizontal band (optionally upscaled to targetW; 0 = native size.
 *  Native crops OCR the small printed passport dates most reliably — canvas
 *  upscaling only blurs them). */
async function cropUpscalePng(pngBuf: Buffer, y0Frac: number, y1Frac: number, targetW = 0): Promise<Buffer | null> {
  try {
    const napi: any = await import("@napi-rs/canvas").catch(() => null);
    if (!napi?.createCanvas || !napi?.loadImage) return null;
    const img = await napi.loadImage(pngBuf);
    const sy = Math.round(img.height * y0Frac);
    const sh = Math.max(1, Math.round(img.height * (y1Frac - y0Frac)));
    const scale = targetW > 0 ? Math.min(2.5, Math.max(0.4, targetW / Math.max(1, img.width))) : 1;
    const canvas = napi.createCanvas(Math.round(img.width * scale), Math.round(sh * scale));
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, sy, img.width, sh, 0, 0, canvas.width, canvas.height);
    return canvas.toBuffer("image/png");
  } catch {
    return null;
  }
}

/** Per-page display rotation (0/90/180/270 CW) from pdfjs metadata, if loadable. */
async function pdfPageRotations(buf: Buffer, maxPages = 3): Promise<number[]> {
  try {
    const pdfjs: any = await loadPdfJs();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), disableFontFace: true, verbosity: 0 }).promise;
    const out: number[] = [];
    const n = Math.min(doc.numPages || 0, maxPages);
    for (let p = 1; p <= n; p++) {
      const page = await doc.getPage(p);
      out.push(((Number(page.rotate) || 0) % 360 + 360) % 360);
    }
    return out;
  } catch {
    return [];
  }
}

/** Rotate a PNG buffer clockwise by 90/180/270 degrees. */
async function rotatePng(pngBuf: Buffer, degCw: number): Promise<Buffer | null> {
  try {
    const deg = ((degCw % 360) + 360) % 360;
    if (!deg) return pngBuf;
    const napi: any = await import("@napi-rs/canvas").catch(() => null);
    if (!napi?.createCanvas || !napi?.loadImage) return null;
    const img = await napi.loadImage(pngBuf);
    const swap = deg === 90 || deg === 270;
    const canvas = napi.createCanvas(swap ? img.height : img.width, swap ? img.width : img.height);
    const ctx = canvas.getContext("2d");
    if (deg === 90) { ctx.translate(img.height, 0); ctx.rotate(Math.PI / 2); }
    else if (deg === 180) { ctx.translate(img.width, img.height); ctx.rotate(Math.PI); }
    else { ctx.translate(0, img.width); ctx.rotate(-Math.PI / 2); }
    ctx.drawImage(img, 0, 0);
    return canvas.toBuffer("image/png");
  } catch {
    return null;
  }
}

/** OCR a scanned PDF/image. For passports an extra thresholded bottom-band pass
 *  (the MRZ zone) is appended — it reads the machine-readable lines far more
 *  reliably than whole-page OCR alone. */
async function ocrScannedDocument(fileName: string, buf: Buffer, mimeType: string, passport: boolean): Promise<string> {
  try {
    const name = fileName.toLowerCase();
    const isPdf = name.endsWith(".pdf") || mimeType.includes("pdf");
    let firstPng: Buffer | null = null;
    let pagePngs: Buffer[] = [];
    if (isPdf) {
      // Prefer embedded JPEG scans (no renderer needed); fall back to rendering.
      // Embedded scans are often stored sideways — the PDF page /Rotate value
      // says how far clockwise to turn them upright.
      const embedded = extractEmbeddedJpegImages(buf, 3);
      if (embedded.length) {
        const rotations = await pdfPageRotations(buf, embedded.length).catch(() => [] as number[]);
        dbg(`embeddedJpegs=${embedded.length} rotations=${rotations.join(",") || "none"}`);
        for (let i = 0; i < embedded.length; i++) {
          let png = await imageBufferToPng(embedded[i]).catch(() => null);
          const rot = rotations[i] || 0;
          if (png && rot && rot % 90 === 0) {
            const rotated = await rotatePng(png, rot).catch(() => null);
            if (rotated) png = rotated;
          }
          pagePngs.push(png || embedded[i]);
        }
      } else {
        pagePngs = await renderPdfPagesToPng(buf, 3);
      }
      if (!pagePngs.length) return "";
      firstPng = pagePngs[0];
    } else {
      const png = await imageBufferToPng(buf);
      if (!png) return "";
      firstPng = png;
      pagePngs = [png];
    }
    const texts: string[] = [];
    if (passport && firstPng) {
      // Fast path first (hosting gateways time out around a minute): the
      // thresholded MRZ band + the printed bio zone carry every passport
      // field. Whole-page OCR only runs if the MRZ separator never appears.
      const jobs: { buf: Buffer; psm?: string }[] = [];
      const crop = await thresholdCropPng(firstPng, isPdf ? 0.78 : 0.74, 0.995);
      if (crop) jobs.push({ buf: crop, psm: "6" });
      const bio = await cropUpscalePng(firstPng, isPdf ? 0.46 : 0.42, isPdf ? 0.84 : 0.82);
      if (bio) jobs.push({ buf: bio });
      texts.push(...await ocrBatch(jobs));
      if (!texts.join("\n").includes("<<")) {
        const [whole] = await ocrBatch([{ buf: firstPng }]);
        texts.push(whole || "");
      }
    } else {
      texts.push(...await ocrBatch(pagePngs.map((pg) => ({ buf: pg }))));
    }
    // Passport MRZ not found (probably rotated scans/photos): try the other
    // orientations until the "<<" name separator shows up.
    if (passport && firstPng && !texts.join("\n").includes("<<")) {
      for (const deg of [90, 180, 270]) {
        const rp = await rotatePng(firstPng, deg).catch(() => null);
        if (!rp) break;
        const [t] = await ocrBatch([{ buf: rp }]);
        texts.push(t || "");
        dbg(`passportRotate${deg}: mrz=${(t || "").includes("<<")}`);
        if ((t || "").includes("<<")) {
          const crop = await thresholdCropPng(rp, 0.74, 0.995);
          if (crop) {
            const [ct] = await ocrBatch([{ buf: crop, psm: "6" }]);
            texts.push(ct || "");
          }
          const bio = await cropUpscalePng(rp, 0.42, 0.82);
          if (bio) {
            const [bt] = await ocrBatch([{ buf: bio }]);
            texts.push(bt || "");
          }
          break;
        }
      }
    }
    return texts.join("\n").trim();
  } catch (e: any) {
    dbg(`ocrScanned: ${(e as Error)?.message || String(e)}`.slice(0, 220));
    return "";
  }
}

async function extractDocxText(buf: Buffer): Promise<string> {
  try {
    // Minimal DOCX reader: unzip via dynamic import of the bundled zip support is not
    // available; use a tiny stored-zip reader fallback through JSZip if present,
    // otherwise fall back to raw XML text stripping (works for most simple docs).
    const text = buf.toString("utf8");
    const paras = text.split(/<w:p[\s>]/).map((chunk) => {
      const ts = Array.from(chunk.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)).map((m) => m[1]).join("");
      return ts ? ts.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'") : "";
    }).filter(Boolean);
    return paras.join("\n").trim();
  } catch {
    return "";
  }
}

interface DetailedText { text: string; headerName?: string; viaOcr: boolean }

/** OCR with a hard wall-clock cap so slow shared hosting returns a stored
 *  (needsReview) result instead of a gateway timeout. */
async function ocrWithDeadline(fileName: string, buf: Buffer, mimeType: string, passport: boolean): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      ocrScannedDocument(fileName, buf, mimeType, passport),
      new Promise<string>((resolve) => { timer = setTimeout(() => { dbg("ocrOverallDeadline 48s"); resolve(""); }, 48000); }),
    ]);
  } catch {
    return "";
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function extractTextDetailed(fileName: string, buf: Buffer, mimeType = "", passport = false): Promise<DetailedText> {
  const name = fileName.toLowerCase();
  if (name.endsWith(".pdf") || mimeType.includes("pdf")) {
    const det = await extractPdfVariants(buf);
    if (det.text.trim().length >= 40) return { text: det.text, headerName: det.headerName, viaOcr: false };
    const ocr = await ocrWithDeadline(fileName, buf, mimeType, passport);
    return { text: ocr, viaOcr: !!ocr.trim() };
  }
  if (name.endsWith(".docx")) return { text: await extractDocxText(buf), viaOcr: false };
  if (name.endsWith(".txt") || mimeType.startsWith("text/")) return { text: buf.toString("utf8").trim(), viaOcr: false };
  if (/\.(png|jpe?g|webp|gif|bmp|tiff?)$/.test(name) || mimeType.startsWith("image/")) {
    const ocr = await ocrWithDeadline(fileName, buf, mimeType, passport);
    return { text: ocr, viaOcr: !!ocr.trim() };
  }
  return { text: "", viaOcr: false };
}

export async function extractDocumentText(fileName: string, buf: Buffer, mimeType = "", opts?: { passport?: boolean }): Promise<string> {
  return (await extractTextDetailed(fileName, buf, mimeType, !!opts?.passport)).text;
}

/* ---------------- deterministic parsing ---------------- */

function normalizeDate(raw: string): string | undefined {
  const s = raw.trim();
  // ISO yyyy-mm-dd
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  // dd/mm/yyyy or dd-mm-yyyy or dd.mm.yyyy
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
  if (m) {
    let y = parseInt(m[3], 10);
    if (y < 100) y += y > 35 ? 1900 : 2000;
    return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  // 10 Jan 1990 / Jan 10, 1990
  const months: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\s+(\d{4})/) || s.match(/^([A-Za-z]{3})[A-Za-z]*\s+(\d{1,2}),?\s+(\d{4})/);
  if (m) {
    const g = m[2] && months[m[2].toLowerCase().slice(0, 3)] ? m : null;
    if (g) return `${g[3]}-${months[g[2].toLowerCase().slice(0, 3)]}-${g[1].padStart(2, "0")}`;
    const mon = months[m[1].toLowerCase().slice(0, 3)];
    if (mon) return `${m[3]}-${mon}-${m[2].padStart(2, "0")}`;
  }
  // Passport MRZ YYMMDD
  m = s.match(/^(\d{2})(\d{2})(\d{2})$/);
  if (m) {
    const yy = parseInt(m[1], 10);
    // MRZ years: 00-69 -> 2000s for expiry-like fields is ambiguous; caller decides century.
    return `${yy >= 0 ? 2000 + yy : yy}-${m[2]}-${m[3]}`;
  }
  return undefined;
}

/**
 * TD3 MRZ parsing, anchored on line 2 (the structured line). OCR of scanned
 * passports often drops the leading "P" of line 1 or inserts spaces, so
 * instead of assuming fixed offsets from the line start we locate the
 * country code inside line 2 via its digit pattern, then use that same code
 * to find where the surname starts in line 1. Spaces are stripped first.
 */
function parseMrz(text: string): { fields: Partial<ExtractedFields>; truncated: boolean } {
  const out: Partial<ExtractedFields> = {};
  const lines = text.split(/\r?\n/)
    .map((l) => l.toUpperCase().replace(/«/g, "<").replace(/[\s|]/g, ""))
    .filter((l) => l.length >= 20);

  // --- line 2: <docNo up to 9><check><COUNTRY><YYMMDD><check><M/F><YYMMDD>... ---
  let l2Idx = -1;
  let country = "";
  let docNoRaw = "";
  let dobRaw = "";
  let expRaw = "";
  let sexRaw = "";
  const l2Re = /([A-Z0-9<]{7,10})([A-Z]{3})([0-9OQILSZGTBA]{6})[0-9<]([MF<])([0-9OQILSZGTBA]{6})/;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(l2Re);
    if (!m) continue;
    const dobD = digitFix(m[3]);
    const expD = digitFix(m[5]);
    const mm = parseInt(dobD.slice(2, 4), 10);
    const dd = parseInt(dobD.slice(4, 6), 10);
    const emm = parseInt(expD.slice(2, 4), 10);
    if (!(mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31 && emm >= 1 && emm <= 12)) continue;
    // The token before the country must look like a document number + check digit.
    if (!/[0-9]/.test(m[1])) continue;
    l2Idx = i;
    docNoRaw = m[1].replace(/</g, "");
    country = m[2];
    dobRaw = dobD;
    expRaw = expD;
    sexRaw = m[4];
    break;
  }
  if (l2Idx < 0) return { fields: out, truncated: false };

  if (country) out.passportCountry = country;
  // docNoRaw is 9 chars + check digit (10) in clean MRZ; tolerate a dropped char.
  const docNo = docNoRaw.length >= 10 ? docNoRaw.slice(0, 9) : docNoRaw.slice(0, Math.max(0, docNoRaw.length - 1));
  if (/^[A-Z0-9]{6,12}$/.test(docNo)) out.passportNumber = docNo;
  const dobIso = normalizeDate(dobRaw);
  if (dobIso) {
    const yy = parseInt(dobRaw.slice(0, 2), 10);
    out.dateOfBirth = yy > 35 ? `19${dobRaw.slice(0, 2)}-${dobIso.slice(5)}` : dobIso;
  }
  const expIso = normalizeDate(expRaw);
  if (expIso) out.passportExpiryDate = expIso;
  if (sexRaw === "M") out.gender = "Male";
  else if (sexRaw === "F") out.gender = "Female";

  // --- line 1: P<type><COUNTRY><surname words with < separators><<given names> ---
  // OCR text may contain the MRZ twice (whole-page pass + thresholded MRZ-band
  // pass); score every candidate and keep the cleanest line.
  let l1 = "";
  let bestScore = -1;
  for (let i = 0; i < lines.length; i++) {
    const cand = lines[i];
    if (!cand.includes("<<") || cand.length < 30) continue;
    let score = 0;
    if (/^P[A-Z<]/.test(cand)) score += 40;
    const prefix = cand.split("<")[0];
    const at = country ? prefix.indexOf(country) : -1;
    if (at === 2) score += 25;
    else if (at === 1) score += 10;
    else if (at === 3) score += 5;
    if (cand.length >= 42) score += 10;
    if (/^[A-Z0-9<]+$/.test(cand)) score += 10;
    score -= Math.abs(i - (l2Idx - 1));
    if (score > bestScore) { bestScore = score; l1 = cand; }
  }
  let truncated = false;
  if (l1) {
    const [surnameSeg, givenSeg = ""] = l1.split("<<");
    // The P/type/country prefix is glued to the first surname token(s) —
    // strip everything up to and including the country code (known from
    // line 2), wherever it sits in the segment.
    let surnameWords = surnameSeg.split("<").filter(Boolean);
    const cIdx = country ? surnameSeg.indexOf(country) : -1;
    if (cIdx >= 0) {
      surnameWords = surnameSeg.slice(cIdx + 3).split("<").filter(Boolean);
    } else if (surnameWords.length) {
      let first = surnameWords[0];
      if (first.startsWith("P") && first.length > 5) first = first.slice(5);
      else if (first.length > 4) first = first.slice(4);
      surnameWords[0] = first;
    }
    const givenWords = givenSeg.split("<").filter(Boolean);
    // A 44-char line whose last given-name token is a single letter was cut
    // off mid-word by the MRZ length limit — drop that stray initial.
    truncated = l1.length >= 42;
    if (truncated && givenWords.length && givenWords[givenWords.length - 1].length === 1) givenWords.pop();
    const surname = surnameWords.filter(Boolean).join(" ");
    const given = givenWords.join(" ");
    const fullName = cleanName([surname, given].filter(Boolean).join(" "));
    if (fullName) out.fullName = fullName;
  }
  return { fields: out, truncated };
}

function labelled(text: string, labels: string[], opts?: { fuzzy?: boolean }): string | undefined {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const label of labels) {
      const re = new RegExp(`^\\s*${label}\\s*[:\\-]?\\s*(.+)$`, "i");
      const m = line.match(re);
      if (m && m[1].trim()) return m[1].trim();
      // "Label\nValue" on next line
      if (new RegExp(`^\\s*${label}\\s*:?\\s*$`, "i").test(line)) {
        const next = (lines[i + 1] || "").trim();
        if (next) return next;
      }
    }
  }
  if (opts?.fuzzy === false) return undefined;
  // Fallback: label appears mid-line (OCR lines often carry leading script
  // glyphs / the previous field before the label, and two-column rows put
  // label+value on one visual line). Take what follows the label.
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const label of labels) {
      const re = new RegExp(`${label}\\s*[:\\-]?\\s+(\\S.{0,90})$`, "i");
      const m = line.match(re);
      if (m && m[1].trim() && !/^(date|sex|gender)\s*[-:]/i.test(m[1].trim())) return m[1].trim();
    }
  }
  return undefined;
}

/** Map common OCR digit confusions back to digits (for MRZ numeric zones). */
function digitFix(s: string): string {
  const map: Record<string, string> = { O: "0", Q: "0", I: "1", L: "1", "|": "1", Z: "2", S: "5", G: "6", B: "8", T: "7", A: "4" };
  return s.toUpperCase().split("").map((c) => (/[0-9]/.test(c) ? c : map[c] ?? c)).join("");
}

function findEmail(text: string): string | undefined {
  const m = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return m?.[0];
}

function findPhone(text: string): string | undefined {
  // Sri Lankan mobile: optional +94/0 trunk, then 9 subscriber digits starting 7.
  const m = text.match(/(?:\+?94[^0-9A-Za-z]{0,3}|0)?7([\s\-]?\d){8}/);
  if (!m) return undefined;
  const digits = m[0].replace(/[^\d]/g, "");
  const nine = normalizeLocalMobile(digits);
  return nine ? `0${nine}` : m[0].trim();
}

function normalizeLocalMobile(digits: string): string | null {
  let d = digits;
  if (d.startsWith("94") && d.length === 11) d = d.slice(2);
  else if (d.startsWith("0") && d.length === 10) d = d.slice(1);
  return /^7\d{8}$/.test(d) ? d : null;
}

const CV_HEADINGS = [
  "CURRICULUM VITAE", "RESUME", "CV", "ABOUT ME", "PROFILE", "OBJECTIVE", "SUMMARY",
  "CONTACT", "PERSONAL INFORMATION", "PERSONAL DETAILS",
  "SOFT SKILLS", "SOFTWARE SKILLS", "TECHNICAL SKILLS", "KEY SKILLS", "SKILLS", "COMPETENCIES", "CORE COMPETENCIES",
  "LANGUAGE SKILLS", "LANGUAGES",
  "EDUCATION", "QUALIFICATIONS", "ACADEMIC QUALIFICATIONS", "CERTIFICATES", "PROFESSIONAL DEVELOPMENT", "TRAINING",
  "WORK EXPERIENCE", "PROFESSIONAL EXPERIENCE", "EMPLOYMENT HISTORY", "WORK HISTORY", "EXPERIENCE", "CAREER HISTORY",
  "PREVIOUS EMPLOYMENT", "CURRENT EMPLOYMENT", "PRESENT EMPLOYMENT",
  "REFERENCES", "INTERESTS", "HOBBIES",
];

function headingOf(line: string): string | null {
  const t = line.trim().replace(/:\s*$/, "").replace(/\s+/g, " ");
  if (!t || t.length > 42) return null;
  const u = t.toUpperCase();
  return CV_HEADINGS.includes(u) ? u : null;
}

/** Collect the body under an exact CV heading, stopping at the next heading. */
function collectSection(text: string, headings: string[], maxChars = 1200): string | undefined {
  const lines = text.split(/\r?\n/);
  const wanted = headings.map((h) => h.toUpperCase());
  for (let i = 0; i < lines.length; i++) {
    const h = headingOf(lines[i]);
    if (h && wanted.includes(h)) {
      const body: string[] = [];
      for (let j = i + 1; j < lines.length && body.join("\n").length < maxChars; j++) {
        if (headingOf(lines[j])) break;
        if (lines[j].trim()) body.push(lines[j].trim());
      }
      const joined = body.join("\n").trim();
      if (joined.length >= 10) return joined;
    }
  }
  return undefined;
}

function collectSections(text: string, headings: string[], maxChars = 1200): string | undefined {
  const parts: string[] = [];
  for (const h of headings) {
    const s = collectSection(text, [h], maxChars);
    if (s && !parts.includes(s)) parts.push(s);
  }
  if (!parts.length) return undefined;
  const merged = Array.from(new Set(parts.join("\n").split(/\r?\n/).map((l) => l.trim()).filter(Boolean))).join("\n");
  return merged.slice(0, maxChars * parts.length) || undefined;
}

function cleanName(raw: string): string {
  return raw.replace(/[<>]/g, " ").replace(/\s+/g, " ").replace(/[^A-Za-zÀ-ÖØ-öø-ÿ'’.\- ]/g, "").trim().slice(0, 80);
}

export function parsePassportText(text: string): Partial<ExtractedFields> {
  const f: Partial<ExtractedFields> = {};
  const mrz = parseMrz(text);
  Object.assign(f, mrz.fields);
  // Printed surname/given-name fields are used only when no MRZ name was
  // found: on scanned documents the MRZ lines OCR far more reliably than the
  // printed zone (ghost portrait/watermark garbles printed names), and on
  // text-layer PDFs both agree.
  if (!f.fullName) {
    const surname = labelled(text, ["Surname", "Sumame", "Family Name", "Last Name"]);
    const givenNames = labelled(text, ["Given Names?", "First Name", "Middle Name", "Other Names?", "Other Name"]);
    if (surname || givenNames) {
      const printedName = cleanName([surname, givenNames].filter(Boolean).join(" "));
      if (printedName) f.fullName = printedName;
    } else {
      const v = labelled(text, ["Full Name", "Name", "Holder['’]?s Name", "Name of Holder"]);
      if (v) f.fullName = cleanName(v);
    }
  }
  const labelledPassportNo = labelled(text, ["Passport No\\.? ", "Passport Number", "Document No\\.? ", "Passport #"]);
  const loosePassportNo = text.match(/\b[A-Z]{1,2}\d{7,8}\b/)?.[0] || "";
  const cand = (labelledPassportNo || loosePassportNo || f.passportNumber || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
  if (/^[A-Z0-9]{6,12}$/.test(cand)) f.passportNumber = cand;
  if (!f.dateOfBirth) {
    const v = labelled(text, ["Date of Birth", "DOB", "Born"]);
    const iso = v ? normalizeDate(v) : undefined;
    if (iso) f.dateOfBirth = iso;
  }
  if (!f.gender) {
    const v = labelled(text, ["Sex", "Gender"]);
    if (v) {
      if (/^m/i.test(v)) f.gender = "Male";
      else if (/^f/i.test(v)) f.gender = "Female";
    }
  }
  if (!f.nationality) {
    const v = labelled(text, ["Nationality"]);
    if (v) f.nationality = v.slice(0, 40);
  }
  if (!f.nationality && /SRI LANKAN/.test(text.toUpperCase())) f.nationality = "Sri Lankan";
  if (!f.passportCountry) {
    const v = labelled(text, ["Country(?: of Issue)?", "Issuing Country", "Issued by", "Issuing Authority"]);
    if (v) f.passportCountry = v.slice(0, 40);
  }
  if (!f.passportIssueDate) {
    const v = labelled(text, ["Date of Issue", "Issue Date", "Issued On"]);
    const iso = v ? normalizeDate(v) : undefined;
    if (iso) f.passportIssueDate = iso;
  }
  if (!f.passportExpiryDate) {
    const v = labelled(text, ["Date of Expiry", "Expiry Date", "Expires On", "Valid Until"]);
    const iso = v ? normalizeDate(v) : undefined;
    if (iso) f.passportExpiryDate = iso;
  }
  // Fallback for OCR text where the small printed labels were garbled: use
  // the dd/mm/yyyy (or dd-mm-yyyy) dates present. Passports are typically
  // issued exactly 10 years before expiry, which pins the pair down. When
  // that exact anniversary date is present in the text it wins over any
  // garbled-label issue candidate.
  if (f.passportExpiryDate) {
    const allDates = Array.from(new Set((text.match(/\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4}/g) || [])
      .map((d) => normalizeDate(d)).filter(Boolean) as string[]));
    const want = `${String(parseInt(f.passportExpiryDate.slice(0, 4), 10) - 10)}${f.passportExpiryDate.slice(4)}`;
    dbg(`issueCheck want=${want} found=${allDates.slice(0, 10).join(",")}`);
    if (allDates.includes(want)) f.passportIssueDate = want;
  }
  if (!f.passportIssueDate || !f.passportExpiryDate) {
    const found = Array.from(new Set((text.match(/\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4}/g) || [])
      .map((d) => normalizeDate(d)).filter(Boolean) as string[])).sort();
    const tenYearsBefore = (iso: string) => `${String(parseInt(iso.slice(0, 4), 10) - 10)}${iso.slice(4)}`;
    if (!f.passportExpiryDate && found.length >= 2) {
      const latest = found[found.length - 1];
      if (found.some((d) => d === tenYearsBefore(latest))) f.passportExpiryDate = latest;
    }
    if (!f.passportIssueDate && f.passportExpiryDate) {
      const want = tenYearsBefore(f.passportExpiryDate);
      if (found.includes(want)) f.passportIssueDate = want;
    }
    if (!f.passportIssueDate && f.passportExpiryDate && found.length >= 3) {
      // Issue is the latest remaining date before expiry that is not the DOB.
      const expiry: string = f.passportExpiryDate;
      const cands = found.filter((d) => d < expiry && d !== f.dateOfBirth);
      if (cands.length) f.passportIssueDate = cands[cands.length - 1];
    }
  }
  return f;
}

export function parseCvText(text: string, headerName?: string): Partial<ExtractedFields> {
  const f: Partial<ExtractedFields> = {};
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // Name: the largest-font header line (passed from PDF geometry) wins;
  // otherwise prefer an ALL-CAPS 2-4 word line that is not a section heading,
  // then the old near-the-top title-case heuristic.
  if (headerName) {
    const n = cleanName(headerName);
    if (n.split(" ").length >= 2) f.fullName = n;
  }
  if (!f.fullName) {
    for (const line of lines) {
      if (headingOf(line)) continue;
      if (/^[A-Z][A-Z'.\-]+(?:\s+[A-Z][A-Z'.\-]+){1,3}$/.test(line) && line.length >= 5) { f.fullName = cleanName(line); break; }
    }
  }
  if (!f.fullName) {
    for (const line of lines.slice(0, 8)) {
      if (headingOf(line) || /^(curriculum vitae|resume|cv)\b/i.test(line)) continue;
      if (/^[A-Z][A-Za-zÀ-ÖØ-öø-ÿ'.\-]+(?:\s+[A-Z][A-Za-zÀ-ÖØ-öø-ÿ'.\-]+){1,4}$/.test(line) && line.length >= 5) { f.fullName = cleanName(line); break; }
    }
  }
  if (!f.fullName) {
    const labelledName = labelled(text, ["Full Name", "Applicant Name"]);
    if (labelledName) f.fullName = cleanName(labelledName);
  }
  const labelledEmail = labelled(text, ["Email", "E-mail"], { fuzzy: false });
  const email = (labelledEmail && /@/.test(labelledEmail) ? labelledEmail : undefined) || findEmail(text);
  if (email && /@/.test(email)) f.email = email.split(/\s+/)[0];
  const phone = labelled(text, ["Mobile", "Phone", "Telephone", "Contact No\\.? ", "WhatsApp"], { fuzzy: false }) || findPhone(text);
  if (phone) f.telephone = phone;
  let address = labelled(text, ["Address", "Residential Address", "Home Address"], { fuzzy: false });
  if (!address) {
    // Contact blocks often have no "Address" label (icon-only rows): the
    // address is the line right after the email/phone row.
    const emailIdx = lines.findIndex((l) => /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(l));
    const candIdx = emailIdx >= 0 ? emailIdx + 1 : lines.findIndex((l) => /(?:\+?94[\s\-]?|0)7\d/.test(l)) + 1;
    const cand = candIdx > 0 ? lines[candIdx] : undefined;
    if (cand && cand.length > 8 && cand.length < 120 && !headingOf(cand) && !/@/.test(cand) && /(,|\bMw\b|\bRoad\b|\bStreet\b|\bLane\b|\bAvenue\b|\bDrive\b|Sri Lanka)/i.test(cand)) address = cand;
  }
  if (address) f.address = address.replace(/^[•\-*]\s*/, "").slice(0, 400);
  const dobRaw = labelled(text, ["Date of Birth", "DOB", "Born"]);
  const dobIso = dobRaw ? normalizeDate(dobRaw) : undefined;
  if (dobIso) f.dateOfBirth = dobIso;
  const genderRaw = labelled(text, ["Gender", "Sex"]);
  if (genderRaw) f.gender = /^f/i.test(genderRaw) ? "Female" : /^m/i.test(genderRaw) ? "Male" : genderRaw.slice(0, 20);
  const nat = labelled(text, ["Nationality"]);
  if (nat) f.nationality = nat.slice(0, 40);

  // Job entries like "Cleaner Supervisor [2020 - To Date]" — many modern CVs
  // list roles with date ranges and no "Work Experience" heading at all.
  const entryRe = /\[?\d{4}\s*[-–—]\s*(\d{4}|To Date|Present|Current)\]?/i;
  const entryIdxs = lines.map((l, i) => (entryRe.test(l) ? i : -1)).filter((i) => i >= 0);

  const work = collectSection(text, ["WORK EXPERIENCE", "EMPLOYMENT HISTORY", "WORK HISTORY", "PROFESSIONAL EXPERIENCE", "EXPERIENCE", "CAREER HISTORY"], 2000);
  if (work) f.workExperience = work;
  else if (entryIdxs.length) {
    const body: string[] = [];
    for (let j = entryIdxs[0]; j < lines.length && body.join("\n").length < 2000; j++) {
      if (j > entryIdxs[0] && headingOf(lines[j])) break;
      body.push(lines[j]);
    }
    const joined = body.join("\n").trim();
    if (joined.length >= 20) f.workExperience = joined;
  }
  const skills = collectSections(text, ["SOFT SKILLS", "SOFTWARE SKILLS", "TECHNICAL SKILLS", "KEY SKILLS", "COMPETENCIES", "CORE COMPETENCIES", "SKILLS"], 800);
  if (skills) f.skills = skills;
  const quals = collectSections(text, ["QUALIFICATIONS", "ACADEMIC QUALIFICATIONS", "EDUCATION", "CERTIFICATES", "PROFESSIONAL DEVELOPMENT", "TRAINING"], 800);
  if (quals) f.qualifications = quals;
  const prev = collectSection(text, ["PREVIOUS EMPLOYMENT"], 400);
  if (prev) f.previousEmployment = prev;
  const curr = collectSection(text, ["CURRENT EMPLOYMENT", "PRESENT EMPLOYMENT"], 400);
  if (curr) f.currentEmployment = curr;
  const employerAfter = (idx: number): string | undefined => {
    const next = (lines[idx + 1] || "").trim();
    return next && next.length <= 140 && !headingOf(next) && !/^[•\-*]/.test(next) ? next : undefined;
  };
  if (!f.currentEmployment && entryIdxs.length) {
    const e = employerAfter(entryIdxs[0]);
    if (e) f.currentEmployment = e;
  }
  if (!f.previousEmployment && entryIdxs.length > 1) {
    const e = employerAfter(entryIdxs[1]);
    if (e) f.previousEmployment = e;
  }
  const position = labelled(text, ["Position Applied For", "Applying Position", "Job Title", "Occupation", "Position"], { fuzzy: false });
  if (position) f.applyingPosition = position.slice(0, 80);
  else if (entryIdxs.length) {
    const m = lines[entryIdxs[0]].match(/^(.+?)\s*[\[(]?\d{4}/);
    if (m && m[1].trim().length >= 3) f.applyingPosition = m[1].trim().slice(0, 80);
  }
  return f;
}

export function parseContractText(text: string): Partial<ExtractedFields> {
  const f: Partial<ExtractedFields> = {};
  const employer = labelled(text, ["Employer(?: Name)?", "Company(?: Name)?", "Employer['’]?s Name", "Sponsor(?: Company)?"]);
  if (employer) f.employerName = employer.slice(0, 120);
  const position = labelled(text, ["Job Title", "Position", "Occupation", "Trade", "Designation"]);
  if (position) f.applyingPosition = position.slice(0, 80);
  if (position) f.jobTitle = position.slice(0, 80);
  const country = labelled(text, ["Country(?: of Employment)?", "Work Location", "Place of Work", "Destination Country", "Country of Work"]);
  if (country) f.countryName = country.slice(0, 60);
  const salary = labelled(text, ["Salary", "Monthly Salary", "Wage", "Remuneration"]);
  if (salary) f.salary = salary.slice(0, 80);
  const duration = labelled(text, ["Contract Duration", "Duration of Contract", "Contract Period", "Period of Employment"]);
  if (duration) f.contractDuration = duration.slice(0, 80);
  const employee = labelled(text, ["Employee(?: Name)?", "Worker(?: Name)?", "Name of Employee"]);
  if (employee) f.fullName = cleanName(employee);
  const passport = labelled(text, ["Passport No\\.? ", "Passport Number"]);
  if (passport) {
    const cand = passport.replace(/[^A-Z0-9]/gi, "").toUpperCase();
    if (/^[A-Z0-9]{6,12}$/.test(cand)) f.passportNumber = cand;
  }
  return f;
}

/* ---------------- AI enrichment ---------------- */

async function aiExtract(text: string, type: IntakeType): Promise<Partial<ExtractedFields>> {
  if (!text.trim()) return {};
  const fieldGuide =
    type === "PASSPORT_BIO"
      ? `Extract ONLY from this passport text: fullName, dateOfBirth (YYYY-MM-DD), gender (Male/Female), nationality, passportNumber, passportIssueDate (YYYY-MM-DD), passportExpiryDate (YYYY-MM-DD), passportCountry.`
      : type === "CV"
        ? `Extract ONLY from this CV text: fullName, dateOfBirth (YYYY-MM-DD), gender (Male/Female), nationality, telephone, email, address, workExperience (summary text), skills, qualifications, applyingPosition.`
        : `Extract ONLY from this employment contract text: employerName, applyingPosition, jobTitle, countryName, salary, contractDuration, fullName (employee), passportNumber.`;
  try {
    const r = await aiChat([
      { role: "system", content: `You extract structured data from documents. ${fieldGuide} Reply with ONLY a JSON object (keys as listed, values strings or null). Never invent values that are not in the text; use null when unsure.` },
      { role: "user", content: text.slice(0, 12000) },
    ], { timeoutMs: 20000, numPredict: 900, temperature: 0.1 });
    if (r.engine === "mock-heuristic") return {};
    const start = r.text.indexOf("{");
    const end = r.text.lastIndexOf("}");
    if (start < 0 || end <= start) return {};
    const parsed = JSON.parse(r.text.slice(start, end + 1));
    const out: Partial<ExtractedFields> = {};
    for (const [k, v] of Object.entries(parsed || {})) {
      if (typeof v === "string" && v.trim() && v.trim().toLowerCase() !== "null") (out as any)[k] = v.trim();
    }
    // Normalize dates to ISO where possible.
    for (const k of ["dateOfBirth", "passportIssueDate", "passportExpiryDate"] as const) {
      if (out[k]) { const iso = normalizeDate(out[k]!); if (iso) out[k] = iso; else delete out[k]; }
    }
    return out;
  } catch {
    return {};
  }
}

/* ---------------- master extraction ---------------- */

export async function extractIntakeDocument(type: IntakeType, fileName: string, buf: Buffer, mimeType = ""): Promise<IntakeExtractResult> {
  intakeDebug = [`node=${process.version}`, `tessdata=${findTessdataDir() || "none"}`];
  const notes: string[] = [];
  let detailed: DetailedText = { text: "", viaOcr: false };
  try { detailed = await extractTextDetailed(fileName, buf, mimeType, type === "PASSPORT_BIO"); } catch { detailed = { text: "", viaOcr: false }; }
  const text = detailed.text;
  const fields: ExtractedFields = {};
  const sources: Record<string, string> = {};
  let deterministic: Partial<ExtractedFields> = {};
  if (type === "PASSPORT_BIO") deterministic = parsePassportText(text);
  else if (type === "CV") deterministic = parseCvText(text, detailed.headerName);
  else deterministic = parseContractText(text);

  const sourceTag = type === "PASSPORT_BIO" ? "passport" : type === "CV" ? "cv" : "contract";
  for (const [k, v] of Object.entries(deterministic)) {
    if (v) { (fields as any)[k] = v; sources[k] = sourceTag; }
  }

  if (!text.trim()) {
    notes.push("No readable text could be extracted from this file (scanned PDFs/photos are OCR-read automatically when possible). It was stored securely — please fill the details manually, or upload a clearer copy.");
    return { documentType: type, fileName, fields, sources, engine: "no-text-layer", needsReview: true, notes, textLength: 0, debug: [...intakeDebug] };
  }

  let engine = detailed.viaOcr ? `ocr+rules:${sourceTag}` : `rules:${sourceTag}`;
  try {
    const ai = await aiExtract(text, type);
    const aiRecord = ai as Record<string, string | undefined>;
    const aiKeys = Object.keys(aiRecord).filter((k) => aiRecord[k]);
    if (aiKeys.length) {
      engine = `${engine}+ai:${aiProviderName()}`;
      for (const [k, v] of Object.entries(ai)) {
        if (v && !(fields as any)[k]) { (fields as any)[k] = v; sources[k] = "ai"; }
      }
    }
  } catch { /* deterministic fields still returned */ }

  if (!Object.keys(fields).length) notes.push("No recognisable fields were found in the extracted text — please complete the details manually.");
  return { documentType: type, fileName, fields, sources, engine, needsReview: Object.keys(fields).length === 0, notes, textLength: text.length, debug: [...intakeDebug] };
}

/* ---------------- matching helpers for the creation form ---------------- */

export async function matchEmployersCountriesJobs(fields: ExtractedFields): Promise<{ employerId?: string; countryId?: string; jobId?: string; matched: { employer?: string; country?: string; job?: string } }> {
  const matched: { employer?: string; country?: string; job?: string } = {};
  let employerId: string | undefined;
  let countryId: string | undefined;
  let jobId: string | undefined;
  try {
    if (fields.employerName) {
      const employers = await prisma.employer.findMany({ select: { id: true, companyName: true }, take: 200 });
      const hit = employers.find((e) => e.companyName.toLowerCase().includes(fields.employerName!.toLowerCase()) || fields.employerName!.toLowerCase().includes((e.companyName.split(" ")[0] || "").toLowerCase()));
      if (hit) { employerId = hit.id; matched.employer = hit.companyName; }
    }
    if (fields.countryName) {
      const countries = await prisma.country.findMany({ select: { id: true, name: true, code: true }, take: 200 });
      const wanted = fields.countryName.toLowerCase();
      const hit = countries.find((c) => c.name.toLowerCase() === wanted || c.code.toLowerCase() === wanted || c.name.toLowerCase().includes(wanted) || wanted.includes(c.name.toLowerCase()));
      if (hit) { countryId = hit.id; matched.country = hit.name; }
    }
    const jobText = (fields.jobTitle || fields.applyingPosition || "").toLowerCase();
    if (jobText) {
      const jobs = await prisma.job.findMany({ include: { occupation: true }, take: 200 });
      const hit = jobs.find((j) => {
        const hay = `${j.title} ${j.occupation?.name || ""} ${j.occupationCategory || ""}`.toLowerCase();
        return hay.includes(jobText) || jobText.includes((j.occupation?.name || "").toLowerCase());
      });
      if (hit) { jobId = hit.id; matched.job = hit.title; }
    }
  } catch { /* matching is best-effort */ }
  return { employerId, countryId, jobId, matched };
}
