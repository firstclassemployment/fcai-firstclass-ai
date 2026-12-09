
import { ok, handleError } from "@/lib/api";
import { aiHealth } from "@/lib/ai/provider";
// Always dynamic: health must reflect runtime provider state, not build-time state.
export const dynamic = "force-dynamic";
export async function GET() { try { return ok(await aiHealth()); } catch (e) { return handleError(e); } }
