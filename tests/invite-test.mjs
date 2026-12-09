const BASE = "http://localhost:3000";
let cookie = "";
async function req(path, { method = "GET", body } = {}) {
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: res.status, j: await res.json().catch(() => ({})) };
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n} ${x}`); };

const login = await req("/api/auth/login", { method: "POST", body: { email: "admin@firstclassemployment.com", password: "Admin@123" } });
check("login new admin", login.status === 200);
const app = await req("/api/applicants", { method: "POST", body: { fullName: "Invite Test Perera", passportNumber: "N7778889", telephone: "0771234567", email: "invite-test@example.com", applyingPosition: "Welder" } });
const applicantId = app.j.data?.id;
check("applicant created", app.status === 201);
const iv = await req("/api/interviews", { method: "POST", body: { applicantId } });
check("interview created", iv.status === 201, iv.j.data?.reference);
const id = iv.j.data?.id;

// WhatsApp (no API)
const wa = await req(`/api/interviews/${id}/invite`, { method: "POST", body: { channel: "whatsapp" } });
console.log(" WA:", JSON.stringify(wa.j.data).slice(0, 300));
check("whatsapp wa.me prepared WITHOUT api", wa.status === 200 && (wa.j.data?.waUrl || "").startsWith("https://wa.me/94771234567?text="));
check("whatsapp link domain firstclassemployment.com", (wa.j.data?.link || "").startsWith("https://firstclassemployment.com/ai-interview/"));

// Email (SMTP not configured on this dev server -> graceful manual fallback, link rotated)
const em = await req(`/api/interviews/${id}/invite`, { method: "POST", body: { channel: "email" } });
console.log(" EMAIL:", JSON.stringify(em.j.data).slice(0, 300));
check("email endpoint graceful when SMTP unset", em.status === 200 && em.j.data?.configured === false && em.j.data?.sent === false && !!em.j.data?.link);
check("email link rotated (different from whatsapp link)", em.j.data?.link !== wa.j.data?.link);

// SMS Dialog eSMS with FAKE credentials -> provider login should fail gracefully, no crash, no creds echoed
const sms = await req(`/api/interviews/${id}/invite`, { method: "POST", body: { channel: "sms", provider: "dialog", username: "94700000000", password: "definitely-wrong-test-password", phone: "0771234567" } });
console.log(" SMS-DIALOG:", JSON.stringify(sms.j.data).slice(0, 400));
check("sms dialog fake creds -> graceful failure (not 500)", sms.status === 200 && sms.j.data?.sent === false);
check("sms response never echoes password", !JSON.stringify(sms.j).includes("definitely-wrong-test-password"));

// SMS e-SMS.lk with fake token
const sms2 = await req(`/api/interviews/${id}/invite`, { method: "POST", body: { channel: "sms", provider: "esmslk", apiToken: "fake-token-123", senderId: "FCE", phone: "0771234567" } });
console.log(" SMS-ESMSLK:", JSON.stringify(sms2.j.data).slice(0, 300));
check("sms esmslk fake token -> graceful failure", sms2.status === 200 && sms2.j.data?.sent === false);
check("esmslk response never echoes token", !JSON.stringify(sms2.j).includes("fake-token-123"));

// NOTE: the "no credentials in body" case is intentionally NOT exercised here anymore:
// on the production server DIALOG_ESMS_* defaults are configured in .env, so that path
// would fall back to the real account and SEND a real SMS. It is verified separately
// via the no-cost check-transaction probe (see docs/TESTING_REPORT.md).

// Audit trail exists without secrets
const audit = await req("/api/audit?pageSize=10&q=INVITE");
const auditText = JSON.stringify(audit.j.data?.items || []);
check("audit INVITE entries exist", (audit.j.data?.total || 0) >= 3, `total=${audit.j.data?.total}`);
check("audit contains no password/token material", !auditText.includes("definitely-wrong") && !auditText.includes("token=") && !auditText.includes("fake-token"));

// Custom message placeholder substitution (prepare via whatsapp again)
const cust = await req(`/api/interviews/${id}/invite`, { method: "POST", body: { channel: "whatsapp", message: "Custom invite {reference}: {link}" } });
check("custom message placeholders substituted", (cust.j.data?.message || "").startsWith("Custom invite FCEI-") && (cust.j.data?.message || "").includes("https://firstclassemployment.com/ai-interview/"));

// Cleanup
await req(`/api/interviews/${id}`, { method: "DELETE" });
await req(`/api/applicants/${applicantId}`, { method: "DELETE" });
console.log(`\nINVITE TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
