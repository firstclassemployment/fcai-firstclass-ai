import { createRequire } from "module";
const nodemailer = createRequire(new URL("../apps/web/package.json", import.meta.url))("nodemailer");
import { readFileSync } from "fs";
// Minimal .env reader (avoid extra deps in this one-off test)
const env = {};
for (const line of readFileSync(new URL("../apps/web/.env", import.meta.url), "utf-8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^"|"$/g, "");
}
const host = env.SMTP_HOST, port = Number(env.SMTP_PORT || 587);
console.log("SMTP:", host, port, "user:", env.SMTP_USERNAME, "from:", env.SMTP_FROM, "password set:", !!env.SMTP_PASSWORD);
const transport = nodemailer.createTransport({
  host, port, secure: port === 465,
  auth: { user: env.SMTP_USERNAME, pass: env.SMTP_PASSWORD },
});
try {
  const verified = await transport.verify();
  console.log("VERIFY OK:", verified);
} catch (e) {
  console.log("VERIFY FAILED:", e.code || "", e.responseCode || "", e.message);
  process.exit(2);
}
try {
  const info = await transport.sendMail({
    from: env.SMTP_FROM || env.SMTP_USERNAME,
    to: env.SMTP_USERNAME,
    subject: "FCAI SMTP test – First Class Employment",
    text: "This is a test email from FCAI – First Class AI.\nSMTP via Hostinger (smtp.hostinger.com) is configured correctly.\nYou can now send interview invitations by email from FCAI (Interviews -> Invite applicant -> Email).\n\n— First Class Employment (Private) Limited",
  });
  console.log("SEND OK messageId:", info.messageId, "accepted:", info.accepted);
} catch (e) {
  console.log("SEND FAILED:", e.code || "", e.responseCode || "", e.message);
  process.exit(3);
}
