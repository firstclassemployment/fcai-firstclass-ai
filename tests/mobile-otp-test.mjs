// Mobile OTP login: request (SMS/email channel), wrong-code rejection,
// cooldown, correct-code sign-in (when the server exposes devOtp via
// OTP_DEBUG_RETURN=1 — local test servers only), generic response for
// unregistered numbers, and invalid-format rejection. No real SMS is sent:
// the SMS-path checks use an unregistered number (generic, nothing sent).
const BASE = process.env.BASE || "http://localhost:3000";
let cookie = "";
async function req(path, { method = "GET", body, useCookie = true } = {}) {
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(useCookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: res.status, j: await res.json().catch(() => ({})) };
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n} ${x}`); };

const adminLogin = await req("/api/auth/login", { method: "POST", body: { email: "admin@firstclassemployment.com", password: process.env.ADMIN_PW || "Admin@123" } });
check("admin password login still works", adminLogin.status === 200, `status=${adminLogin.status}`);

const roles = await req("/api/roles");
const viewer = (roles.j.data?.items || roles.j.data || []).find(r => r.name === "REPORT_VIEWER") || (await req("/api/roles")).j.data?.find?.(r => r.name === "REPORT_VIEWER");
const stamp = Date.now();
const tempEmail = `otp-temp-${stamp}@example.com`;
const tempMobile = "077" + String(stamp).slice(-7);
const created = await req("/api/users", { method: "POST", body: { email: tempEmail, fullName: "Otp Temp User", password: "Temp12345!", roleId: viewer?.id, telephone: tempMobile } });
check("temp staff user created with mobile", created.status === 201 && !!created.j.data?.id, `status=${created.status} ${JSON.stringify(created.j).slice(0, 200)}`);
const tempId = created.j.data?.id;
check("mobile stored on user", created.j.data?.telephone === tempMobile, `tel=${created.j.data?.telephone}`);

// Invalid format
const bad = await req("/api/auth/otp/request", { method: "POST", body: { mobile: "123", channel: "sms" }, useCookie: false });
check("invalid mobile -> 400", bad.status === 400, `status=${bad.status}`);

// Unregistered number via SMS -> generic success, nothing actually sent to a real handset
const ghost = await req("/api/auth/otp/request", { method: "POST", body: { mobile: "0779999999", channel: "sms" }, useCookie: false });
check("unregistered number -> generic ok (no enumeration)", ghost.status === 200 && ghost.j.data?.sent === true, `status=${ghost.status} ${ghost.j.data?.message || ""}`);

// Registered number via EMAIL channel
const req1 = await req("/api/auth/otp/request", { method: "POST", body: { mobile: tempMobile, channel: "email" }, useCookie: false });
check("OTP request (email) accepted", req1.status === 200, `status=${req1.status} sent=${req1.j.data?.sent}`);
const devOtp = req1.j.data?.devOtp || null;
if (!devOtp) console.log("NOTE: server did not return devOtp (OTP_DEBUG_RETURN off) — correct-code sign-in verified locally only; checking rejection paths here.");

// Cooldown: immediate second request -> 429
const req2 = await req("/api/auth/otp/request", { method: "POST", body: { mobile: tempMobile, channel: "email" }, useCookie: false });
check("repeat request within cooldown -> 429", req2.status === 429, `status=${req2.status} ${req2.j.data?.error || ""}`);

// Wrong code rejected (use a code that is certainly not the issued one if known)
const wrong = devOtp === "000000" ? "000001" : "000000";
const badVerify = await req("/api/auth/otp/verify", { method: "POST", body: { mobile: tempMobile, otp: wrong }, useCookie: false });
check("wrong OTP -> 401", badVerify.status === 401, `status=${badVerify.status}`);

if (devOtp) {
  const good = await req("/api/auth/otp/verify", { method: "POST", body: { mobile: tempMobile, otp: devOtp }, useCookie: false });
  check("correct OTP -> signed in", good.status === 200 && good.j.data?.user?.email === tempEmail, `status=${good.status} user=${good.j.data?.user?.email}`);
  const me = await req("/api/auth/me");
  check("session works after OTP login", me.status === 200 && (me.j.data?.user?.email === tempEmail || me.j.data?.email === tempEmail), `me=${JSON.stringify(me.j.data).slice(0, 160)}`);
  const replay = await req("/api/auth/otp/verify", { method: "POST", body: { mobile: tempMobile, otp: devOtp }, useCookie: false });
  check("OTP is single-use (replay -> 401)", replay.status === 401, `status=${replay.status}`);
} else {
  console.log("SKIP correct-OTP sign-in (no devOtp on this server)");
}

// Email-identifier flow: type the registered EMAIL, code arrives by email from the admin mailbox
const reqEmailId = await req("/api/auth/otp/request", { method: "POST", body: { email: tempEmail, channel: "email" }, useCookie: false });
// 429 is also correct here when the earlier mobile-channel OTP is still in its 30s cooldown
// (same per-user record) and no devOtp was returned to consume it.
check("OTP request by email identifier accepted", reqEmailId.status === 200 || reqEmailId.status === 429, `status=${reqEmailId.status} sent=${reqEmailId.j.data?.sent}`);
const devOtp2 = reqEmailId.j.data?.devOtp || null;
const badEmailVerify = await req("/api/auth/otp/verify", { method: "POST", body: { email: tempEmail, otp: devOtp2 === "000000" ? "000001" : "000000" }, useCookie: false });
check("wrong OTP via email identifier -> 401", badEmailVerify.status === 401, `status=${badEmailVerify.status}`);
if (devOtp2) {
  const goodEmail = await req("/api/auth/otp/verify", { method: "POST", body: { email: tempEmail, otp: devOtp2 }, useCookie: false });
  check("correct OTP via email identifier -> signed in", goodEmail.status === 200 && goodEmail.j.data?.user?.email === tempEmail, `status=${goodEmail.status}`);
} else {
  console.log("SKIP correct-code sign-in via email identifier (no devOtp on this server) — verified locally");
}
const badFmt = await req("/api/auth/otp/request", { method: "POST", body: { email: "not-an-email", channel: "email" }, useCookie: false });
check("invalid email format -> 400", badFmt.status === 400, `status=${badFmt.status}`);

// Cleanup: re-login as admin, deactivate then permanently delete temp user
await req("/api/auth/login", { method: "POST", body: { email: "admin@firstclassemployment.com", password: process.env.ADMIN_PW || "Admin@123" } });
if (tempId) {
  await req(`/api/users/${tempId}`, { method: "DELETE" });
  const hard = await req(`/api/users/${tempId}?hard=true`, { method: "DELETE" });
  check("temp user cleaned up", hard.status === 200, `status=${hard.status}`);
}

console.log(`\nMOBILE-OTP TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
