const BASE = "http://localhost:3000";
let cookie = "";
async function req(path, { method = "GET", body } = {}) {
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: res.status, j: await res.json().catch(() => ({})) };
}
const login = await req("/api/auth/login", { method: "POST", body: { email: "admin@firstclassemployment.com", password: "Admin@123" } });
console.log("LOGIN:", login.status);
const app = await req("/api/applicants", { method: "POST", body: { fullName: "Subdomain Check", passportNumber: "S1112223", applyingPosition: "Welder" } });
const iv = await req("/api/interviews", { method: "POST", body: { applicantId: app.j.data?.id } });
console.log("LINK:", iv.j.data?.link);
console.log("SUBDOMAIN_OK:", typeof iv.j.data?.link === "string" && iv.j.data.link.startsWith("https://fcai.firstclassemployment.com/ai-interview/"));
const settings = await req("/api/settings");
console.log("WP RECORD:", JSON.stringify(settings.j.data?.apiConfigurations));
await req(`/api/interviews/${iv.j.data?.id}`, { method: "DELETE" });
await req(`/api/applicants/${app.j.data?.id}`, { method: "DELETE" });
console.log("CLEANED temp records");
