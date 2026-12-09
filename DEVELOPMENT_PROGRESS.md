# FCAI Development Progress

Project: FCAI – First Class AI (First Class Employment (Private) Limited) · Directory: `D:\AI-Development\FCAI`
Statuses: NOT STARTED · IN PROGRESS · IMPLEMENTED · TESTED · BLOCKED. A module is TESTED only after executed verification (see `docs/TESTING_REPORT.md`).

| # | Module | Status | Evidence / notes |
|---|---|---|---|
| 1 | Project init (dirs, gitignore, README, env example) | TESTED | Structure created; `npm install` apps/web (133 pkgs), Prisma client generated. Git repo initialised (see CHANGELOG). |
| 2 | Database + Prisma schema/migrations | TESTED | 21 models (Users/Roles/Permissions, Applicants/Documents, Employers, Countries, Jobs, Occupations, Visas, Interviews/Questions/Responses/Evaluations/Recordings/Reports, Notifications, AuditLogs, ApiConfigurations, SystemSettings). `prisma db push` SQLite dev; Postgres-ready schema + docker-compose. Seed: 6 countries, 3 employers, 15 occupations, 5 visas, 5 jobs, 23 questions + approved answers, 4 users, roles/permissions, settings. |
| 3 | Auth + RBAC + audit | TESTED | bcrypt + 8h HttpOnly JWT cookie; 8 roles, permission map; unauth 401, forbidden 403 verified in smoke test; audit on mutations. |
| 4 | Admin dashboard | TESTED | Browser-verified with live data (stat cards, by-status bars, recent interviews/applicants, upcoming). |
| 5 | Employers / Countries / Jobs+Occupations / Visas CRUD | IMPLEMENTED | Generic guarded CRUD UI + APIs with search/pagination/audit; seeded data verified via API + dashboard counts. Full click-through of every modal not executed (build + API + rendering verified). |
| 6 | Applicants (+documents, passport masking) | TESTED | Create/list/detail via API smoke; document upload/download routes build + permission-guarded; passport masked unless `applicants:passport`. |
| 7 | Interviews (creation, FCEI refs, secure hashed-token links, statuses) | TESTED | Reference format + daily sequence; link shown once; regenerate rotates token; smoke + browser verified. |
| 8 | Question bank + approved answers (versioned) | IMPLEMENTED | CRUD, activate/approve, AI-draft (unapproved), approved-answer versions. Seed bank incl. Electrician/Pipe Fitter/Welder/Chef/Caregiver technical sets. |
| 9 | Sarah AI engine (provider-agnostic) | TESTED | Ollama live: acknowledgement + verbatim next question; Anthropic + mock fallbacks implemented; heuristic fallback labelled. Latency documented. |
| 10 | Voice/video applicant portal | IMPLEMENTED | Browser-verified verify→prepare flow; TTS/STT (Chrome/Edge), getUserMedia test, MediaRecorder upload, typed fallback, repeat, consent-gated recording, practice vs assessment modes. Headless camera/mic + live speech not executable here (API equivalents tested). |
| 11 | Semantic evaluation + scoring + human review | TESTED | Live Ollama score 87/100 with criterion scores/missing info; weights configurable in Settings + DB; review/correct/finalise endpoints tested via smoke (scores 0–100, overall recomputed). |
| 12 | Reports (print/PDF) | IMPLEMENTED | Branded report view (details, Q&A, per-answer scores, strengths/improvements, reviewer comments, advisory label) + browser print→PDF; Reports list page. |
| 13 | WordPress plugin + ZIP | IMPLEMENTED | Full admin (settings/dashboard/create/interviews/logs), central `/api/wp/*` verified end-to-end (401 wrong key; 201 create). PHP not executed locally (no PHP/WP runtime) — **not TESTED on live WordPress**; see TODO. ZIP: `fcai-wordpress-plugin.zip`. |
| 14 | Electron desktop + `FCAI-Setup.exe` | TESTED | Vite + Electron builds clean; electron-builder NSIS produced `FCAI-Setup.exe` (copied to project root); packaged `win-unpacked` app launched and stayed alive (process + log verified), then stopped. Includes customised Settings (server URL, direct-open on startup, update-check toggle, log folder, reset) persisted per computer, plus an FCAI app menu (Ctrl+, returns to Settings). Auto-update correctly no-ops when disabled or no publish URL is configured. |
| 15 | Production build | TESTED | `next build` clean, 37 routes. |

## Errors encountered & fixed
- Prisma `Applicant.country` relation missing → added, re-pushed (smoke run 1).
- Sarah question duplication → acknowledgement-only LLM prompt + verbatim append.
- Evaluation timeout/JSON brittleness → balanced JSON extraction, 75 s timeout, trimmed prompt, `keep_alive`, synonym heuristic.
- `tokenHash` exposed in APIs → stripped in 5 serialisation points + regression test.
- Next.js route/page export + Suspense + strict-TS build failures → fixed iteratively.

## Remaining / blocked
See `TODO.md`. Nothing is marked TESTED without executed evidence.
