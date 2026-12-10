import { aiChat } from "./provider";

export interface EvaluationWeights { relevance: number; accuracy: number; completeness: number; professionalKnowledge: number; communication: number; consistency: number }
export const DEFAULT_WEIGHTS: EvaluationWeights = { relevance: 20, accuracy: 25, completeness: 15, professionalKnowledge: 15, communication: 15, consistency: 10 };

export interface AnswerEvaluation {
  relevance: number; accuracy: number; completeness: number; professionalKnowledge: number; communication: number; consistency: number;
  score: number; // 0-100 weighted
  expectedPoints: string[]; positiveObservations: string[]; missingInfo: string[]; incorrectInfo: string[];
  explanation: string; suggestion: string; engine: string;
}

/** Extract the first balanced {...} JSON object from LLM output (coder models often add prose). */
export function extractJsonObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  return null;
}

const STOP = new Set("the a an and or of to in is are was were be been being i you he she we they my your his her our their this that with for on at by from as it its have has had will would do does did can could should may might please thank".split(" "));
// Small synonym groups so the offline heuristic credits meaning-equivalent words
// (full semantic judgement is done by the LLM when a provider is configured).
const SYNONYMS: Record<string, string[]> = {
  occupation: ["electrician","welder","fitter","chef","nurse","caregiver","driver","worker","technician","engineer","job","profession","trade","role"],
  name: ["called","named","am"],
  experience: ["worked","working","years","experience"],
  employer: ["company","hotel","factory","worked","working"],
  duties: ["work","tasks","responsibilities","install","maintain","repair"],
  skills: ["skill","experience","trained","can"],
  salary: ["pay","wage","earn","payment"],
  accommodation: ["live","living","housing","residence","stay"],
  safety: ["safe","ppe","protective","helmet","gloves"],
};
function expandTokens(s: Set<string>): Set<string> {
  const out = new Set(s);
  for (const [k, syns] of Object.entries(SYNONYMS)) if (s.has(k)) syns.forEach(x => out.add(x));
  return out;
}
export function tokens(s: string): Set<string> {
  return new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)));
}
function overlap(a: Set<string>, b: Set<string>): number {
  if (!b.size) return 0; let hit = 0; b.forEach(t => { if (a.has(t)) hit++; }); return hit / b.size;
}

/** Local semantic-ish fallback: compares meaning-bearing tokens against approved-answer key points. */
export function evaluateAnswerHeuristic(opts: { question: string; answer: string; expectedAnswer?: string | null; keyPoints: string[]; weights?: EvaluationWeights }): AnswerEvaluation {
  return heuristic(opts.question, opts.answer, opts.keyPoints, opts.expectedAnswer || "", opts.weights || DEFAULT_WEIGHTS);
}
function heuristic(
  question: string, answer: string, keyPoints: string[], expected: string, weights: EvaluationWeights
): AnswerEvaluation {
  const a = expandTokens(tokens(answer));
  const pointsText = keyPoints.join(" ") + " " + expected;
  const coverage = overlap(a, tokens(pointsText));
  const words = answer.trim().split(/\s+/).filter(Boolean).length;
  const tooShort = words < 8, veryShort = words < 3;
  const completeness = keyPoints.length ? Math.round(Math.min(100, coverage * 140 + (words >= 25 ? 15 : 0))) : Math.min(90, words * 3 + 30);
  const accuracy = Math.max(10, Math.round(completeness * 0.9 + (tooShort ? -15 : 8)));
  const relevance = veryShort ? 15 : Math.round(Math.min(100, 55 + coverage * 60 + (words > 20 ? 10 : 0)));
  const communication = Math.round(Math.min(100, Math.max(20, words * 2.2 + (/\b(because|however|also|first|finally)\b/i.test(answer) ? 12 : 0))));
  const professionalKnowledge = Math.round(Math.min(100, 35 + coverage * 75));
  const consistency = 75;
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const score = clamp(
    (clamp(relevance) * weights.relevance + clamp(accuracy) * weights.accuracy + clamp(completeness) * weights.completeness +
      clamp(professionalKnowledge) * weights.professionalKnowledge + clamp(communication) * weights.communication + clamp(consistency) * weights.consistency) / 100
  );
  const missing = keyPoints.filter(p => overlap(a, tokens(p)) < 0.34).slice(0, 5);
  return {
    relevance: clamp(relevance), accuracy: clamp(accuracy), completeness: clamp(completeness),
    professionalKnowledge: clamp(professionalKnowledge), communication: clamp(communication), consistency,
    score,
    expectedPoints: keyPoints.length ? keyPoints : (expected ? [expected.slice(0, 240)] : []),
    positiveObservations: words >= 20 ? ["Answer provided in a complete sentence form.", coverage > 0.25 ? "Response addresses expected answer points." : "Applicant attempted to answer the question directly."] : ["Applicant responded to the question."],
    missingInfo: missing.length ? missing : (words < 20 ? ["A fuller answer with specific detail (names, numbers, examples) would strengthen this response."] : []),
    incorrectInfo: [],
    explanation: `Heuristic semantic evaluation (offline engine): compared the meaning of the response against approved answer points. Score ${score}/100. Treat as advisory — human review required.`,
    suggestion: missing.length ? `Try to include: ${missing[0]}. Give a specific, truthful example from your experience.` : "Add a concrete example from your own experience and mention safety/quality points where relevant.",
    engine: "mock-heuristic",
  };
}

/**
 * Semantic evaluation: LLM (Ollama/Anthropic) judged against approved answers when available,
 * with the local heuristic as guaranteed fallback. AI output is ADVISORY only.
 */
export async function evaluateAnswer(opts: {
  question: string; answer: string; expectedAnswer?: string | null; keyPoints: string[];
  incorrectInfo?: string | null; jobTitle?: string | null; visaName?: string | null; countryName?: string | null;
  weights?: EvaluationWeights;
}): Promise<AnswerEvaluation> {
  const weights = opts.weights || DEFAULT_WEIGHTS;
  const prompt = `Evaluate this interview answer by MEANING vs the approved points (exact wording not required).
Q: ${opts.question}
Answer: ${opts.answer}
Approved: ${(opts.expectedAnswer || "").slice(0, 500)}
Key points: ${opts.keyPoints.join("; ").slice(0, 400)}
Flag as incorrect if present: ${(opts.incorrectInfo || "").slice(0, 200)}
Return ONLY JSON: {"relevance":0-100,"accuracy":0-100,"completeness":0-100,"professionalKnowledge":0-100,"communication":0-100,"consistency":0-100,"expectedPoints":["max 4 short"],"positiveObservations":["max 3, max 12 words each"],"missingInfo":["max 4, max 12 words each"],"incorrectInfo":["max 3"],"explanation":"max 30 words","suggestion":"max 25 words"}`;
  try {
    // Local 7B models can need 45-60s for a structured evaluation on modest hardware;
    // the heuristic fallback below guarantees the interview never hangs indefinitely.
    const r = await aiChat([{ role: "system", content: "You are a strict but fair interview evaluator. Output JSON only, no prose." }, { role: "user", content: prompt }], { timeoutMs: 75000, numPredict: 450, temperature: 0.2 });
    const jsonText = extractJsonObject(r.text);
    if (!jsonText) throw new Error("no JSON");
    const j = JSON.parse(jsonText);
    const clamp = (n: any) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
    const ev = {
      relevance: clamp(j.relevance), accuracy: clamp(j.accuracy), completeness: clamp(j.completeness),
      professionalKnowledge: clamp(j.professionalKnowledge), communication: clamp(j.communication), consistency: clamp(j.consistency ?? 75),
      expectedPoints: Array.isArray(j.expectedPoints) ? j.expectedPoints.map(String) : opts.keyPoints,
      positiveObservations: Array.isArray(j.positiveObservations) ? j.positiveObservations.map(String) : [],
      missingInfo: Array.isArray(j.missingInfo) ? j.missingInfo.map(String) : [],
      incorrectInfo: Array.isArray(j.incorrectInfo) ? j.incorrectInfo.map(String) : [],
      explanation: String(j.explanation || ""), suggestion: String(j.suggestion || ""), engine: r.engine,
      score: 0,
    };
    ev.score = Math.round((ev.relevance * weights.relevance + ev.accuracy * weights.accuracy + ev.completeness * weights.completeness + ev.professionalKnowledge * weights.professionalKnowledge + ev.communication * weights.communication + ev.consistency * weights.consistency) / 100);
    return ev;
  } catch {
    return heuristic(opts.question, opts.answer, opts.keyPoints, opts.expectedAnswer || "", weights);
  }
}

export async function summariseInterview(opts: { applicantName: string; jobTitle?: string | null; items: { question: string; answer: string; score: number }[] }): Promise<{ summary: string; strengths: string[]; improvements: string[]; engine: string }> {
  const fallbackStrengths = opts.items.filter(i => i.score >= 70).slice(0, 4).map(i => `Strong response: "${i.question.slice(0, 80)}" (${i.score}/100)`);
  const fallbackImprovements = opts.items.filter(i => i.score < 55).slice(0, 4).map(i => `Needs development: "${i.question.slice(0, 80)}" (${i.score}/100)`);
  try {
    const transcript = opts.items.map((i,idx)=>`${idx+1}. Q: ${i.question}\n   A: ${i.answer}\n   Score: ${i.score}`).join("\n");
    const r = await aiChat([
      { role: "system", content: "Summarise a mock interview. Return ONLY JSON: {summary, strengths[], improvements[]}." },
      { role: "user", content: `Applicant ${opts.applicantName}, job ${opts.jobTitle||""}.\n${transcript}` },
    ], { timeoutMs: 60000, numPredict: 500, temperature: 0.3 });
    const jsonText = extractJsonObject(r.text);
    if (!jsonText) throw new Error("no JSON");
    const j = JSON.parse(jsonText);
    return { summary: String(j.summary||""), strengths: (j.strengths||fallbackStrengths).map(String), improvements: (j.improvements||fallbackImprovements).map(String), engine: r.engine };
  } catch {
    const avg = opts.items.length ? Math.round(opts.items.reduce((s,i)=>s+i.score,0)/opts.items.length) : 0;
    return { summary: `Mock interview completed for ${opts.applicantName}${opts.jobTitle ? ` (${opts.jobTitle})` : ""}. Average score ${avg}/100 across ${opts.items.length} evaluated answers. Advisory assessment only — human review required before any recruitment decision.`,
      strengths: fallbackStrengths.length ? fallbackStrengths : ["Completed all questions."], improvements: fallbackImprovements.length ? fallbackImprovements : ["Provide more detailed, specific examples."], engine: "mock-heuristic" };
  }
}
