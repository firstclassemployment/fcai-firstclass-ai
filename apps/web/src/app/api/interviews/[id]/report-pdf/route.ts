import { prisma } from "@/lib/prisma";
import { fail, handleError, guard, parseJsonArray } from "@/lib/api";
import { audit } from "@/lib/auth";
import { existsSync, readdirSync } from "fs";
import path from "path";
import PDFDocument from "pdfkit";
// @ts-ignore - pdfkit 0.21 subpath exports have no bundled types
import { registerStdFonts } from "pdfkit";
// @ts-ignore - pdfkit 0.21 subpath exports have no bundled types
import Helvetica from "pdfkit/standard-fonts/Helvetica";
// @ts-ignore - pdfkit 0.21 subpath exports have no bundled types
import HelveticaBold from "pdfkit/standard-fonts/HelveticaBold";

// pdfkit cannot locate its standard fonts once bundled (Hostinger/production);
// register them explicitly from package data so Helvetica always works.
try { registerStdFonts(Helvetica, HelveticaBold); } catch { /* already registered / older pdfkit */ }

// Always dynamic: reads DB at request time (must NOT prerender at build).
export const dynamic = "force-dynamic";

function sanitizeWinAnsi(text: string): string {
  // Helvetica (WinAnsi) fallback: keep Latin-1 + common punctuation, replace the rest.
  return String(text || "").replace(/[^\x09\x0A\x0D\x20-\xFF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]/g, "?");
}

function fmtDate(d: Date | null | undefined): string {
  if (!d) return "—";
  const dt = new Date(d);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()}`;
}

function pretty(v: string | null | undefined): string {
  if (!v) return "—";
  return String(v).replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Downloadable branded PDF report for an interview (staff only). */
export async function GET(_r: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("dashboard:view");
    const it: any = await prisma.interview.findFirst({
      where: { OR: [{ id: ctx.params.id }, { reference: ctx.params.id }] },
      include: {
        applicant: true, employer: true, country: true, job: true, visaCategory: true,
        assignedStaff: { select: { fullName: true } },
        questions: { orderBy: { order: "asc" } },
        responses: { orderBy: { order: "asc" } },
        evaluations: true,
        report: true,
      },
    });
    if (!it) return fail("Interview not found", 404);

    // Prefer an installed "Maersk Text" font file (project standard font) if the
    // server has one; otherwise DejaVu/Arial, otherwise Helvetica.
    const findMaerskFont = (): { reg: string; bold: string } | null => {
      const found: string[] = [];
      for (const root of ["/usr/share/fonts", "C:\\Windows\\Fonts"]) {
        try {
          for (const entry of readdirSync(root, { recursive: true }) as string[]) {
            if (/maersk/i.test(entry) && /\.(ttf|otf)$/i.test(entry)) found.push(path.join(root, entry));
          }
        } catch { /* directory not present */ }
      }
      if (!found.length) return null;
      const reg = found.find((f) => !/bold/i.test(f)) || found[0];
      const bold = found.find((f) => /bold/i.test(f)) || reg;
      return { reg, bold };
    };
    const fontCandidates = [
      { reg: "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", bold: "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" },
      { reg: "C:\\Windows\\Fonts\\arial.ttf", bold: "C:\\Windows\\Fonts\\arialbd.ttf" },
    ];
    const unicode = findMaerskFont() || fontCandidates.find((f) => existsSync(f.reg) && existsSync(f.bold));
    const clean = (t: any) => (unicode ? String(t ?? "") : sanitizeWinAnsi(String(t ?? "")));

    const doc = new PDFDocument({ size: "A4", margins: { top: 48, bottom: 56, left: 48, right: 48 }, compress: false, info: { Title: `FCAI Report ${it.reference}`, Author: "First Class Employment (Private) Limited" } });
    if (unicode) {
      doc.registerFont("Body", unicode.reg);
      doc.registerFont("Body-Bold", unicode.bold);
    }
    const F = unicode ? "Body" : "Helvetica";
    const FB = unicode ? "Body-Bold" : "Helvetica-Bold";
    const chunks: Buffer[] = [];
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on("data", (c: Buffer) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);
    });

    const W = doc.page.width;
    // Header band
    doc.rect(0, 0, W, 86).fill("#0f2a4a");
    doc.fillColor("#ffffff").font(FB).fontSize(17).text(clean("FCAI – First Class AI"), 48, 24);
    doc.font(F).fontSize(9).fillColor("#c7d2e0").text(clean("First Class Employment (Private) Limited · Sri Lanka"), 48, 48);
    doc.font(FB).fontSize(11).fillColor("#f5c542").text(clean(it.reference), 48, 66);
    doc.fillColor("#111827").fontSize(10);
    doc.text("", 48, 100);

    const heading = (t: string) => { doc.moveDown(0.7).font(FB).fontSize(12).fillColor("#0f2a4a").text(clean(t)); doc.moveDown(0.25).font(F).fontSize(10).fillColor("#111827"); };
    const line = (label: string, value: any) => {
      doc.font(FB).fontSize(10).fillColor("#475569").text(clean(`${label}: `), { continued: true }).font(F).fillColor("#111827").text(clean(value || "—"));
    };
    const para = (t: any) => { doc.font(F).fontSize(10).fillColor("#111827").text(clean(String(t ?? "")), { align: "left" }); };
    const bullet = (t: string) => { doc.font(F).fontSize(10).fillColor("#111827").text(clean(`•  ${t}`), { indent: 12 }); };

    heading("Interview details");
    line("Applicant", it.applicant?.fullName);
    line("Applicant code", it.applicant?.applicantCode);
    line("Employer", it.employer?.companyName);
    line("Country", it.country?.name);
    line("Job / Occupation", it.job?.title || it.occupationName);
    line("Visa category", it.visaCategory?.name);
    line("Interview type", pretty(it.type));
    line("Mode / Language", `${it.mode || "—"} · ${it.language || "—"}`);
    line("Date", fmtDate(it.completedAt || it.createdAt));
    line("Duration", it.durationSec ? `${Math.round(it.durationSec / 60)} minutes` : "—");
    line("Status", pretty(it.status));
    line("Result (advisory)", it.result ? pretty(it.result) : "—");
    if (it.overallScore !== null && it.overallScore !== undefined) line("Overall score (advisory)", `${it.overallScore}/100`);
    line("Assigned staff", it.assignedStaff?.fullName);

    const summary = it.report?.summary && !String(it.report.summary).includes("being generated") ? it.report.summary : null;
    if (summary) { heading("Summary"); para(summary); }

    const strengths = parseJsonArray(it.report?.strengths || it.strengths);
    const improvements = parseJsonArray(it.report?.improvements || it.improvements);
    if (strengths.length) { heading("Areas of strength"); strengths.forEach((s) => bullet(s)); }
    if (improvements.length) { heading("Areas requiring improvement"); improvements.forEach((s) => bullet(s)); }

    heading("Questions, answers & evaluation");
    const respByOrder = new Map<number, any>((it.responses || []).map((r: any) => [r.order, r] as [number, any]));
    const evalByResp = new Map<string, any>((it.evaluations || []).filter((e: any) => e.responseId).map((e: any) => [e.responseId, e] as [string, any]));
    (it.questions || []).forEach((q: any, idx: number) => {
      const resp = respByOrder.get(idx + 1);
      const ev = resp ? evalByResp.get(resp.id) : null;
      doc.font(FB).fontSize(10).fillColor("#111827").text(clean(`Q${idx + 1}. ${q.text}${ev?.score !== null && ev?.score !== undefined ? `  (Score: ${ev.score}/100)` : ""}`));
      doc.font(F).fontSize(10).text(clean(`Answer: ${resp?.answerText || "—"}`));
      if (ev) {
        const bits = [
          ev.explanation ? String(ev.explanation) : "",
          ev.suggestion ? `Suggestion: ${ev.suggestion}` : "",
          ev.reviewerComment ? `Reviewer: ${ev.reviewerComment}` : "",
        ].filter(Boolean).join(" ");
        if (bits) doc.fontSize(9).fillColor("#475569").text(clean(bits));
        doc.fillColor("#111827").fontSize(10);
      }
      doc.moveDown(0.4);
    });

    heading("Human review");
    line("Reviewer comments", it.staffRemarks);
    line("Final review status", `${pretty(it.status)}${it.result ? ` · ${pretty(it.result)}` : ""}`);

    doc.moveDown(1.2);
    doc.strokeColor("#0f2a4a").lineWidth(1.5).moveTo(48, doc.y).lineTo(W - 48, doc.y).stroke();
    doc.moveDown(0.4);
    doc.font(F).fontSize(8.5).fillColor("#475569").text(clean("Generated by FCAI for First Class Employment (Private) Limited. This AI-generated evaluation is advisory only and must not be used as the sole basis for recruitment or visa decisions. Applicant personal data in this report is confidential."));

    // Footer with page numbers on every page
    const range = (doc as any).bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.font(F).fontSize(8).fillColor("#94a3b8").text(clean(`${it.reference} · FCAI Report · Page ${i + 1} of ${range.count}`), 48, doc.page.height - 36, { align: "center" });
    }

    doc.end();
    const buffer = await done;
    await audit(u.id, "DOWNLOAD_REPORT_PDF", "Interview", it.id, it.reference);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="FCAI-${it.reference}-report.pdf"`,
        "Content-Length": String(buffer.length),
      },
    });
  } catch (e) { return handleError(e); }
}
