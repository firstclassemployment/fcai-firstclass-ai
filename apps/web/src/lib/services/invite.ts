import { prisma } from "../prisma";
import { sha256Hex } from "../auth";
import { randomToken } from "../interview-ref";

/**
 * Interview invitation delivery.
 * - Every send ROTATES the secure link first (old token stops working), because
 *   only the token hash is stored — the plaintext link can never be re-shown.
 * - Email: SMTP from env (SMTP_*). If not configured, returns the link/message
 *   for manual sending instead of failing.
 * - WhatsApp: NO API. Builds a wa.me deep link for staff to open/copy.
 * - SMS: Dialog eSMS (username/password -> login token -> POST /api/v2/sms)
 *   or e-SMS.lk v3 (Bearer token -> POST /api/v3/sms/send). Credentials supplied
 *   in the staff dialog are used for that single request only, never stored/logged.
 */

export function rotateLinkBase(reference: string): string {
  const base = (process.env.INTERVIEW_LINK_BASE || `${process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "https://fcai.firstclassemployment.com"}/ai-interview`).replace(/\/$/, "");
  return base;
}

export async function rotateInterviewLink(interviewId: string) {
  const interview = await prisma.interview.findUnique({ where: { id: interviewId } });
  if (!interview) throw new Error("Interview not found");
  const token = randomToken(24);
  const ttlHours = Number(process.env.INTERVIEW_TOKEN_TTL_HOURS || 72);
  await prisma.interview.update({
    where: { id: interviewId },
    data: {
      tokenHash: sha256Hex(token),
      tokenExpiresAt: new Date(Date.now() + ttlHours * 3600 * 1000),
      status: "LINK_GENERATED",
    },
  });
  return { reference: interview.reference, token, link: `${rotateLinkBase(interview.reference)}/${interview.reference}?token=${token}` };
}

export function buildInviteMessage(opts: { applicantName: string; reference: string; link: string; jobTitle?: string | null; employerName?: string | null; countryName?: string | null }) {
  const first = (opts.applicantName || "").split(" ")[0];
  const lines = [
    `Hello${first ? ` ${first}` : ""},`,
    `First Class Employment (Private) Limited invites you to your FCAI online mock interview${opts.jobTitle ? ` for ${opts.jobTitle}` : ""}${opts.countryName ? ` (${opts.countryName})` : ""}.`,
    `Your secure interview link: ${opts.link}`,
    `Reference: ${opts.reference}`,
    `Please open the link, verify with your passport number, test your camera/microphone, and answer Sarah (our AI interviewer) when ready. The link is private to you — please do not share it.`,
    `Important: open this link in your phone browser (Chrome on Android / Safari on iPhone), allow Camera & Microphone when asked, and keep your sound on. If it opens inside WhatsApp/Facebook, tap ⋮ → Open in Chrome (Android) or the Safari icon (iPhone) first — in-app browsers block the camera, microphone and Sarah's voice.`,
    `If the link has expired, contact First Class Employment for a new one.`,
    `— First Class Employment · FCAI – First Class AI`,
  ];
  return lines.join("\n");
}

/** Normalise a Sri Lankan (or international) number to wa.me digits format (country code, no +, no spaces). */
export function normalizePhoneIntl(raw: string): string {
  let d = String(raw || "").replace(/[^\d+]/g, "").replace(/^\+/, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0") && d.length === 10) d = "94" + d.slice(1); // Sri Lanka local 07x...
  return d;
}
/** Dialog eSMS expects 9-digit mobile starting with 7 (e.g. 771234567). */
export function normalizeMsisdn9(raw: string): string {
  let d = normalizePhoneIntl(raw);
  if (d.startsWith("94") && d.length === 11) d = d.slice(2);
  return d;
}
export function maskPhone(raw: string): string {
  const d = String(raw || "").replace(/\s/g, "");
  if (d.length <= 4) return "••••";
  return "••••" + d.slice(-4);
}

/* ---------------- Email (SMTP) ---------------- */
export async function sendInviteEmail(opts: { to: string; subject: string; text: string; html: string }): Promise<{ sent: boolean; configured: boolean; message: string }> {
  const host = process.env.SMTP_HOST;
  if (!host) {
    return { sent: false, configured: false, message: "SMTP is not configured on the server (set SMTP_HOST/PORT/USERNAME/PASSWORD in .env). The invitation text and link are ready below for manual sending." };
  }
  try {
    const nodemailer = (await import("nodemailer")).default;
    const port = Number(process.env.SMTP_PORT || 587);
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USERNAME ? { user: process.env.SMTP_USERNAME, pass: process.env.SMTP_PASSWORD } : undefined,
    });
    const from = process.env.SMTP_FROM || process.env.SMTP_USERNAME || "FCAI <no-reply@firstclassemployment.com>";
    await transport.sendMail({ from, to: opts.to, subject: opts.subject, text: opts.text, html: opts.html });
    return { sent: true, configured: true, message: `Email invitation sent to ${opts.to}.` };
  } catch (e: any) {
    const authFailed = e?.code === "EAUTH" || e?.responseCode === 535;
    return { sent: false, configured: true, message: authFailed
      ? "Email sending failed: SMTP authentication rejected by the mail server (535). Check SMTP_PASSWORD in .env is the Hostinger mailbox password for the SMTP_USERNAME account, then restart the server."
      : `Email sending failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export function inviteEmailHtml(text: string): string {
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<div style="font-family:'Maersk Text','Maersk Text Regular',Inter,system-ui,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#1e293b">
    <div style="background:#0f2048;color:#fff;padding:18px 22px;border-radius:12px 12px 0 0"><strong style="font-size:18px">FCAI – First Class AI</strong><div style="font-size:12px;opacity:.8">First Class Employment (Private) Limited · Sri Lanka</div></div>
    <div style="border:1px solid #e2e8f0;border-top:none;border-radius:0 0 12px 12px;padding:20px 22px;white-space:pre-wrap;line-height:1.6">${esc}</div>
  </div>`;
}

/* ---------------- SMS: Dialog eSMS (username/password) ----------------
 * Per Adeona E-SMS API Documentation v3.2 (provided by First Class Employment):
 * - Login:  POST https://esms.dialog.lk/api/v2/user/login  {username,password} -> {token, expiration (43200s = 12h)}
 * - Send:   POST https://e-sms.dialog.lk/api/v2/sms  (note: e-sms host)  Authorization: Bearer <token>
 *           body {msisdn:[{mobile:"7XXXXXXXX"}], message, transaction_id (unique, 1-18 digits),
 *                 sourceAddress? (max 11, else account default mask), payment_method? (0 wallet | 4 package),
 *                 push_notification_url?}
 * - Status: POST https://e-sms.dialog.lk/api/v2/sms/check-transaction {transaction_id}
 * - Delivery reports: GET <push_notification_url>?campaignId=&msisdn=&status=(1 submitted|2 failed|3 delivered|4 failed)
 * - Token handling per doc §3.1.1/4.x: login only initially and on expiry; cache the token in memory,
 *   re-login once if the send reports an expired/invalid token (100/105/106), with a FRESH transaction_id
 *   (reusing one returns error 104 — see FAQ).
 * - SMS via GET was removed in v3.2 — this integration is POST-only. Blackout ~8PM-8AM returns error 118.
 */
export const DIALOG_ESMS_ERRORS: Record<string, string> = {
  "100": "Access token expired/invalid — retrying with a fresh login usually fixes this.",
  "101": "Invalid request parameters sent to Dialog eSMS.",
  "102": "Dialog eSMS account not found or not valid.",
  "103": "No campaign found for that transaction ID.",
  "104": "Transaction ID already used — each send must use a fresh unique transaction_id (FCAI generates one per attempt).",
  "105": "Invalid token signature — retrying with a fresh login usually fixes this.",
  "106": "Access token missing — retrying with a fresh login usually fixes this.",
  "107": "Missing or invalid mandatory SMS parameters (check phone number, message and sender mask).",
  "108": "No active sender mask (sourceAddress) is eligible on this account — check your approved mask or leave it blank to use the account default.",
  "109": "No valid mobile number remained after removing invalid, duplicate or mask-blocked numbers.",
  "110": "Account is not eligible for API-package payments (payment_method 4).",
  "114": "Not enough Dialog eSMS wallet balance for this campaign.",
  "115": "Invalid Dialog eSMS username or password. Note: API users keep their original username; web-portal users now log in as username-web.",
  "116": "Dialog eSMS account locked (too many failed logins — 5 attempts). Contact Dialog/Adeona support to unlock.",
  "117": "Too many requests to Dialog eSMS — wait a moment and retry.",
  "118": "Dialog eSMS blackout period: campaigns generally cannot be created ~08:00 PM–08:00 AM. Please retry after 08:00 AM.",
  "119": "Postpaid wallet limit reached for this account.",
  "999": "Dialog eSMS internal server error — please retry later.",
};
function dialogErrText(code: unknown, comment?: string): string {
  const key = String(code ?? "");
  // check-transaction returns code 102 with a "No campaign found..." comment for unknown IDs
  // (verified live) — that means authentication succeeded; don't misreport it as a bad account.
  if (/no campaign found/i.test(comment || "")) {
    return `Dialog eSMS authenticated successfully, but no campaign exists for that transaction ID yet. (Provider: ${comment})`;
  }
  const friendly = DIALOG_ESMS_ERRORS[key];
  return friendly ? `${friendly}${comment ? ` (Provider: ${comment})` : ""}` : (comment || "unknown provider error");
}

interface DialogTokenCache { token: string; expiresAt: number }
const dialogTokenCache = new Map<string, DialogTokenCache>();

function dialogHosts(baseUrlOverride?: string): { loginUrl: string; sendBase: string } {
  const base = (baseUrlOverride || process.env.DIALOG_ESMS_BASE_URL || "https://esms.dialog.lk").replace(/\/$/, "");
  // Doc: login on esms.dialog.lk, send/status on e-sms.dialog.lk. Map the login host to the send host
  // unless the caller explicitly supplied the e-sms host.
  const sendBase = base.includes("e-sms.dialog.lk") ? base : base.replace("://esms.dialog.lk", "://e-sms.dialog.lk");
  return { loginUrl: `${base}/api/v2/user/login`, sendBase };
}

async function dialogLogin(loginUrl: string, username: string, password: string): Promise<{ token?: string; message?: string }> {
  const cacheKey = sha256Hex(`${username}:${password}`);
  const cached = dialogTokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return { token: cached.token };
  const res = await fetch(loginUrl, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
    signal: AbortSignal.timeout(20000),
  });
  const j: any = await res.json().catch(() => ({}));
  if (!j?.token) {
    return { message: `Dialog eSMS login failed (code ${j?.errCode ?? res.status}): ${dialogErrText(j?.errCode, j?.comment)}${j?.remainingCount != null ? ` Login attempts remaining: ${j.remainingCount}.` : ""}` };
  }
  const ttlMs = (typeof j.expiration === "number" && j.expiration > 0 ? j.expiration : 43200) * 1000;
  dialogTokenCache.set(cacheKey, { token: String(j.token), expiresAt: Date.now() + ttlMs - 60000 });
  return { token: String(j.token) };
}

export interface DialogSendResult { sent: boolean; message: string; campaignId?: string; transactionId?: string }

/** Dialog eSMS credentials saved by Super Admin in Settings (DB SystemSetting `dialogEsmsCreds`).
 *  Used as fallback when env vars are not set on the server (e.g. Hostinger panel). */
export async function getStoredDialogCreds(): Promise<{ username: string; password: string; mask: string } | null> {
  try {
    const row = await prisma.systemSetting.findUnique({ where: { key: "dialogEsmsCreds" } });
    if (!row) return null;
    const v = JSON.parse(row.value);
    if (v && typeof v.username === "string" && typeof v.password === "string" && v.username && v.password) {
      return { username: v.username, password: v.password, mask: typeof v.mask === "string" ? v.mask : "" };
    }
  } catch { /* ignore */ }
  return null;
}

/** Verify Dialog eSMS credentials by attempting a login (no SMS sent). */
export async function testDialogLogin(username?: string, password?: string): Promise<{ ok: boolean; message: string }> {
  const stored = await getStoredDialogCreds().catch(() => null);
  const u = username || stored?.username || process.env.DIALOG_ESMS_USERNAME || "";
  const p = password || stored?.password || process.env.DIALOG_ESMS_PASSWORD || "";
  if (!u || !p) return { ok: false, message: "Dialog eSMS credentials are missing — save them in Settings → Dialog eSMS, or set DIALOG_ESMS_USERNAME/DIALOG_ESMS_PASSWORD in the server environment." };
  const { loginUrl } = dialogHosts(undefined);
  const login = await dialogLogin(loginUrl, u, p);
  return login.token ? { ok: true, message: "Dialog eSMS login succeeded — credentials are valid." } : { ok: false, message: login.message || "Dialog eSMS login failed." };
}

export async function sendSmsDialog(opts: { username?: string; password?: string; phone: string; message: string; sourceAddress?: string; baseUrl?: string; paymentMethod?: number }): Promise<DialogSendResult> {
  let username = opts.username || "";
  let password = opts.password || "";
  let storedMask = "";
  if (!username || !password) {
    const stored = await getStoredDialogCreds().catch(() => null);
    if (stored) { username = username || stored.username; password = password || stored.password; storedMask = stored.mask || ""; }
  }
  username = username || process.env.DIALOG_ESMS_USERNAME || "";
  password = password || process.env.DIALOG_ESMS_PASSWORD || "";
  if (!username || !password) return { sent: false, message: "Dialog eSMS credentials are missing — save them in Settings → Dialog eSMS (Super Admin), enter them in the SMS dialog, or set DIALOG_ESMS_USERNAME/DIALOG_ESMS_PASSWORD in the server environment." };
  opts = { ...opts, username, password, sourceAddress: opts.sourceAddress || process.env.DIALOG_ESMS_MASK || storedMask || undefined };
  const { loginUrl, sendBase } = dialogHosts(opts.baseUrl);
  const mobile = normalizeMsisdn9(opts.phone);
  if (!/^7\d{8}$/.test(mobile)) return { sent: false, message: `Phone number "${opts.phone}" could not be normalised to a Sri Lankan mobile (expected 07XXXXXXXX).` };
  const cacheKey = sha256Hex(`${username}:${password}`);
  try {
    let login = await dialogLogin(loginUrl, username, password);
    if (!login.token) return { sent: false, message: login.message || "Dialog eSMS login failed." };
    for (let attempt = 0; attempt < 2; attempt++) {
      const transactionId = `${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;
      const body: Record<string, unknown> = {
        msisdn: [{ mobile }],
        message: opts.message,
        transaction_id: Number(transactionId),
        payment_method: opts.paymentMethod === 4 ? 4 : 0,
      };
      if (opts.sourceAddress) body.sourceAddress = opts.sourceAddress.slice(0, 11);
      const pushUrl = process.env.ESMS_DELIVERY_REPORT_URL || process.env.DIALOG_ESMS_PUSH_URL;
      if (pushUrl) body.push_notification_url = pushUrl;
      const sendRes = await fetch(`${sendBase}/api/v2/sms`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${login.token}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      const sent: any = await sendRes.json().catch(() => ({}));
      if (sent?.status === "success") {
        return { sent: true, message: `SMS sent via Dialog eSMS. Campaign ID: ${sent?.data?.campaignId ?? "—"} (transaction ${transactionId}).`, campaignId: sent?.data?.campaignId != null ? String(sent.data.campaignId) : undefined, transactionId };
      }
      const code = String(sent?.errCode ?? sendRes.status);
      const tokenExpired = ["100", "105", "106"].includes(code) || /token expired/i.test(String(sent?.comment || ""));
      if (tokenExpired && attempt === 0) {
        dialogTokenCache.delete(cacheKey);
        const relogin = await dialogLogin(loginUrl, username, password);
        if (!relogin.token) return { sent: false, message: relogin.message || "Dialog eSMS re-login failed.", transactionId };
        login = relogin;
        continue; // retry once with a FRESH transaction_id (error 104 otherwise)
      }
      return { sent: false, message: `Dialog eSMS send failed (code ${code}): ${dialogErrText(code, sent?.comment)}`, transactionId };
    }
    return { sent: false, message: "Dialog eSMS send failed after token refresh. Please retry." };
  } catch (e) {
    return { sent: false, message: `Dialog eSMS request failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** §3.1.3 Check campaign status by transaction_id (POST /api/v2/sms/check-transaction). */
export async function checkDialogTransaction(opts: { username?: string; password?: string; transactionId: string; baseUrl?: string }): Promise<{ ok: boolean; campaignStatus?: string; message: string }> {
  const username = opts.username || process.env.DIALOG_ESMS_USERNAME || "";
  const password = opts.password || process.env.DIALOG_ESMS_PASSWORD || "";
  if (!username || !password) return { ok: false, message: "Dialog eSMS credentials are missing — enter them or set DIALOG_ESMS_USERNAME/DIALOG_ESMS_PASSWORD in the server .env." };
  opts = { ...opts, username, password };
  const { loginUrl, sendBase } = dialogHosts(opts.baseUrl);
  const cacheKey = sha256Hex(`${username}:${password}`);
  try {
    let login = await dialogLogin(loginUrl, username, password);
    if (!login.token) return { ok: false, message: login.message || "Dialog eSMS login failed." };
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(`${sendBase}/api/v2/sms/check-transaction`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${login.token}` },
        body: JSON.stringify({ transaction_id: Number(opts.transactionId) }),
        signal: AbortSignal.timeout(20000),
      });
      const j: any = await res.json().catch(() => ({}));
      if (j?.status === "success") {
        const campaignStatus = j?.data?.["campaign status"] || j?.data?.campaignStatus || "";
        return { ok: true, campaignStatus: String(campaignStatus), message: `Dialog eSMS campaign status for transaction ${opts.transactionId}: ${campaignStatus || "unknown"}.` };
      }
      const code = String(j?.errCode ?? res.status);
      if (["100", "105", "106"].includes(code) && attempt === 0) {
        dialogTokenCache.delete(cacheKey);
        const relogin = await dialogLogin(loginUrl, username, password);
        if (!relogin.token) return { ok: false, message: relogin.message || "Dialog eSMS re-login failed." };
        login = relogin;
        continue;
      }
      return { ok: false, message: `Status check failed (code ${code}): ${dialogErrText(code, j?.comment)}` };
    }
    return { ok: false, message: "Status check failed after token refresh." };
  } catch (e) {
    return { ok: false, message: `Dialog eSMS status check failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/* ---------------- SMS: e-SMS.lk v3 (Bearer token) ---------------- */
export async function sendSmsEsmsLk(opts: { token: string; phone: string; message: string; senderId: string; baseUrl?: string }): Promise<{ sent: boolean; message: string; campaignId?: string }> {
  const base = (opts.baseUrl || process.env.ESMSLK_BASE_URL || "https://e-sms.lk/api/v3").replace(/\/$/, "");
  if (!opts.senderId) return { sent: false, message: "An approved sender_id is required for e-SMS.lk. Enter your approved sender name." };
  try {
    const res = await fetch(`${base}/sms/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.token}` },
      body: JSON.stringify({ recipient: normalizePhoneIntl(opts.phone), sender_id: opts.senderId.slice(0, 11), message: opts.message }),
      signal: AbortSignal.timeout(20000),
    });
    const j: any = await res.json().catch(() => ({}));
    if (j?.status === "success") return { sent: true, message: `SMS sent via e-SMS.lk. Message UID: ${j?.data?.uid ?? "—"}.`, campaignId: j?.data?.uid != null ? String(j.data.uid) : undefined };
    return { sent: false, message: `e-SMS.lk send failed (${j?.code || res.status}): ${j?.message || "unknown provider error"}` };
  } catch (e) {
    return { sent: false, message: `e-SMS.lk request failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}
