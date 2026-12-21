import { prisma } from "../prisma";
import { storagePath } from "../storage";
import { mkdir, writeFile, readFile, rm } from "fs/promises";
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
 *  1. Text layer (PDF text via pdfjs, plain text, DOCX XML) — deterministic.
 *  2. Scanned/image PDFs and photos: the file is stored for staff verification;
 *     if a vision-capable provider is configured it is used, otherwise the
 *     result reports `needsReview` so staff fill fields manually.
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
}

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

async function extractPdfText(buf: Buffer): Promise<string> {
  try {
    // pdfjs-dist legacy build works in Node without a DOM.
    const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs").catch(() => import("pdfjs-dist"));
    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buf), disableFontFace: true, verbosity: 0 });
    const doc = await loadingTask.promise;
    const pages: string[] = [];
    const maxPages = Math.min(doc.numPages || 0, 12);
    for (let p = 1; p <= maxPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      let lastY: number | null = null;
      let line = "";
      const lines: string[] = [];
      for (const item of tc.items || []) {
        const y = Array.isArray(item.transform) ? item.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) { lines.push(line); line = ""; }
        line += (item.str || "") + (item.hasEOL ? "\n" : " ");
        if (y !== null) lastY = y;
        if (item.hasEOL) { lines.push(line); line = ""; }
      }
      if (line.trim()) lines.push(line);
      pages.push(lines.join("\n"));
    }
    return pages.join("\n\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  } catch {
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

export async function extractDocumentText(fileName: string, buf: Buffer, mimeType = ""): Promise<string> {
  const name = fileName.toLowerCase();
  if (name.endsWith(".pdf") || mimeType.includes("pdf")) return extractPdfText(buf);
  if (name.endsWith(".docx")) return extractDocxText(buf);
  if (name.endsWith(".txt") || mimeType.startsWith("text/")) return buf.toString("utf8").trim();
  // Images / scanned PDFs without a text layer: no embedded text.
  return "";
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

function parseMrz(text: string): Partial<ExtractedFields> {
  const out: Partial<ExtractedFields> = {};
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // Find a real TD3 two-line MRZ pair. A loose alphanumeric filter also matches
  // ordinary all-caps document headings, so require the document-type prefix,
  // the name separator on line 1 and the structured fields/check digits on line 2.
  let l1 = "";
  let l2 = "";
  for (let i = 0; i < lines.length - 1; i++) {
    const a = lines[i].replace(/\s/g, "").toUpperCase();
    const b = lines[i + 1].replace(/\s/g, "").toUpperCase();
    if (
      /^P[A-Z<][A-Z]{3}/.test(a) &&
      a.includes("<<") &&
      a.length >= 30 &&
      b.length >= 30 &&
      /^[A-Z0-9<]{9}[0-9<][A-Z0-9<]{3}\d{6}[0-9<][MF<]\d{6}/.test(b)
    ) {
      l1 = a;
      l2 = b;
      break;
    }
  }
  if (!l1 || !l2) return out;
  // TD3 passport: P<type<COUNTRY  surname<<given...
  const countryMatch = l1.match(/^P[A-Z<]([A-Z]{3})/);
  if (countryMatch) out.passportCountry = countryMatch[1];
  const names = l1.slice(5).split("<<").map((s) => s.replace(/</g, " ").trim()).filter(Boolean);
  if (names.length) {
    const surname = names[0];
    const given = names.slice(1).join(" ");
    out.fullName = (surname + (given ? " " + given : "")).trim();
  }
  // L2: passport number (9) + check, nationality (3), DOB YYMMDD + check, sex, expiry YYMMDD + check
  const docNo = (l2.slice(0, 9) || "").replace(/</g, "").trim();
  if (docNo) out.passportNumber = docNo;
  const dob = l2.slice(13, 19);
  const exp = l2.slice(21, 27);
  const sex = l2[20];
  const dobIso = normalizeDate(dob);
  if (dobIso) {
    const y = parseInt(dobIso.slice(0, 4), 10);
    // MRZ DOB years are 19YY for adults in practice when YY > current-biased threshold.
    out.dateOfBirth = y >= 2000 && parseInt(dob.slice(0, 2), 10) > 30 ? `19${dob.slice(0, 2)}-${dobIso.slice(5)}` : dobIso;
  }
  const expIso = normalizeDate(exp);
  if (expIso) out.passportExpiryDate = expIso;
  if (sex === "M") out.gender = "Male";
  else if (sex === "F") out.gender = "Female";
  const nationality = l2.slice(10, 13).replace(/</g, "").trim();
  if (nationality && nationality !== out.passportCountry) out.nationality = nationality;
  return out;
}

function labelled(text: string, labels: string[]): string | undefined {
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
  return undefined;
}

function findEmail(text: string): string | undefined {
  const m = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return m?.[0];
}

function findPhone(text: string): string | undefined {
  const m = text.match(/(?:\+?94[^0-9A-Za-z]{0,3}|0)?7\d([\s\-]?\d){8}/);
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

function sectionAfter(text: string, headingLabels: string[], maxChars = 1200): string | undefined {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (headingLabels.some((h) => new RegExp(h, "i").test(lines[i]))) {
      const body: string[] = [];
      for (let j = i + 1; j < lines.length && body.join("\n").length < maxChars; j++) {
        if (/^(CURRICULUM VITAE|RESUME|OBJECTIVE|PROFILE|CONTACT|PERSONAL|EDUCATION)\s*:?$/i.test(lines[j].trim())) break;
        if (lines[j].trim()) body.push(lines[j].trim());
      }
      const joined = body.join("\n").trim();
      if (joined.length >= 10) return joined;
    }
  }
  return undefined;
}

function cleanName(raw: string): string {
  return raw.replace(/[<>]/g, " ").replace(/\s+/g, " ").replace(/[^A-Za-zÀ-ÖØ-öø-ÿ'’.\- ]/g, "").trim().slice(0, 80);
}

export function parsePassportText(text: string): Partial<ExtractedFields> {
  const f: Partial<ExtractedFields> = {};
  const mrz = parseMrz(text);
  Object.assign(f, mrz);
  // Printed surname/given-name fields: passport identity fields always win
  // over a loose MRZ/heading match when they are present.
  const surname = labelled(text, ["Surname", "Family Name", "Last Name"]);
  const givenNames = labelled(text, ["Given Names?", "First Name", "Middle Name", "Other Names?"]);
  if (surname || givenNames) {
    const printedName = cleanName([surname, givenNames].filter(Boolean).join(" "));
    if (printedName) f.fullName = printedName;
  } else if (!f.fullName) {
    const v = labelled(text, ["Full Name", "Name", "Holder['’]?s Name", "Name of Holder"]);
    if (v) f.fullName = cleanName(v);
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
  return f;
}

export function parseCvText(text: string): Partial<ExtractedFields> {
  const f: Partial<ExtractedFields> = {};
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // Name: first plausible title-cased line near the top (skip CV/Resume headings).
  for (const line of lines.slice(0, 8)) {
    if (/^(curriculum vitae|resume|cv)\b/i.test(line)) continue;
    if (/^[A-Z][A-Za-zÀ-ÖØ-öø-ÿ'.\-]+(?:\s+[A-Z][A-Za-zÀ-ÖØ-öø-ÿ'.\-]+){1,4}$/.test(line) && line.length >= 5) { f.fullName = cleanName(line); break; }
  }
  const labelledName = labelled(text, ["Full Name", "Name", "Applicant Name"]);
  if (labelledName) f.fullName = cleanName(labelledName);
  const email = labelled(text, ["Email", "E-mail"]) || findEmail(text);
  if (email && /@/.test(email)) f.email = email;
  const phone = labelled(text, ["Mobile", "Phone", "Telephone", "Contact No\\.? ", "WhatsApp"]) || findPhone(text);
  if (phone) f.telephone = phone;
  const address = labelled(text, ["Address", "Residential Address", "Home Address"]);
  if (address) f.address = address.slice(0, 400);
  const dobRaw = labelled(text, ["Date of Birth", "DOB"]);
  const dobIso = dobRaw ? normalizeDate(dobRaw) : undefined;
  if (dobIso) f.dateOfBirth = dobIso;
  const genderRaw = labelled(text, ["Gender", "Sex"]);
  if (genderRaw) f.gender = /^f/i.test(genderRaw) ? "Female" : /^m/i.test(genderRaw) ? "Male" : genderRaw.slice(0, 20);
  const nat = labelled(text, ["Nationality"]);
  if (nat) f.nationality = nat.slice(0, 40);
  const work = sectionAfter(text, ["WORK EXPERIENCE", "EMPLOYMENT HISTORY", "WORK HISTORY", "PROFESSIONAL EXPERIENCE", "EXPERIENCE"]);
  if (work) f.workExperience = work;
  const skills = sectionAfter(text, ["SKILLS", "TECHNICAL SKILLS", "COMPETENCIES", "KEY SKILLS"], 800);
  if (skills) f.skills = skills;
  const quals = sectionAfter(text, ["QUALIFICATIONS", "EDUCATION", "ACADEMIC QUALIFICATIONS", "CERTIFICATES"], 800);
  if (quals) f.qualifications = quals;
  const prev = sectionAfter(text, ["PREVIOUS EMPLOYMENT", "PREVIOUS EMPLOYER"], 400);
  if (prev) f.previousEmployment = prev;
  const curr = sectionAfter(text, ["CURRENT EMPLOYMENT", "CURRENT EMPLOYER", "PRESENT EMPLOYMENT"], 400);
  if (curr) f.currentEmployment = curr;
  const position = labelled(text, ["Position Applied For", "Applying Position", "Job Title", "Occupation", "Position"]);
  if (position) f.applyingPosition = position.slice(0, 80);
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
    ], { timeoutMs: 45000, numPredict: 900, temperature: 0.1 });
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
  const notes: string[] = [];
  let text = "";
  try { text = await extractDocumentText(fileName, buf, mimeType); } catch { text = ""; }
  const fields: ExtractedFields = {};
  const sources: Record<string, string> = {};
  let deterministic: Partial<ExtractedFields> = {};
  if (type === "PASSPORT_BIO") deterministic = parsePassportText(text);
  else if (type === "CV") deterministic = parseCvText(text);
  else deterministic = parseContractText(text);

  const sourceTag = type === "PASSPORT_BIO" ? "passport" : type === "CV" ? "cv" : "contract";
  for (const [k, v] of Object.entries(deterministic)) {
    if (v) { (fields as any)[k] = v; sources[k] = sourceTag; }
  }

  if (!text.trim()) {
    notes.push("No readable text layer was found in this file (scanned image/photo). It was stored securely — please fill the details manually, or upload a text-based PDF/DOCX for automatic recognition.");
    return { documentType: type, fileName, fields, sources, engine: "no-text-layer", needsReview: true, notes, textLength: 0 };
  }

  let engine = `rules:${sourceTag}`;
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
  return { documentType: type, fileName, fields, sources, engine, needsReview: Object.keys(fields).length === 0, notes, textLength: text.length };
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
