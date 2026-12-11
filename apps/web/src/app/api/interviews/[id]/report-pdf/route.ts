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

const NAVY = "#0f2a4a";
const NAVY2 = "#172e66";
const GOLD = "#c9a227";
const LIGHT = "#eef4ff";
const BORDER = "#cbd5e1";
const MUTED = "#475569";
const INK = "#111827";

/** Downloadable branded PDF report for an interview (staff only), professional layout. */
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

    // Font: prefer an installed "Maersk Text" file (server fonts dirs or the
    // app's own public/fonts), then DejaVu/Arial, then Helvetica.
    const findMaerskFont = (): { reg: string; bold: string } | null => {
      const found: string[] = [];
      const roots = [path.join(process.cwd(), "public", "fonts"), "/usr/share/fonts", "C:\\Windows\\Fonts"];
      for (const root of roots) {
        try {
          for (const entry of readdirSync(root, { recursive: true }) as string[]) {
            if (/maersk/i.test(entry) && /\.(ttf|otf)$/i.test(entry)) found.push(path.join(root, entry));
          }
        } catch { /* directory not present */ }
      }
      if (!found.length) return null;
      const byBase = (name: string) => found.find((f) => path.basename(f).toLowerCase() === name.toLowerCase());
      const reg = byBase("MaerskText-Regular.ttf") || found.find((f) => !/bold|italic/i.test(f)) || found[0];
      const bold = byBase("MaerskText-Bold.ttf") || found.find((f) => /bold/i.test(f) && !/italic/i.test(f)) || reg;
      return { reg, bold };
    };
    const fontCandidates = [
      { reg: "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", bold: "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" },
      { reg: "C:\\Windows\\Fonts\\arial.ttf", bold: "C:\\Windows\\Fonts\\arialbd.ttf" },
    ];
    const unicode = findMaerskFont() || fontCandidates.find((f) => existsSync(f.reg) && existsSync(f.bold));
    const clean = (t: any) => (unicode ? String(t ?? "") : sanitizeWinAnsi(String(t ?? "")));

    const doc = new PDFDocument({ size: "A4", margins: { top: 44, bottom: 54, left: 44, right: 44 }, compress: false, info: { Title: `FCAI Report ${it.reference}`, Author: "First Class Employment (Private) Limited" } });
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

    const PW = doc.page.width;
    const ML = doc.page.margins.left;
    const CW = PW - ML - doc.page.margins.right;
    const BOTTOM = doc.page.height - doc.page.margins.bottom;

    // Footer on every page via pageAdded (bufferedPageRange-based footers proved
    // unreliable: they lost page 1 and miscounted). Margins.bottom is temporarily
    // zeroed while drawing so the footer itself cannot trigger a blank page.
    let pageNum = 1;
    const drawFooter = (n: number) => {
      const savedBottom = doc.page.margins.bottom;
      (doc.page.margins as any).bottom = 0;
      try {
        doc.font(F).fontSize(8).fillColor("#94a3b8").text(clean(`${it.reference} · FCAI Report · Page ${n}`), ML, doc.page.height - 34, { width: CW, align: "center", lineBreak: false });
      } catch { /* ignore */ }
      (doc.page.margins as any).bottom = savedBottom;
    };
    doc.on("pageAdded", () => {
      pageNum++;
      drawFooter(pageNum);
      doc.x = ML;
      doc.y = doc.page.margins.top;
    });

    const ensureSpace = (h: number) => { if (doc.y + h > BOTTOM) doc.addPage(); };
    const heightOf = (text: string, width: number, font = F, size = 10) => doc.font(font).fontSize(size).heightOfString(clean(text), { width });
    const line = (label: string, value: any) => {
      doc.font(FB).fontSize(10).fillColor(NAVY2).text(clean(`${label}: `), { continued: true }).font(F).fillColor(INK).text(clean(value || "—"));
    };
    const sectionTitle = (t: string) => {
      ensureSpace(34);
      doc.moveDown(0.55);
      doc.font(FB).fontSize(13).fillColor(NAVY).text(clean(t), ML);
      doc.strokeColor(GOLD).lineWidth(1.6).moveTo(ML, doc.y + 2).lineTo(ML + 46, doc.y + 2).stroke();
      doc.moveDown(0.5).font(F).fontSize(10).fillColor(INK);
    };

    // ---------- Header band ----------
    doc.rect(0, 0, PW, 98).fill(NAVY);
    doc.rect(0, 98, PW, 4).fill(GOLD);
    doc.fillColor("#ffffff").font(FB).fontSize(18).text(clean("FCAI – First Class AI"), ML, 22);
    doc.font(F).fontSize(9).fillColor("#c7d2e0").text(clean("First Class Employment (Private) Limited · Sri Lanka"), ML, 47);
    doc.font(FB).fontSize(10).fillColor(GOLD).text(clean("AI Interview & Recruitment Management Platform"), ML, 63);
    // Reference / score block (right)
    const scoreText = it.overallScore !== null && it.overallScore !== undefined ? `${it.overallScore}` : "—";
    doc.font(F).fontSize(8.5).fillColor("#c7d2e0").text("REFERENCE", PW - ML - 190, 20, { width: 190, align: "right" });
    doc.font(FB).fontSize(13).fillColor("#ffffff").text(clean(it.reference), PW - ML - 190, 33, { width: 190, align: "right" });
    doc.font(F).fontSize(8.5).fillColor("#c7d2e0").text("OVERALL SCORE (ADVISORY)", PW - ML - 190, 54, { width: 190, align: "right" });
    doc.font(FB).fontSize(16).fillColor(GOLD).text(clean(scoreText), PW - ML - 190, 66, { width: 190, align: "right" });
    doc.y = 122;
    drawFooter(1);
    doc.x = ML; doc.y = 122;
    doc.font(F).fontSize(10).fillColor(INK);

    // ---------- Details table ----------
    sectionTitle("Applicant & Interview Details");
    const rows: [string, string][] = [
      ["Applicant", it.applicant?.fullName || "—"],
      ["Applicant Code", it.applicant?.applicantCode || "—"],
      ["Employer", it.employer?.companyName || "—"],
      ["Country", it.country?.name || "—"],
      ["Job / Occupation", it.job?.title || it.occupationName || "—"],
      ["Visa Category", it.visaCategory?.name || "—"],
      ["Interview Type", pretty(it.type)],
      ["Mode / Language", `${it.mode || "—"} · ${it.language || "—"}`],
      ["Date", fmtDate(it.completedAt || it.createdAt)],
      ["Duration", it.durationSec ? `${Math.round(it.durationSec / 60)} minutes` : "—"],
      ["Status", pretty(it.status)],
      ["Result (Advisory)", it.result ? pretty(it.result) : "—"],
      ["Assigned Staff", it.assignedStaff?.fullName || "—"],
    ];
    const labelW = 150;
    const valueW = CW - labelW;
    for (const [label, value] of rows) {
      const vh = heightOf(value, valueW - 12) + 10;
      ensureSpace(vh + 2);
      const y = doc.y;
      doc.rect(ML, y, labelW, vh).fill(LIGHT);
      doc.rect(ML + labelW, y, valueW, vh).fill("#ffffff");
      doc.strokeColor(BORDER).lineWidth(0.7).rect(ML, y, CW, vh).stroke();
      doc.strokeColor(BORDER).moveTo(ML + labelW, y).lineTo(ML + labelW, y + vh).stroke();
      doc.font(FB).fontSize(9.5).fillColor(NAVY2).text(clean(label), ML + 8, y + 5, { width: labelW - 16 });
      doc.font(F).fontSize(10).fillColor(INK).text(clean(value), ML + labelW + 8, y + 5, { width: valueW - 16 });
      doc.y = y + vh;
    }

    // ---------- Score breakdown ----------
    const evals: any[] = it.evaluations || [];
    const criteria: [string, string][] = [
      ["Relevance", "relevance"], ["Accuracy", "accuracy"], ["Completeness", "completeness"],
      ["Professional Knowledge", "professionalKnowledge"], ["Communication", "communication"], ["Consistency", "consistency"],
    ];
    const critRows = criteria.map(([label, key]) => {
      const vals = evals.map((e: any) => e[key]).filter((v: any) => v !== null && v !== undefined);
      return vals.length ? { label, avg: Math.round((vals.reduce((a: number, b: number) => a + Number(b), 0) / vals.length) * 10) / 10 } : null;
    }).filter(Boolean) as { label: string; avg: number }[];
    if (critRows.length) {
      sectionTitle("Evaluation Breakdown (Advisory Averages)");
      const barX = ML + 200;
      const barW = CW - 200 - 52;
      for (const r of critRows) {
        ensureSpace(22);
        const y = doc.y;
        doc.font(F).fontSize(10).fillColor(INK).text(clean(r.label), ML, y, { width: 190 });
        doc.rect(barX, y + 2, barW, 9).fill("#e2e8f0");
        doc.rect(barX, y + 2, Math.max(0, Math.min(barW, (r.avg / 100) * barW)), 9).fill("#10b981");
        doc.font(FB).fontSize(10).fillColor(NAVY).text(clean(`${r.avg}`), barX + barW + 8, y, { width: 44 });
        doc.y = y + 20;
      }
      doc.font(F).fontSize(8.5).fillColor(MUTED).text(clean("Scores are advisory only — a human reviewer must approve or correct results before any recruitment decision."), ML, doc.y + 2);
      doc.moveDown(0.3);
    }

    // ---------- Summary ----------
    const summary = it.report?.summary && !String(it.report.summary).includes("being generated") ? it.report.summary : null;
    if (summary) {
      sectionTitle("Summary");
      const h = heightOf(String(summary), CW - 20) + 16;
      ensureSpace(h + 4);
      const y = doc.y;
      doc.rect(ML, y, CW, h).fill("#f8fafc").strokeColor(BORDER).lineWidth(0.8).stroke();
      doc.font(F).fontSize(10).fillColor(INK).text(clean(String(summary)), ML + 10, y + 8, { width: CW - 20 });
      doc.y = y + h;
    }

    // ---------- Strengths / Improvements boxes ----------
    const strengths = parseJsonArray(it.report?.strengths || it.strengths);
    const improvements = parseJsonArray(it.report?.improvements || it.improvements);
    if (strengths.length || improvements.length) {
      sectionTitle("Strengths & Areas for Improvement");
      const colW = (CW - 12) / 2;
      const boxH = (items: string[]) => {
        let h = 22;
        for (const s of items.length ? items : ["—"]) h += heightOf(`•  ${s}`, colW - 24, F, 9.5) + 3;
        return h + 10;
      };
      const hL = boxH(strengths);
      const hR = boxH(improvements);
      const hBox = Math.max(hL, hR);
      ensureSpace(hBox + 4);
      const y0 = doc.y;
      const drawBox = (x: number, title: string, items: string[], fill: string, titleColor: string) => {
        doc.rect(x, y0, colW, hBox).fill(fill).strokeColor(BORDER).lineWidth(0.8).stroke();
        doc.font(FB).fontSize(10.5).fillColor(titleColor).text(clean(title), x + 10, y0 + 8, { width: colW - 20 });
        let yy = y0 + 30;
        for (const s of items.length ? items : ["—"]) {
          const hh = heightOf(`•  ${s}`, colW - 24, F, 9.5);
          doc.font(F).fontSize(9.5).fillColor(INK).text(clean(`•  ${s}`), x + 12, yy, { width: colW - 24 });
          yy += hh + 3;
        }
      };
      if (strengths.length) drawBox(ML, "Areas of Strength", strengths, "#ecfdf5", "#065f46");
      if (improvements.length) drawBox(ML + colW + 12, "Areas Requiring Improvement", improvements, "#fffbeb", "#92400e");
      doc.y = y0 + hBox;
    }

    // ---------- Questions, Answers & Evaluation ----------
    sectionTitle("Questions, Answers & Evaluation");
    const respByOrder = new Map<number, any>((it.responses || []).map((r: any) => [r.order, r] as [number, any]));
    const evalByResp = new Map<string, any>((it.evaluations || []).filter((e: any) => e.responseId).map((e: any) => [e.responseId, e] as [string, any]));
    (it.questions || []).forEach((q: any, idx: number) => {
      const resp = respByOrder.get(idx + 1);
      const ev = resp ? evalByResp.get(resp.id) : null;
      const qTitle = `Q${idx + 1}. ${q.text}`;
      const answerText = resp?.answerText || "—";
      const evalBits: string[] = [];
      if (ev?.explanation) evalBits.push(String(ev.explanation));
      if (ev?.suggestion) evalBits.push(`Suggestion: ${ev.suggestion}`);
      if (ev?.reviewerComment) evalBits.push(`Reviewer: ${ev.reviewerComment}`);
      const evalText = evalBits.join("  ");
      const scoreStr = ev?.score !== null && ev?.score !== undefined ? `   ·   Score: ${ev.score}/100` : "";
      const headH = heightOf(qTitle + scoreStr, CW - 20, FB, 10.5) + 14;
      const bodyH = heightOf(`Answer: ${answerText}`, CW - 20, F, 10) + (evalText ? heightOf(evalText, CW - 20, F, 9) + 4 : 0) + 16;
      const cardH = headH + bodyH;
      ensureSpace(cardH + 8);
      const y = doc.y;
      // Card border + header strip (stroke first: fill() consumes the path in pdfkit)
      doc.rect(ML, y, CW, cardH).strokeColor(BORDER).lineWidth(0.9).stroke();
      doc.rect(ML, y, CW, headH).fill(NAVY2);
      doc.font(FB).fontSize(10.5).fillColor("#ffffff").text(clean(qTitle + scoreStr), ML + 10, y + 7, { width: CW - 20 });
      let yy = y + headH + 8;
      doc.font(F).fontSize(10).fillColor(INK).text(clean(`Answer: ${answerText}`), ML + 10, yy, { width: CW - 20 });
      yy = doc.y + 2;
      if (evalText) {
        doc.font(F).fontSize(9).fillColor(MUTED).text(clean(evalText), ML + 10, yy, { width: CW - 20 });
      }
      // Redraw card sides/bottom (header strip fill covered the top edge)
      doc.strokeColor(BORDER).lineWidth(0.9)
        .moveTo(ML, y).lineTo(ML, y + cardH)
        .moveTo(ML + CW, y).lineTo(ML + CW, y + cardH)
        .moveTo(ML, y + cardH).lineTo(ML + CW, y + cardH)
        .stroke();
      doc.y = y + cardH + 10;
    });

    // ---------- Human review ----------
    sectionTitle("Human Review");
    line("Reviewer Comments", it.staffRemarks);
    line("Final Review Status", `${pretty(it.status)}${it.result ? ` · ${pretty(it.result)}` : ""}`);

    doc.moveDown(1.1);
    doc.strokeColor(NAVY).lineWidth(1.4).moveTo(ML, doc.y).lineTo(PW - ML, doc.y).stroke();
    doc.moveDown(0.45);
    doc.font(F).fontSize(8.5).fillColor(MUTED).text(clean("Generated by FCAI for First Class Employment (Private) Limited. This AI-generated evaluation is advisory only and must not be used as the sole basis for recruitment or visa decisions. Applicant personal data in this report is confidential."));

    // (Footers are drawn per-page via the pageAdded handler above.)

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
