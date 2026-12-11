// WhatsApp invite: prepared wa.me message must carry open-in-Chrome/Safari guidance
// (links tapped inside WhatsApp's in-app browser block camera/mic/voice on iPhone).
const BASE = process.env.BASE || "http://localhost:3000";
const EMAIL = process.env.ADMIN_EMAIL || "admin@firstclassemployment.com";
const PW = process.env.ADMIN_PW || "Admin@123";
let cookie = "";
async function req(path, { method = "GET", body } = {}) {
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: res.status, j: await res.json().catch(() => ({})) };
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n} ${x}`); };

const login = await req("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PW } });
check("login", login.status === 200);

const stamp = Date.now();
const app = await req("/api/applicants", { method: "POST", body: { fullName: "WhatsApp Invite Temp", passportNumber: `W${stamp}`.slice(0, 9), telephone: "0771234567", applyingPosition: "Welder" } });
check("temp applicant created", app.status === 201);
const applicantId = app.j.data?.id;

const iv = await req("/api/interviews", { method: "POST", body: { applicantId, type: "EMBASSY_MOCK", mode: "ASSESSMENT" } });
const interviewId = iv.j.data?.id || iv.j.data?.interview?.id;
check("temp interview created", iv.status === 201 && !!interviewId);

// Default message (no custom template) via WhatsApp channel
const inv = await req(`/api/interviews/${interviewId}/invite`, { method: "POST", body: { channel: "whatsapp", phone: "0771234567" } });
check("whatsapp invite prepared", inv.status === 200 && inv.j.data?.prepared === true, `status=${inv.status} ${JSON.stringify(inv.j).slice(0, 200)}`);
const msg = inv.j.data?.message || "";
check("message includes open-in-browser guidance", msg.includes("Chrome") && msg.includes("Safari") && /Camera/.test(msg), msg.slice(0, 220));
check("waUrl carries guidance + link", String(inv.j.data?.waUrl || "").includes(encodeURIComponent("Chrome")) && String(inv.j.data?.waUrl || "").includes(encodeURIComponent("token=")) || String(inv.j.data?.waUrl || "").includes("token%3D") || String(inv.j.data?.waUrl || "").includes("token="), `waUrl=${String(inv.j.data?.waUrl || "").slice(0, 160)}`);

// Custom template WITHOUT guidance still gets it appended for WhatsApp
const inv2 = await req(`/api/interviews/${interviewId}/invite`, { method: "POST", body: { channel: "whatsapp", phone: "0771234567", message: "Hello {firstName}, your interview: {link}" } });
const msg2 = inv2.j.data?.message || "";
check("custom template gets guidance appended", msg2.includes("Hello") && msg2.includes("Chrome"), msg2.slice(0, 220));

await req(`/api/interviews/${interviewId}`, { method: "DELETE" });
await req(`/api/applicants/${applicantId}`, { method: "DELETE" });

console.log(`\nWHATSAPP-INVITE TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
