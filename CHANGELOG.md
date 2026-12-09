# FCAI Changelog

## Unreleased — Production domain layout: FCAI on fcai subdomain
- Decided topology: WordPress remains on `https://firstclassemployment.com`; FCAI central app now configured for **`https://fcai.firstclassemployment.com`** everywhere (server `.env` APP_URL/INTERVIEW_LINK_BASE, code fallbacks, desktop default URL, WP plugin Central API base default, seed ApiConfiguration record, docs). Point the `fcai` subdomain DNS/hosting to the FCAI Node server with HTTPS to go live; until then local testing uses `http://localhost:3000`. Mailboxes (`info@`/`admin@firstclassemployment.com` via Hostinger SMTP) are unaffected.

## Unreleased — Invitations (email/WhatsApp/SMS) + desktop appearance customiser
- **Invite applicant** (interview screen + list): generates a fresh secure link per send. Email via SMTP (nodemailer; graceful manual-copy fallback when SMTP unconfigured), WhatsApp via `wa.me` deep link (no API/key), SMS dialog supporting **Dialog eSMS** (API username/password → login token → `/api/v2/sms`) and **e-SMS.lk v3** (Bearer token + sender ID). Credentials are never stored/logged; audit records channel + masked phone only.
- **Desktop customiser:** upload/remove company logo (persisted per computer, also applied as window icon), accent-colour picker + presets, styled toggle switches (direct-open, update check, menu-bar toggle bar), ↻ Refresh (saves then reloads), preserved diagnostics/reset.

## Unreleased — Desktop customised settings
- Electron desktop Settings screen: customisable central server URL (persisted), startup behaviour (show Settings vs open FCAI directly), update-check toggle, open-log-folder diagnostics, and reset-to-defaults. Settings persist per computer in `fcai-config.json` and are honoured by the main process (direct-open on launch, update check only when enabled + a publish URL is configured).
- App menu added (previously none): FCAI → Open FCAI / Settings… (Ctrl+,) / Reload / Developer Tools / Quit, plus Edit and View (zoom) menus so web content editing/zoom behaves normally.
- Production website set to `https://fcai.firstclassemployment.com`; seeded primary administrator `admin@firstclassemployment.com` (password via `SEED_ADMIN_PASSWORD`, hashed — never committed).

## 1.0.0 — Initial delivery (2026-12-09)
- **Central web application** (`apps/web`): Next.js 14 + TS + Tailwind + Prisma; staff auth (bcrypt + JWT cookie), 8-role RBAC, audit log.
  Modules: dashboard, employers, countries, jobs/occupations, visa categories, applicants (+ private documents, passport masking),
  interviews (`FCEI-DDMMYYYY-000125`, hashed expiring token links, full status lifecycle), question bank with versioned approved answers,
  AI-draft questions (unapproved until human approval), settings (scoring weights, Sarah scripts, AI health).
- **Applicant portal** (`/ai-interview/[ref]`): passport verification, instructions, camera/mic test, recording consent,
  Sarah AI interviewer with browser TTS/STT + typed fallback, repeat-question, practice vs assessment modes, private recording upload.
- **AI engine**: provider-independent (Ollama local tested live with qwen2.5-coder:7b; Anthropic; offline heuristic fallback);
  deterministic question flow (intro → embassy → occupation technical → employer → communication), semantic evaluation vs approved
  key points with configurable 100-point weights, interview summaries. Live-verified score 87/100 via Ollama.
- **WordPress plugin** (`wordpress-plugin/fcai-wordpress-plugin.zip`): JobApp.lk admin settings/dashboard/create-interview/invitations,
  status & score sync, logs; server-side API-key auth only. Central `/api/wp/interviews` + `/api/wp/lookups` implemented and API-tested.
- **Windows desktop** (`apps/desktop`): Electron + React connection app (branded, FCAI icon, hardened webPreferences,
  optional electron-updater), packaged with electron-builder to `FCAI-Setup.exe` (NSIS).
- **Data**: SQLite dev DB via Prisma (Postgres-ready schema + `docker-compose.yml` + Dockerfile); seed with 4 demo users,
  6 countries, 3 employers, 15 occupations, 5 jobs, 5 visa categories, 23 occupation-specific questions with approved answers.
- **Docs**: README, `docs/API.md`, `docs/USER_MANUAL.md`, `docs/DEPLOYMENT.md`, `docs/TESTING_REPORT.md`,
  `DEVELOPMENT_PROGRESS.md`, `TODO.md`, `.env.example`.
- Fixes during verification: Applicant.country relation; Sarah question duplication; evaluation JSON/timeout robustness;
  `tokenHash` non-exposure across all API serialisations (regression-tested).
