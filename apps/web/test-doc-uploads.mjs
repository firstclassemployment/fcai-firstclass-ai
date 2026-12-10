const BASE = process.env.BASE || "http://localhost:3000";
const EMAIL = process.env.ADMIN_EMAIL || "admin@firstclassemployment.com";
const PW = process.env.ADMIN_PW || "Admin@123";
let cookie = "";
async function req(path, { method = "GET", body, raw = false } = {}) {
  const res = await fetch(BASE + path, { method, headers: raw ? { Cookie: cookie } : { "Content-Type": "application/json", Cookie: cookie }, body: raw ? body : (body ? JSON.stringify(body) : undefined) });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: res.status, j: raw ? null : await res.json().catch(() => ({})) };
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n} ${x}`); };
const login = await req("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PW } });
check("login", login.status === 200);
const stamp = Date.now();
const app = await req("/api/applicants", { method: "POST", body: { fullName: "Doc Upload Temp", passportNumber: `D${stamp}`.slice(0, 9), applyingPosition: "Welder" } });
check("temp applicant created", app.status === 201);
const id = app.j.data?.id;
async function upload(type, fname) {
  const fd = new FormData();
  fd.append("file", new Blob([`test ${type} content`], { type: "text/plain" }), fname);
  fd.append("type", type);
  return req(`/api/applicants/${id}/documents`, { method: "POST", body: fd, raw: true });
}
for (const t of ["CONTRACT", "PCC", "MEDICAL", "WORK_PERMIT"]) {
  const r = await upload(t, `${t.toLowerCase()}-test.txt`);
  check(`upload ${t} -> 201`, r.status === 201, `status=${r.status}`);
}
const bad = await upload("HACKED_TYPE", "bad.txt");
check("invalid type -> 400", bad.status === 400, `status=${bad.status}`);
const detail = await req(`/api/applicants/${id}`);
const types = (detail.j.data?.documents || []).map(d => d.type).sort();
check("documents listed with new types", JSON.stringify(types) === JSON.stringify(["CONTRACT", "MEDICAL", "PCC", "WORK_PERMIT"]), JSON.stringify(types));
await req(`/api/applicants/${id}`, { method: "DELETE" });
console.log(`\nDOC-UPLOAD TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
