
import { ok, handleError } from "@/lib/api";
import { aiHealth } from "@/lib/ai/provider";
export async function GET() { try { return ok(await aiHealth()); } catch (e) { return handleError(e); } }
