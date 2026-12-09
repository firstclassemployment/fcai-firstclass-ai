// Provider-independent AI reasoning layer.
// Providers: ollama (local, e.g. qwen2.5-coder:7b) | anthropic | mock (offline heuristic, dev only).
// Speech-to-text / text-to-speech are separate browser-native + pluggable layers (see voice.ts notes
// in the applicant portal). Ollama does NOT provide voice; it only does reasoning.
export interface ChatMessage { role: "system" | "user" | "assistant"; content: string }
export interface AiResult { text: string; engine: string }

export function aiProviderName(): string {
  return (process.env.AI_PROVIDER || "ollama").toLowerCase();
}

export interface ChatOpts { timeoutMs?: number; numPredict?: number; temperature?: number }
async function ollamaChat(messages: ChatMessage[], opts: ChatOpts = {}): Promise<AiResult> {
  const base = (process.env.OLLAMA_BASE_URL || "http://localhost:11434").replace(/\/$/, "");
  const model = process.env.OLLAMA_MODEL || "qwen2.5-coder:7b";
  const res = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages, stream: false, keep_alive: "30m", options: { temperature: opts.temperature ?? 0.4, num_predict: opts.numPredict || 700 } }),
    signal: AbortSignal.timeout(opts.timeoutMs || 60000),
  });
  if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
  const j: any = await res.json();
  return { text: String(j?.message?.content || "").trim(), engine: `ollama:${model}` };
}

async function anthropicChat(messages: ChatMessage[], opts: ChatOpts = {}): Promise<AiResult> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY not configured");
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5";
  const system = messages.filter(m => m.role === "system").map(m => m.content).join("\n");
  const rest = messages.filter(m => m.role !== "system").map(m => ({ role: m.role, content: m.content }));
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: opts.numPredict || 900, system, messages: rest }),
    signal: AbortSignal.timeout(opts.timeoutMs || 60000),
  });
  if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
  const j: any = await res.json();
  const text = (j?.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("").trim();
  return { text, engine: `anthropic:${model}` };
}

/** Mock provider: deterministic interviewer fallback so the system always runs offline. */
export function mockChat(messages: ChatMessage[]): AiResult {
  const lastUser = [...messages].reverse().find(m => m.role === "user")?.content || "";
  // Intent handling for Sarah's conversational flow when no LLM is available.
  if (/repeat|again|didn.?t hear|please repeat/i.test(lastUser)) {
    return { text: "Of course, let me repeat the question. Please take your time and answer when you are ready.", engine: "mock-heuristic" };
  }
  return { text: "Thank you for that answer. I have noted it carefully. Let us continue with the next question.", engine: "mock-heuristic" };
}

export async function aiChat(messages: ChatMessage[], opts: ChatOpts = {}): Promise<AiResult> {
  const provider = aiProviderName();
  try {
    if (provider === "anthropic") return await anthropicChat(messages, opts);
    if (provider === "ollama") return await ollamaChat(messages, opts);
    return mockChat(messages);
  } catch (e) {
    console.warn(`[ai] ${provider} unavailable, falling back to mock-heuristic:`, e instanceof Error ? e.message : e);
    return mockChat(messages);
  }
}

export async function aiHealth(): Promise<Record<string, unknown>> {
  const provider = aiProviderName();
  if (provider === "ollama") {
    try {
      const base = (process.env.OLLAMA_BASE_URL || "http://localhost:11434").replace(/\/$/, "");
      const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(4000) });
      const j: any = res.ok ? await res.json() : {};
      const models = (j?.models || []).map((m: any) => m.name);
      return { provider, ok: res.ok, models, configuredModel: process.env.OLLAMA_MODEL || "qwen2.5-coder:7b" };
    } catch (e: any) { return { provider, ok: false, error: String(e?.message || e) }; }
  }
  if (provider === "anthropic") return { provider, ok: !!process.env.ANTHROPIC_API_KEY, configuredModel: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5" };
  return { provider, ok: true, note: "Offline heuristic engine (development). Configure Ollama or Anthropic for semantic AI." };
}
