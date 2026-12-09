
import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { aiChat } from "@/lib/ai/provider";
/** AI-draft questions: saved as UNAPPROVED (isApproved=false) until a human approves them. */
export async function POST(req: Request) {
  try {
    const u = await guard("questions:manage"); const b = await jsonBody(req);
    const occupation = b.occupationId ? await prisma.occupation.findUnique({ where: { id: String(b.occupationId) } }) : null;
    const country = b.countryId ? await prisma.country.findUnique({ where: { id: String(b.countryId) } }) : null;
    const topic = String(b.topic || occupation?.name || "general employment");
    const prompt = `Draft 5 mock-interview questions for a "${topic}" applicant${country ? ` going to ${country.name}` : ""}, type ${b.interviewType || "EMBASSY_MOCK"}, difficulty ${b.difficulty || "MEDIUM.properties"}. For each give: question, expectedAnswer, keyPoints (array). Return ONLY JSON array. Never invent visa rules.`;
    const r = await aiChat([{ role: "system", content: "You draft interview questions for staff review. Output JSON only." }, { role: "user", content: prompt }]);
    const m = r.text.match(/\[[\s\S]*\]/);
    let drafts: any[] = [];
    if (m) { try { drafts = JSON.parse(m[0]); } catch { drafts = []; } }
    if (!drafts.length) {
      drafts = [{ question: `What experience do you have as a ${topic}, and how does it relate to this job?`, expectedAnswer: "Relevant truthful experience with specific duties and skills.", keyPoints: ["relevant experience", "specific duties", "skills gained"] }];
    }
    const created = [];
    for (const d of drafts.slice(0, 8)) {
      created.push(await prisma.question.create({ data: {
        text: String(d.question || d.text || ""), category: String(b.category || "AI_DRAFT"), occupationId: b.occupationId || undefined, countryId: b.countryId || undefined,
        employerId: b.employerId || undefined, visaCategoryId: b.visaCategoryId || undefined, interviewType: String(b.interviewType || "EMBASSY_MOCK"),
        difficulty: String(b.difficulty || "MEDIUM"), expectedAnswer: String(d.expectedAnswer || ""), evaluationCriteria: "Draft pending human approval.",
        source: "AI_GENERATED", isApproved: false, isActive: true,
      } }));
      const q = created[created.length - 1];
      if (q && d.expectedAnswer) await prisma.approvedAnswer.create({ data: { questionId: q.id, mainAnswer: String(d.expectedAnswer), keyPoints: JSON.stringify(Array.isArray(d.keyPoints) ? d.keyPoints.map(String) : []), version: 1 } });
    }
    await audit(u.id, "AI_GENERATE_QUESTIONS", "Question", undefined, `${created.length} drafts (${r.engine})`);
    return ok({ engine: r.engine, drafts: created, note: "AI-generated drafts are saved UNAPPROVED and will not be used in interviews until staff approve them." }, 201);
  } catch (e) { return handleError(e); }
}
