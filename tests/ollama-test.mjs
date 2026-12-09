const BASE = "http://localhost:3000";
let cookie = "";
async function req(path, { method = "GET", body, headers = {} } = {}) {
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", Cookie: cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: res.status, j: await res.json().catch(() => ({})) };
}
const t0 = Date.now();
const health = await req("/api/ai/health");
console.log("HEALTH", health.status, JSON.stringify(health.j.data), `${Date.now()-t0}ms`);

const login = await req("/api/auth/login", { method: "POST", body: { email: "admin@firstclass.lk", password: "Admin123!" } });
console.log("LOGIN", login.status);
const apps = await req("/api/applicants?pageSize=5");
const a = apps.j.data?.items?.[0];
console.log("APPLICANT", a?.fullName, a?.applicantCode);
if (!a) process.exit(1);
const iv = await req("/api/interviews", { method: "POST", body: { applicantId: a.id, type: "PRACTICE", mode: "PRACTICE" } });
console.log("PRACTICE INTERVIEW", iv.status, iv.j.data?.reference, iv.j.data?.questionCount);
const ref = iv.j.data?.reference; const token = (iv.j.data?.link || "").split("token=")[1] || "";
const pub = async (path, body) => {
  const res = await fetch(BASE + path, { method: "POST", headers: { "Content-Type": "application/json", "X-Interview-Token": token }, body: JSON.stringify({ ...(body||{}), token }) });
  return { status: res.status, j: await res.json().catch(()=>({})) };
};
console.log("VERIFY", (await pub(`/api/applicant/${ref}/verify`, { passportNumber: a.passportNumber })).status);
console.log("START", (await pub(`/api/applicant/${ref}/start`)).status);
const t1 = Date.now();
const ans = await pub(`/api/applicant/${ref}/answer`, { answer: "I am an electrician with six years of experience doing hotel electrical installations, wiring, testing and fault finding. I have worked on distribution boards, lighting circuits and socket circuits, always following safety isolation procedures." });
console.log("ANSWER", ans.status, `${Date.now()-t1}ms`);
console.log(JSON.stringify(ans.j.data, null, 1).slice(0, 1500));
const detail = await req(`/api/interviews/${iv.j.data?.id}`);
const ev = detail.j.data?.evaluations?.[0];
console.log("EVALUATION engine:", ev?.engine, "score:", ev?.score, "relevance:", ev?.relevance);
