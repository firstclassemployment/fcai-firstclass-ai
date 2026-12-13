import { ok, fail, handleError, jsonBody } from "@/lib/api";
import { audit } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeMobile9, findUserByMobile9, formatMobile9, getUserMobile9 } from "@/lib/services/staff-mobile";
import { createOtp, getOtpRecord, otpCooldownRemaining } from "@/lib/services/otp";
import { sendSmsDialog, sendInviteEmail, inviteEmailHtml } from "@/lib/services/invite";

const GENERIC = "If this mobile number is registered, a 6-digit login code has been sent.";

/**
 * Request a 6-digit login OTP for a registered staff mobile number.
 * Delivery: SMS via Dialog eSMS (mask: FIRST CLASS / DIALOG_ESMS_MASK env) or
 * email to the address registered on the staff account (sent from the
 * configured company mailbox, SMTP_FROM). Responses are generic for unknown
 * numbers so the endpoint cannot be used to enumerate staff mobiles.
 * Set OTP_DEBUG_RETURN=1 on a dev server only to include the code in the
 * response for automated tests (never set in production).
 */
export async function POST(req: Request) {
  try {
    const b = await jsonBody(req);
    const channel: "sms" | "email" = b.channel === "email" ? "email" : "sms";
    // Identifier: SMS mode uses the registered mobile number; Email mode uses the
    // registered email address (both resolve to the same staff account).
    const emailInput = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
    const nine = normalizeMobile9(b.mobile ?? b.phone ?? "");
    if (channel === "email" && emailInput) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput)) return fail("Enter a valid email address.", 400);
    } else if (!nine) {
      return fail(channel === "email" ? "Enter your registered email address or mobile number." : "Enter a valid Sri Lankan mobile number (e.g. 0771234567).", 400);
    }

    const user = emailInput
      ? await prisma.user.findUnique({ where: { email: emailInput }, include: { role: true } })
      : await findUserByMobile9(nine || "");
    if (!user || !user.isActive) {
      return ok({ sent: true, channel, message: GENERIC });
    }

    const existing = await getOtpRecord(user.id);
    const cooldown = otpCooldownRemaining(existing);
    if (cooldown > 0) {
      return fail(`Please wait ${cooldown} seconds before requesting another code.`, 429);
    }

    const otp = await createOtp(user.id, channel);
    const debug = process.env.OTP_DEBUG_RETURN === "1" ? { devOtp: otp } : {};

    if (channel === "sms") {
      const userNine = nine || await getUserMobile9(user.id).catch(() => null);
      const result = await sendSmsDialog({
        phone: formatMobile9(userNine) || userNine || "",
        message: `Your FCAI login code is ${otp}. It expires in 10 minutes. Do not share this code. — First Class Employment`,
        sourceAddress: process.env.DIALOG_ESMS_MASK || "FIRST CLASS",
      });
      await audit(user.id, "OTP_REQUEST_SMS", "User", user.id, result.sent ? "sent" : "failed");
      if (!result.sent) {
        return ok({ sent: false, channel, message: `Could not send the SMS code: ${result.message}`, ...debug });
      }
      return ok({ sent: true, channel, message: "A 6-digit code has been sent by SMS to your registered mobile number.", ...debug });
    }

    const text = `Hello ${user.fullName},\n\nYour FCAI login code is ${otp}. It expires in 10 minutes. Do not share this code with anyone.\n\nIf you did not request this code, please ignore this email and contact your administrator.\n\n— First Class Employment (Private) Limited · FCAI – First Class AI`;
    const result = await sendInviteEmail({
      to: user.email,
      subject: "Your FCAI login code (expires in 10 minutes)",
      text,
      html: inviteEmailHtml(text),
    });
    await audit(user.id, "OTP_REQUEST_EMAIL", "User", user.id, result.sent ? "sent" : "failed");
    if (!result.sent) {
      return ok({ sent: false, channel, message: `Could not send the email code: ${result.message}`, ...debug });
    }
    return ok({ sent: true, channel, message: "A 6-digit code has been sent to the email address registered on your staff account.", ...debug });
  } catch (e) { return handleError(e); }
}
