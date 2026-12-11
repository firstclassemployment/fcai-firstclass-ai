import { prisma } from "@/lib/prisma";
import { ok, fail, handleError, jsonBody, guard } from "@/lib/api";
import { audit } from "@/lib/auth";
import { rotateInterviewLink, buildInviteMessage, inviteEmailHtml, sendInviteEmail, sendSmsDialog, sendSmsEsmsLk, normalizePhoneIntl, maskPhone } from "@/lib/services/invite";

/**
 * Send (or prepare) an interview invitation by email / WhatsApp (wa.me, no API) / SMS.
 * IMPORTANT: every call rotates the secure link first (previous link stops working).
 * SMS credentials in the body are used for that single provider request only —
 * never stored, never logged, never included in audit details.
 */
export async function POST(req: Request, ctx: { params: { id: string } }) {
  try {
    const u = await guard("interviews:manage");
    const b = await jsonBody(req);
    const channel = String(b.channel || "email");
    if (!["email", "whatsapp", "sms"].includes(channel)) return fail("channel must be email, whatsapp or sms", 400);

    const interview = await prisma.interview.findFirst({
      where: { OR: [{ id: ctx.params.id }, { reference: ctx.params.id }] },
      include: { applicant: true, employer: true, country: true, job: true },
    });
    if (!interview) return fail("Interview not found", 404);
    if (["COMPLETED", "REVIEWED", "CANCELLED"].includes(interview.status)) {
      return fail("This interview is closed/cancelled — a new invitation link cannot be issued for it.", 400);
    }

    const { reference, link } = await rotateInterviewLink(interview.id);
    const rawMessage = String(b.message || "").trim();
    const message = rawMessage
      ? rawMessage.split("{link}").join(link).split("{reference}").join(reference)
      : buildInviteMessage({
      applicantName: interview.applicant.fullName,
      reference,
      link,
      jobTitle: interview.job?.title || interview.occupationName,
      employerName: interview.employer?.companyName,
      countryName: interview.country?.name,
    });
    const subject = `Your FCAI interview invitation (${reference}) — First Class Employment`;

    if (channel === "email") {
      const to = String(b.to || interview.applicant.email || "").trim();
      if (!to) {
        await audit(u.id, "INVITE_EMAIL_NO_ADDRESS", "Interview", interview.id, reference);
        return ok({ channel, sent: false, configured: false, link, reference, message, error: "Applicant has no email address on record. Add one to the applicant profile, or copy the message/link below to send manually." });
      }
      const emailResult = await sendInviteEmail({ to, subject, text: message, html: inviteEmailHtml(message) });
      await audit(u.id, emailResult.sent ? "INVITE_EMAIL_SENT" : "INVITE_EMAIL_FAILED", "Interview", interview.id, `${reference} to ${maskPhone(to)}`);
      return ok({ channel, sent: emailResult.sent, configured: emailResult.configured, resultMessage: emailResult.message, link, reference, message, to });
    }

    if (channel === "whatsapp") {
      const phoneRaw = String(b.phone || interview.applicant.telephone || "").trim();
      const phone = normalizePhoneIntl(phoneRaw);
      if (!phone || phone.length < 9) {
        return ok({ channel, sent: false, link, reference, message, error: "No usable phone number — add the applicant's WhatsApp number to their profile, or copy the message below." });
      }
      // Always append the open-in-browser guidance for WhatsApp sends (even with a custom
      // template): tapping the link inside WhatsApp's in-app browser blocks camera/mic/voice
      // on iPhone, so applicants must continue in Chrome/Safari (portal also offers a 1-tap escape).
      const waGuidance = "📱 Please open the link above in your phone browser (Chrome on Android / Safari on iPhone) — not inside WhatsApp — and allow Camera & Microphone. Test Sarah's voice before you begin.";
      const waMessage = message.includes("Chrome") ? message : `${message}\n\n${waGuidance}`;
      const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(waMessage)}`;
      await audit(u.id, "INVITE_WHATSAPP_PREPARED", "Interview", interview.id, `${reference} to ${maskPhone(phone)}`);
      return ok({ channel, sent: false, prepared: true, waUrl, link, reference, message: waMessage, phone });
    }

    // channel === "sms"
    const provider = String(b.provider || "dialog"); // "dialog" | "esmslk"
    const phone = String(b.phone || interview.applicant.telephone || "").trim();
    if (!phone) return fail("A phone number is required for SMS (add it to the applicant profile or type it in the dialog).", 400);
    let result: { sent: boolean; message: string; campaignId?: string };
    if (provider === "esmslk") {
      const token = String(b.apiToken || b.password || "").trim();
      if (!token) return fail("Enter your e-SMS.lk API token in the SMS dialog.", 400);
      result = await sendSmsEsmsLk({ token, phone, message, senderId: String(b.senderId || ""), baseUrl: b.gatewayUrl ? String(b.gatewayUrl) : undefined });
    } else {
      const username = String(b.username || process.env.DIALOG_ESMS_USERNAME || "").trim();
      const password = String(b.password || process.env.DIALOG_ESMS_PASSWORD || "");
      if (!username || !password) return fail("Enter your Dialog eSMS API username and password in the SMS dialog (or configure DIALOG_ESMS_USERNAME/PASSWORD on the server).", 400);
      result = await sendSmsDialog({ username, password, phone, message, sourceAddress: b.sourceAddress ? String(b.sourceAddress) : undefined, baseUrl: b.gatewayUrl ? String(b.gatewayUrl) : undefined, paymentMethod: b.paymentMethod === 4 ? 4 : 0 });
    }
    await audit(u.id, result.sent ? "INVITE_SMS_SENT" : "INVITE_SMS_FAILED", "Interview", interview.id, `${reference} via ${provider} to ${maskPhone(phone)}${result.campaignId ? ` campaign ${result.campaignId}` : ""}${(result as any).transactionId ? ` txn ${(result as any).transactionId}` : ""}`);
    return ok({ channel, provider, sent: result.sent, campaignId: result.campaignId, transactionId: (result as any).transactionId, resultMessage: result.message, link, reference, message, phone: maskPhone(phone) });
  } catch (e) { return handleError(e); }
}
