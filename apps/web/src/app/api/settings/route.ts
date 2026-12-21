
import { prisma } from "@/lib/prisma";
import { ok, handleError, jsonBody, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { aiHealth } from "@/lib/ai/provider";
export async function GET() {
  try {
    await guard("dashboard:view");
    const rows = await prisma.systemSetting.findMany({ orderBy: { key: "asc" } });
    const settings: Record<string, unknown> = {};
    let storedDialog: any = null;
    for (const r of rows) {
      // Server-side secrets / runtime state must never be returned to the browser.
      if (r.key === "dialogEsmsCreds" || r.key === "wordpressApiKey" || r.key.startsWith("otp:") || r.key.startsWith("livecall:") || r.key.startsWith("watch:")) {
        if (r.key === "dialogEsmsCreds") { try { storedDialog = JSON.parse(r.value); } catch { /* ignore */ } }
        continue;
      }
      try { settings[r.key] = JSON.parse(r.value); } catch { settings[r.key] = r.value; }
    }
    const apis = await prisma.apiConfiguration.findMany({ orderBy: { provider: "asc" } });
    return ok({ settings, apiConfigurations: apis, aiHealth: await aiHealth(),
      envFlags: {
        AI_PROVIDER: process.env.AI_PROVIDER || "ollama", OLLAMA_MODEL: process.env.OLLAMA_MODEL || "qwen2.5-coder:7b",
        OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL || "http://localhost:11434",
        ANTHROPIC_MODEL: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5",
        hasAnthropicKey: !!process.env.ANTHROPIC_API_KEY, hasWordpressKey: !!process.env.WORDPRESS_API_KEY,
        hasSmtp: !!process.env.SMTP_HOST, SMTP_HOST: process.env.SMTP_HOST || "", SMTP_PORT: process.env.SMTP_PORT || "", SMTP_USERNAME: process.env.SMTP_USERNAME || "", SMTP_FROM: process.env.SMTP_FROM || "", hasSmtpPassword: !!process.env.SMTP_PASSWORD,
        dialogEsmsUsername: storedDialog?.username || process.env.DIALOG_ESMS_USERNAME || "", dialogEsmsMasks: [storedDialog?.mask, process.env.DIALOG_ESMS_MASK, process.env.DIALOG_ESMS_MASK2].filter(Boolean), hasDialogEsmsPassword: !!(storedDialog?.password || process.env.DIALOG_ESMS_PASSWORD), hasStoredDialogEsms: !!storedDialog?.password,
        APP_URL: process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "",
        INTERVIEW_LINK_BASE: process.env.INTERVIEW_LINK_BASE || "",
      } });
  } catch (e) { return handleError(e); }
}
export async function PUT(req: Request) {
  try {
    const u = await guard("settings:manage"); const b = await jsonBody(req);
    const entries: [string, unknown][] = [];
    if (b.scoringWeights) entries.push(["scoringWeights", b.scoringWeights]);
    if (b.sarah) entries.push(["sarah", b.sarah]);
    if (b.interview) entries.push(["interview", b.interview]);
    if (b.branding) entries.push(["branding", b.branding]);
    if (b.wordPressApiKey) entries.push(["wordpressApiKey", String(b.wordPressApiKey)]); // stored server-side only, never returned unmasked by GET above (not included)
    for (const [key, value] of entries) await prisma.systemSetting.upsert({ where: { key }, update: { value: JSON.stringify(value) }, create: { key, value: JSON.stringify(value) } });
    await audit(u.id, "UPDATE_SETTINGS", "SystemSetting", undefined, entries.map(e => e[0]).join(","));
    return ok({ updated: entries.map(e => e[0]) });
  } catch (e) { return handleError(e); }
}
