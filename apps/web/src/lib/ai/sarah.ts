import { aiChat } from "./provider";

export const SARAH_DEFAULTS = {
  greeting:
    "Good morning. Welcome to your interview session. My name is Sarah. I will be conducting your mock interview today. Please make sure that your microphone and camera are working properly. Are you ready to begin?",
  introduction: "Please introduce yourself and briefly explain your professional background and work experience.",
  closing:
    "Thank you for participating in this interview. Your responses have been recorded for evaluation. We appreciate your time. Have a nice day.",
  repeatPhrase: "Of course. Let me repeat the question for you.",
  clarifyPhrase: "Thank you. To help me understand better, could you please give a little more detail on that?",
};

export interface SarahContext {
  applicantName: string;
  occupation?: string | null;
  jobTitle?: string | null;
  employerName?: string | null;
  countryName?: string | null;
  visaName?: string | null;
  language?: string;
  interviewType?: string;
  practiceMode?: boolean;
}

/**
 * Sarah's conversational turn. The interview engine itself is deterministic about WHICH question
 * comes next (question bank order); Sarah (LLM when available) only phrases acknowledgements and
 * follow-up prompts, so flow/repeat handling stays reliable offline. Approved answers are NEVER revealed.
 */
export async function sarahAcknowledge(ctx: SarahContext, lastQuestion: string, lastAnswer: string, nextQuestion: string): Promise<{ text: string; engine: string }> {
  if (/^\s*(repeat|again|please repeat|i didn.?t hear|can you repeat)/i.test(lastAnswer)) {
    return { text: `${SARAH_DEFAULTS.repeatPhrase} ${lastQuestion}`, engine: "sarah-rule" };
  }
  const short = lastAnswer.trim().split(/\s+/).filter(Boolean).length < 6;
  try {
    // Ask the LLM ONLY for a brief acknowledgement. The deterministic question-bank
    // question is always appended verbatim afterwards, so flow can never drift or duplicate.
    const r = await aiChat([
      { role: "system", content: `You are Sarah, a professional female embassy/employment mock interviewer for First Class Employment, Sri Lanka. Reply with ONLY a brief acknowledgement of the applicant's last answer — maximum 18 words, one or two short sentences. Do NOT ask any question. Do NOT repeat any question. Never reveal approved answers. Respond in ${ctx.language || "English"}.` },
      { role: "user", content: `Previous question: ${lastQuestion}\nApplicant answer: ${lastAnswer}\n${short ? "The answer was very short; your acknowledgement should politely invite a little more detail without asking a new question yourself.\n" : ""}Write only the brief acknowledgement now:` },
    ], { timeoutMs: 30000, numPredict: 120, temperature: 0.5 });
    if (r.engine === "mock-heuristic") {
      return { text: `${short ? SARAH_DEFAULTS.clarifyPhrase + " " : "Thank you for that answer. "}${nextQuestion}`, engine: r.engine };
    }
    // Strip any question the model may have added anyway, then append the bank question exactly once.
    let ack = r.text.trim().split("?")[0].trim();
    if (!ack) ack = "Thank you for that answer.";
    if (!/[.!]$/.test(ack)) ack += ".";
    return { text: `${ack} ${nextQuestion}`, engine: r.engine };
  } catch {
    return { text: `${short ? SARAH_DEFAULTS.clarifyPhrase + " " : "Thank you for that answer. "}${nextQuestion}`, engine: "sarah-rule" };
  }
}

export function sarahGreeting(ctx: SarahContext): string {
  const name = ctx.applicantName?.split(" ")[0] || "";
  return `${SARAH_DEFAULTS.greeting}${name ? ` Hello, ${name}.` : ""}`;
}
