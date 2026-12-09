import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { checkDialogTransaction } from "@/lib/services/invite";

/**
 * Dialog eSMS campaign-status check (Adeona doc §3.1.3):
 * POST {sendBase}/api/v2/sms/check-transaction {transaction_id} -> data["campaign status"].
 * Staff-only; username/password are supplied per request and never stored.
 * Login host esms.dialog.lk, send/status host e-sms.dialog.lk (handled in the service).
 */
export async function POST(req: Request) {
  try {
    const u = await guard("interviews:manage");
    const b = await jsonBody(req);
    const transactionId = String(b.transactionId || b.transaction_id || "").trim();
    if (!transactionId || !/^\d{1,18}$/.test(transactionId)) return fail("transactionId (1-18 digits, returned when the SMS was sent) is required.", 400);
    const username = String(b.username || process.env.DIALOG_ESMS_USERNAME || "").trim();
    const password = String(b.password || process.env.DIALOG_ESMS_PASSWORD || "");
    if (!username || !password) return fail("Enter your Dialog eSMS API username and password (or configure them on the server).", 400);
    const result = await checkDialogTransaction({ username, password, transactionId, baseUrl: b.gatewayUrl ? String(b.gatewayUrl) : undefined });
    await audit(u.id, "ESMS_CHECK_TRANSACTION", "SmsCampaign", transactionId, result.campaignStatus || result.message.slice(0, 120));
    return ok({ transactionId, ...result });
  } catch (e) { return handleError(e); }
}
