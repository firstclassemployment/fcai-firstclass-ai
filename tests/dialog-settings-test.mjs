// Dialog eSMS credentials in Settings: save (server-side DB), masked GET,
// connection test (login only, no SMS sent), and no password leak via /api/settings.
const BASE = process.env.BASE || "http://localhost:3000";
const EMAIL = process.env.ADMIN_EMAIL || "admin@firstclassemployment.com";
const PW = process.env.ADMIN_PW || "Admin@123";
const D_USER = process.env.DIALOG_TEST_USERNAME || "";
const D_PASS = process.env.DIALOG_TEST_PASSWORD || "";
let cookie = "";
async function req(path, { method = "GET", body } = {}) {
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  const text = await res.text();
  let j = {}; try { j = JSON.parse(text); } catch { /* binary */ }
  return { status: res.status, j, text };
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n} ${x}`); };

const login = await req("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PW } });
check("login", login.status === 200);

const before = await req("/api/settings/dialog-esms");
check("GET dialog settings (masked)", before.status === 200 && !("password" in (before.j.data || {})), `hasPassword=${before.j.data?.hasPassword} source=${before.j.data?.source}`);

if (D_USER && D_PASS) {
  const save = await req("/api/settings/dialog-esms", { method: "PUT", body: { username: D_USER, password: D_PASS, mask: "FIRST CLASS" } });
  check("save Dialog credentials", save.status === 200 && save.j.data?.hasPassword === true, `status=${save.status} ${JSON.stringify(save.j).slice(0, 160)}`);

  const after = await req("/api/settings/dialog-esms");
  check("GET after save: username+mask, no password field", after.j.data?.username === D_USER && after.j.data?.mask === "FIRST CLASS" && after.j.data?.hasPassword === true && !("password" in (after.j.data || {})), `user=${after.j.data?.username} mask=${after.j.data?.mask}`);

  const settingsAll = await req("/api/settings");
  check("password NOT leaked via /api/settings", !settingsAll.text.includes(D_PASS), "leak-check");

  const test = await req("/api/settings/dialog-esms", { method: "PUT", body: { test: true } });
  check("Dialog connection test (login only)", test.status === 200 && test.j.data?.ok === true, `ok=${test.j.data?.ok} ${test.j.data?.message || ""}`);
} else {
  console.log("SKIP save/test-connection: set DIALOG_TEST_USERNAME + DIALOG_TEST_PASSWORD to run those checks");
}

console.log(`\nDIALOG-SETTINGS TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
