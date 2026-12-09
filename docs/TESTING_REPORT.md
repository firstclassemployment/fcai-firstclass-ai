# FCAI Testing Report

Environment: Windows 11, Node 26.13.1, npm 11.20, Ollama 0.40.21 with `qwen2.5-coder:7b`, SQLite dev DB.
All results below were actually executed in this session (no external/paid services were available or used).

## 1. Production build — PASS
`npm run build` (apps/web): Prisma generate + Next.js production build succeeded, **37 routes**
(14 staff pages, applicant portal, 30+ API routes). TypeScript strict checks pass.
Note: cookie-auth API routes correctly build as dynamic (`ƒ`); `DYNAMIC_SERVER_USAGE` build chatter is expected Next.js behaviour for those routes, not an error.

## 2. End-to-end API smoke test — PASS 24/24 (`tests/smoke-test.mjs`, mock AI provider)
- Auth: wrong password 401; superadmin login; `/api/auth/me`; unauthenticated stats 401.
- RBAC: Interview Officer login OK, `GET /api/users` → **403** (super-admin only).
- Seed data: Electrician job present.
- Applicant + interview: create applicant (auto `APP-…`), create interview — reference matches `FCEI-DDMMYYYY-000125`,
  secure link returned, ≥8 occupation-aware questions selected for an Electrician.
- Applicant session: wrong passport 401; correct passport verifies; start returns greeting + introduction question;
  all answers accepted through to completion; complete returns numeric overall score.
- Stored evaluation: ≥5 evaluations stored, every score within 0–100, status COMPLETED, summary/report generated,
  **tokenHash never exposed** in any API response (regression added after a browser-test finding — see §5).
- WordPress API: wrong key 401; correct `WORDPRESS_API_KEY` creates applicant + interview + link (201).
- Dashboard stats endpoint returns counts.

## 3. Live Ollama semantic evaluation — PASS (`tests/ollama-test.mjs`, `AI_PROVIDER=ollama`)
- `GET /api/ai/health` → `{provider:"ollama", ok:true, models:["qwen2.5-coder:7b"]}` (~450 ms).
- Real practice interview: verify → start → answer with a substantive Electrician answer.
- Result: evaluation **engine = `ollama:qwen2.5-coder:7b`, score 87/100** (relevance 85), missing-info correctly
  identified the recent employer/duties; Sarah's acknowledgement came from Ollama with the bank question asked **once, verbatim**.
- Latency honesty: ≈66 s for that answer (evaluation ≈55 s for ~176 output tokens + acknowledgement) on this machine.
  Root-caused with `debug-ollama.mjs`: the model returns valid JSON in a ```json fence; we added balanced-JSON extraction,
  per-call timeouts/predict caps, a trimmed prompt and `keep_alive: 30m`. Recommendation: faster/smaller local model or
  Anthropic for live interviews; heuristic fallback (labelled `mock-heuristic`) guarantees flow completion regardless.

## 4. Browser verification (in-app Chromium) — PASS
- `/login` renders (branded, demo-account hint), zero console errors. Sign-in → `/dashboard` with live seeded/test data
  (stat cards, recent interviews; screenshot inspected).
- Applicant portal with a real generated link: verify screen (passport) → fill correct passport → prepare screen with
  job/employer/country/visa summary, instructions, camera/mic test area and recording-consent checkbox. Camera/mic
  permission behaviour in a real applicant browser was **not** executable headlessly here — code paths are standard
  `getUserMedia`/`MediaRecorder`/Web Speech with typed fallback; smoke-tested via API equivalents (recording upload route covered by build + manual code review).

## 5. Bugs found & fixed during testing
1. **Applicant create 500** — Prisma schema lacked `Applicant.country` relation (UI/API included it). Added relation + back-relation, `prisma db push`, rebuilt. (Found by smoke test run 1.)
2. **Sarah duplicated the next question** when the LLM paraphrased it. Redesigned: LLM only writes a ≤18-word acknowledgement (questions stripped); the bank question is appended verbatim exactly once.
3. **Evaluation fell back silently** — 60 s timeout < 55 s generation + brittle JSON regex. Added balanced-brace JSON extraction, 75 s eval timeout, trimmed prompt, synonym-aware heuristic.
4. **`tokenHash` leaked** in interview API payloads (found via browser `fetch` inspection). Stripped in interview list/detail/review, dashboard stats and applicant detail; regression check added to smoke test (now 24/24).
5. Next.js build issues during development (route/page extra exports, `useSearchParams` Suspense, strict TS types) — all fixed; final build clean.

## 6. Not executed / limitations (stated honestly)
- **WordPress plugin**: no PHP/WordPress runtime on this machine (`php` not installed) — code reviewed for WP standards
  (capabilities, nonces, escaping, no secrets in JS) and packaged to ZIP, but **not executed against a live WP**. Test on staging JobApp.lk before production.
- **Electron installer**: built successfully in-session — `FCAI-Setup.exe` (81,042,487 bytes, NSIS) at the project root and in
  `apps/desktop/release/`; the packaged `win-unpacked` app was launched and verified alive (log file written), then closed.
  A clean-machine install test (including SmartScreen/code-signing with a company certificate) remains a go-live step.
- **PostgreSQL**: schema is portable and `docker-compose.yml` is provided, but only SQLite was executed here (no Docker/Postgres on this machine).
- **Hosted STT/TTS, SMTP, S3**: config fields + browser-native/local fallbacks implemented; no credentials were available to test paid/hosted services. Browser Web Speech requires Chrome/Edge for recognition.
- **next@14.2.18** emits a deprecation/security advisory from npm (“upgrade to a patched version”). Recommend bumping Next.js within the 14.2.x patched line (or 15.x) at first maintenance window and re-running the build + smoke test. Dependencies were pinned to stable versions available at build time; no `npm audit fix` was blindly applied mid-delivery.

## 6b. Invitations + desktop customiser (added later, executed)
- `tests/invite-test.mjs`: **15/15 passed** against the production build — WhatsApp `wa.me/9477…` preparation with **no API**, fresh-link rotation per send, email graceful fallback when SMTP is unset, Dialog eSMS with fake credentials correctly rejected by the **real** gateway with code **115** (friendly-mapped, no password echoed anywhere), e-SMS.lk fake token → `UNAUTHENTICATED` handled, missing SMS credentials → 400, audit contains invite entries with **no** password/token material, `{link}`/`{reference}` placeholders substituted, delivery-report callback (`status=3` → “delivered”) verified by HTTP call.
- Dialog integration follows the supplied Adeona E-SMS API Documentation v3.2: login on `esms.dialog.lk`, send/status on `e-sms.dialog.lk`, token cached to its 12h expiry with one re-login retry on token errors (fresh transaction_id), error-code mapping (100–119/999), optional `push_notification_url` delivery reports. A successful live send still requires the company's real Dialog credentials + approved mask + wallet balance (not available in this dev session).
- Desktop customiser (logo upload, accent colour, toggle switches incl. menu-bar toggle, ↻ Refresh): renderer/main/preload build clean; rebuilt `FCAI-Setup.exe` launched and verified alive with settings-driven log output. Logo/colour persistence is exercised via the same save/load IPC path as the previously verified server-URL setting.

## 7. Security checks performed
Unauthenticated 401s, RBAC 403 (users), wrong-passport 401, wrong WordPress key 401, token-hash non-exposure regression,
passport masking by role (code + API shape), private upload/playback routes require staff permissions, hashed interview
tokens with expiry, bcrypt password hashing, audit logging on mutations. No real secrets exist in the repo (`.env` is git-ignored; only `.env.example` is documented — the dev `.env` on disk contains placeholder local values).
