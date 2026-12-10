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
check("super admin login", login.status === 200 && login.j.data?.user?.role === "SUPER_ADMIN");
const meId = login.j.data?.user?.id;
const roles = await req("/api/roles");
const viewer = (roles.j.data || []).find(r => r.name === "REPORT_VIEWER");
check("viewer role found", !!viewer);
const stamp = Date.now();
const created = await req("/api/users", { method: "POST", body: { email: `delete-me-${stamp}@example.com`, fullName: "Delete Me Temp", password: "Temp12345!", roleId: viewer.id } });
check("temp user created", created.status === 201, JSON.stringify(created.j).slice(0, 200));
const tempId = created.j.data?.id;
// hard delete while ACTIVE must be blocked
const early = await req(`/api/users/${tempId}?hard=true`, { method: "DELETE" });
check("hard delete ACTIVE user blocked (400)", early.status === 400, `status=${early.status} ${JSON.stringify(early.j).slice(0,160)}`);
// deactivate (normal DELETE)
const deact = await req(`/api/users/${tempId}`, { method: "DELETE" });
check("deactivate works", deact.status === 200 && deact.j.data?.deactivated === true);
// hard delete now succeeds
const hard = await req(`/api/users/${tempId}?hard=true`, { method: "DELETE" });
check("hard delete INACTIVE user succeeds", hard.status === 200 && hard.j.data?.deletedPermanently === true, JSON.stringify(hard.j).slice(0,200));
const gone = await req(`/api/users/${tempId}`);
check("deleted user GET -> 404", gone.status === 404);
// self-delete blocked
const self = await req(`/api/users/${meId}?hard=true`, { method: "DELETE" });
check("self hard-delete blocked (400)", self.status === 400);
// audit contains permanent deletion
const audit = await req("/api/audit?pageSize=10&q=DELETE_USER_PERMANENT");
check("audit DELETE_USER_PERMANENT recorded", (audit.j.data?.total || 0) >= 1, `total=${audit.j.data?.total}`);
console.log(`\nUSER-DELETE TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
