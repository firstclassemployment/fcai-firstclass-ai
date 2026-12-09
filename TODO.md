# FCAI TODO (remaining tasks & hardening)

## Before production go-live (important)
- [ ] Change seeded passwords (`Admin123!`), rotate `AUTH_SECRET` + `WORDPRESS_API_KEY`; deploy behind HTTPS.
- [ ] Verify/replace every seeded country, visa, employer and job text with mission/employer-confirmed content (labelled sample/advisory data).
- [ ] Test the WordPress plugin on a staging JobApp.lk (PHP/WP runtime unavailable on the dev machine): activation, settings save, create interview, sync status/logs. Fix any WP-version quirks.
- [ ] Test the desktop installer on a clean Windows machine (install → connect → sign in); code-sign `FCAI-Setup.exe` with the company certificate.
- [ ] Bump Next.js from 14.2.18 to the latest patched 14.2.x (npm advisory) and re-run `npm run build` + `tests/smoke-test.mjs`.
- [ ] Switch production DB to PostgreSQL (`provider = "postgresql"` + `prisma migrate`), run `db:seed`, and test backup/restore (DB + `uploads/`).
- [ ] Wire SMTP for invitation emails (fields exist in `.env`; currently links are shown in admin UI only) and hosted STT/TTS keys if browser-native voice is insufficient.
- [ ] Publish applicant privacy notice (recording purpose, retention, rights) matching the portal consent text; set a retention purge job for recordings/documents (`RECORDING_RETENTION_DAYS` is documented/configured, enforcement is operational).
- [ ] AI latency: for live interviews prefer Anthropic or a faster local model than qwen2.5-coder:7b (~55 s/evaluation measured); consider async evaluation upgrade (heuristic first, LLM refines the stored row).

## Product enhancements (post-MVP)
- [ ] Employer-user portal scoping (role exists; employerId claim on user records).
- [ ] Applicant comparison view for authorised staff; interview history export (CSV).
- [ ] SMS/WhatsApp link delivery integration; calendar reminders for scheduled interviews.
- [ ] S3-compatible storage adapter (config fields reserved; local private storage is the tested default).
- [ ] Sinhala/Tamil/Greek/DE/FR voice packs via hosted STT/TTS providers (language column + browser speech language mapping already in place).
- [ ] Electron auto-update feed: set `build.publish.url` to your update server and rebuild; sign builds.
- [ ] Rate-limit hardening (per-IP) + CSRF token for cookie-auth mutations (currently SameSite=lax cookie + JSON content-type; revisit if forms are added).

## Known limitations (documented, not hidden)
- Browser speech recognition works in Chrome/Edge; Safari/Firefox fall back to typed answers.
- Local LLM latency (see above); heuristic engine is a fallback, clearly labelled `mock-heuristic` in evaluations.
- `next build` dynamic-route notices for cookie-auth APIs are expected, not errors.
