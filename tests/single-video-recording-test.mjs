// One video per interview: parts appended server-side into a single file + single DB row.
// Also: Range playback support, missing-file handling, legacy upload still works.
const BASE = process.env.BASE || "http://localhost:3000";
const EMAIL = process.env.ADMIN_EMAIL || "admin@firstclassemployment.com";
const PW = process.env.ADMIN_PW || "Admin@123";
let cookie = "";
async function req(path, { method = "GET", body, raw = false, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(raw ? {} : { "Content-Type": "application/json" }), Cookie: cookie, ...headers },
    body: raw ? body : (body ? JSON.stringify(body) : undefined),
  });
  const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: res.status, res, buf: Buffer.from(await res.arrayBuffer()), text: "" };
}
async function reqJ(path, opts = {}) {
  const r = await req(path, opts);
  let j = {}; try { j = JSON.parse(r.buf.toString("utf8")); } catch { /* binary */ }
  return { ...r, j };
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n} ${x}`); };

const login = await reqJ("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PW } });
check("login", login.status === 200);

const stamp = Date.now();
const app = await reqJ("/api/applicants", { method: "POST", body: { fullName: "Single Video Temp", passportNumber: `V${stamp}`.slice(0, 9), applyingPosition: "Welder" } });
const applicantId = app.j.data?.id;
const iv = await reqJ("/api/interviews", { method: "POST", body: { applicantId, type: "EMBASSY_MOCK", mode: "ASSESSMENT" } });
const interviewId = iv.j.data?.id || iv.j.data?.interview?.id;
const reference = iv.j.data?.reference;
const token = String(iv.j.data?.link || "").split("token=")[1] || "";
check("temp interview created", iv.status === 201 && !!token, `ref=${reference}`);

async function uploadPart(idx, bytes, final = false) {
  const fd = new FormData();
  fd.append("file", new Blob([bytes], { type: "video/webm" }), "interview-part.webm");
  fd.append("type", "VIDEO"); fd.append("consent", "true");
  fd.append("partIndex", String(idx));
  if (final) fd.append("final", "true");
  return reqJ(`/api/applicant/${reference}/recording`, { method: "POST", body: fd, raw: true, headers: { "x-interview-token": token } });
}

const p0 = Buffer.from("WEBM-PART-ZERO-0123456789");
const p1 = Buffer.from("WEBM-PART-ONE-abcdefghij");
const p2 = Buffer.from("WEBM-PART-TWO-final!");
const u0 = await uploadPart(0, p0);
check("part 0 appended -> 201", u0.status === 201 && u0.j.data?.appended === true, `status=${u0.status}`);
const u1 = await uploadPart(1, p1);
check("part 1 appended -> 201", u1.status === 201 && u1.j.data?.appended === true, `status=${u1.status}`);
const u2 = await uploadPart(2, p2, true);
check("final part appended -> 201", u2.status === 201 && u2.j.data?.appended === true, `status=${u2.status}`);
check("same single recording id across parts", u0.j.data?.id && u0.j.data?.id === u1.j.data?.id && u1.j.data?.id === u2.j.data?.id, `id=${u0.j.data?.id}`);
const recId = u0.j.data?.id;
const expected = Buffer.concat([p0, p1, p2]);
check("totalBytes accumulates", u2.j.data?.totalBytes === expected.length, `total=${u2.j.data?.totalBytes} expected=${expected.length}`);

const detail = (await reqJ(`/api/interviews/${interviewId}`)).j.data || {};
check("detail shows ONE recording", (detail.recordings?.length || 0) === 1, `count=${detail.recordings?.length}`);
check("single file path interview-<ref>.webm", String(detail.recordings?.[0]?.filePath || "").endsWith(`interview-${reference}.webm`), `path=${detail.recordings?.[0]?.filePath}`);

// Playback: full + ranged
const play = await req(`/api/recordings/${recId}`);
check("playback 200 + bytes exact", play.status === 200 && play.buf.equals(expected), `status=${play.status} len=${play.buf.length}`);
check("playback content-type/length headers", (play.res.headers.get("content-type") || "").includes("video/webm") && play.res.headers.get("content-length") === String(expected.length),
  `ct=${play.res.headers.get("content-type")} len=${play.res.headers.get("content-length")}`);
const ranged = await req(`/api/recordings/${recId}`, { headers: { Range: "bytes=0-9" } });
check("range playback 206 + slice + Content-Range", ranged.status === 206 && ranged.buf.equals(expected.subarray(0, 10)) && (ranged.res.headers.get("content-range") || "").includes(`bytes 0-9/${expected.length}`),
  `status=${ranged.status} cr=${ranged.res.headers.get("content-range")}`);

// Legacy upload (no partIndex) still creates its own row
const fd = new FormData();
fd.append("file", new Blob(["legacy-single-file"], { type: "video/webm" }), "legacy.webm");
fd.append("type", "VIDEO"); fd.append("consent", "true");
const leg = await reqJ(`/api/applicant/${reference}/recording`, { method: "POST", body: fd, raw: true, headers: { "x-interview-token": token } });
check("legacy upload still works", leg.status === 201 && !!leg.j.data?.id, `status=${leg.status}`);
const detail2 = (await reqJ(`/api/interviews/${interviewId}`)).j.data || {};
check("legacy adds a second row (back-compat)", (detail2.recordings?.length || 0) === 2, `count=${detail2.recordings?.length}`);

// Missing recording -> clean 404 (not 500)
const missing = await reqJ(`/api/recordings/cm00000000000000000000000`);
check("missing recording -> 404 JSON", missing.status === 404, `status=${missing.status} body=${missing.buf.toString("utf8").slice(0, 100)}`);

// Persistent storage: branding logo must survive (readable) — writes go to home-based fcai-storage, reads fall back to legacy
const logo = await req("/api/branding/logo");
check("branding logo endpoint responds sane (200 existing or 404 none)", logo.status === 200 || logo.status === 404, `status=${logo.status}`);

// MP4 parts (iPhone Safari recording): single .mp4 file/row, served as video/mp4
{
  const app2 = await reqJ("/api/applicants", { method: "POST", body: { fullName: "Mp4 Video Temp", passportNumber: `M${stamp}`.slice(0, 9), applyingPosition: "Welder" } });
  const iv2 = await reqJ("/api/interviews", { method: "POST", body: { applicantId: app2.j.data?.id, type: "EMBASSY_MOCK", mode: "ASSESSMENT" } });
  const ref2 = iv2.j.data?.reference;
  const tok2 = String(iv2.j.data?.link || "").split("token=")[1] || "";
  const mp4parts = [Buffer.from("MP4-PART-ZERO-012345"), Buffer.from("MP4-PART-ONE-final!")];
  let mp4Id = null; let sameMp4 = true;
  for (let i = 0; i < mp4parts.length; i++) {
    const fd2 = new FormData();
    fd2.append("file", new Blob([mp4parts[i]], { type: "video/mp4" }), "interview-part.mp4");
    fd2.append("type", "VIDEO"); fd2.append("consent", "true"); fd2.append("partIndex", String(i));
    const r = await reqJ(`/api/applicant/${ref2}/recording`, { method: "POST", body: fd2, raw: true, headers: { "x-interview-token": tok2 } });
    if (r.status !== 201) check(`mp4 part ${i} -> 201`, false, `status=${r.status}`);
    if (!mp4Id) mp4Id = r.j.data?.id; else if (r.j.data?.id !== mp4Id) sameMp4 = false;
  }
  check("mp4 parts appended to same row", !!mp4Id && sameMp4, `id=${mp4Id}`);
  const d2 = (await reqJ(`/api/interviews/${iv2.j.data?.id || iv2.j.data?.interview?.id}`)).j.data || {};
  check("mp4 single .mp4 file", (d2.recordings?.length || 0) === 1 && String(d2.recordings?.[0]?.filePath || "").endsWith(".mp4"), `path=${d2.recordings?.[0]?.filePath}`);
  const playMp4 = await req(`/api/recordings/${mp4Id}`);
  check("mp4 playback served as video/mp4, bytes exact", playMp4.status === 200 && (playMp4.res.headers.get("content-type") || "").includes("video/mp4") && playMp4.buf.equals(Buffer.concat(mp4parts)),
    `status=${playMp4.status} ct=${playMp4.res.headers.get("content-type")}`);
  await reqJ(`/api/interviews/${iv2.j.data?.id || iv2.j.data?.interview?.id}`, { method: "DELETE" });
  await reqJ(`/api/applicants/${app2.j.data?.id}`, { method: "DELETE" });
}

// Cleanup: delete interview (unlinks files) + applicant
await reqJ(`/api/interviews/${interviewId}`, { method: "DELETE" });
const gone = await req(`/api/recordings/${recId}`);
check("recording gone after interview delete -> 404", gone.status === 404, `status=${gone.status}`);
await reqJ(`/api/applicants/${applicantId}`, { method: "DELETE" });

console.log(`\nSINGLE-VIDEO TEST: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
