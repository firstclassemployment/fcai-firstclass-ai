import { prisma } from "@/lib/prisma";
import { maskPhone } from "@/lib/services/invite";

// Always dynamic: writes an audit row per callback; must never prerender at build.
export const dynamic = "force-dynamic";

/**
 * Dialog eSMS delivery reports (Adeona doc §3.1.4).
 * When an SMS send includes push_notification_url (set ESMS_DELIVERY_REPORT_URL in .env
 * to https://fcai.firstclassemployment.com/api/esms/delivery-report), Dialog eSMS calls this
 * endpoint as GET ?campaignId=<id>&msisdn=<mobile>&status=<1|2|3|4>:
 *   1 submitted to SMSC · 2 submission failed · 3 delivered · 4 delivery failed
 * Success emits both 1 and 3, order not guaranteed (idempotent by audit append).
 * Public by necessity (provider callback, no FCAI session): stores only campaign id,
 * masked number and status in the audit log; returns no sensitive data.
 */
const STATUS_TEXT: Record<string, string> = {
  "1": "submitted to SMSC",
  "2": "submission failed (invalid number or connectivity)",
  "3": "delivered",
  "4": "delivery failed",
};

async function handle(req: Request) {
  const url = new URL(req.url);
  let campaignId = url.searchParams.get("campaignId") || "";
  let msisdn = url.searchParams.get("msisdn") || "";
  let status = url.searchParams.get("status") || "";
  if (req.method === "POST") {
    try {
      const body: any = await req.json().catch(() => ({}));
      campaignId = campaignId || String(body.campaignId || "");
      msisdn = msisdn || String(body.msisdn || "");
      status = status || String(body.status || "");
    } catch { /* fall through with query params */ }
  }
  if (!campaignId && !status) {
    return Response.json({ success: false, error: "campaignId and status are required" }, { status: 400 });
  }
  try {
    await prisma.auditLog.create({
      data: {
        action: "ESMS_DELIVERY_REPORT",
        entity: "SmsCampaign",
        entityId: campaignId || undefined,
        details: `status=${status} (${STATUS_TEXT[status] || "unknown"}) msisdn=${maskPhone(msisdn)}`,
      },
    });
  } catch { /* callback must still acknowledge */ }
  return Response.json({ success: true, data: { campaignId, status, description: STATUS_TEXT[status] || "unknown" } });
}

export async function GET(req: Request) { return handle(req); }
export async function POST(req: Request) { return handle(req); }
