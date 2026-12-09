# FCAI – First Class AI

**AI Embassy Mock Interview & Recruitment Management Platform**
First Class Employment (Private) Limited, Sri Lanka · Product: `FCAI – First Class AI` · AI interviewer: **Sarah**

FCAI prepares overseas-employment applicants for embassy, employer and occupation-specific technical interviews.
Staff create an interview for an applicant, send a secure one-time link, and the applicant completes a voice/video
mock interview with Sarah in the browser. Answers are evaluated semantically against approved answers
(advisory AI scores — a human reviewer always finalises results).

## System components

| Component | Location | What it is |
|---|---|---|
| Central web app | `apps/web` | Next.js 14 + React + TypeScript + Tailwind + Prisma. Staff dashboard, applicants, employers, countries, jobs/occupations, visas, interviews, question bank + approved answers, AI evaluation & human review, printable PDF reports, users/roles, audit log, settings. |
| Applicant portal | `apps/web/src/app/ai-interview/[ref]` | Secure-link page: passport verification → instructions + camera/mic test + recording consent → voice/video interview with Sarah (browser speech-to-text/text-to-speech, typed fallback) → confirmation. |
| AI engine (Sarah) | `apps/web/src/lib/ai` | Provider-independent reasoning (`ollama` local / `anthropic` / `mock` offline heuristic), deterministic question-bank flow, semantic evaluation with configurable weights, interview summaries. |
| WordPress plugin | `wordpress-plugin/fcai-wordpress-plugin` (+ `.zip`) | JobApp.lk admin integration: settings, dashboard, create invitations, generate links, view/sync status & scores, logs. API key server-side only. |
| Windows desktop | `apps/desktop` → `FCAI-Setup.exe` | Electron shell with First Class branding/icon: enter the central server URL once, then sign in and use the full staff system. Secure BrowserWindow defaults + optional auto-update. (The desktop app loads the central web app; there is one source of truth for data.) |

## Quick start (local development, no paid services)

Requirement handled automatically: the app runs on **SQLite** for local dev and can switch to **PostgreSQL** for production
(change `provider` in `apps/web/prisma/schema.prisma` + `DATABASE_URL`; see `docs/DEPLOYMENT.md`). AI defaults to a local
**Ollama** model (`qwen2.5-coder:7b` is installed on the dev machine) with an offline heuristic fallback, so the system
works with zero external credentials.

```bat
cd D:\AI-Development\FCAI\apps\web
npm install
copy ..\.env.example .env        :: then set DATABASE_URL etc (a working dev .env is already provided)
npx prisma db push               :: create dev.db
npm run db:seed                  :: users, countries, employers, jobs, visas, question bank
npm run dev                      :: http://localhost:3000
```

Main admin login: **`admin@firstclassemployment.com`** (Super Administrator; password set at install via `SEED_ADMIN_PASSWORD` — on this installation it is the password requested by First Class Employment; **change it immediately in production**).
Other seeded demo accounts (`superadmin@firstclass.lk`, `admin@firstclass.lk`, `manager@firstclass.lk`, `interviewer@firstclass.lk`) use the `SEED_ADMIN_PASSWORD` value from your `.env` on a fresh seed.
Production website base: **https://fcai.firstclassemployment.com** (`APP_URL` / `INTERVIEW_LINK_BASE` in `.env`). For local-only testing you may override these to `http://localhost:3000`.

### Try the full flow
1. Sign in → **Applicants** → create an applicant (passport number required) → **Create interview & link**
   (or Interviews → New Interview; choose the job so Sarah asks occupation-specific questions).
2. Copy the secure link (`/ai-interview/FCEI-DDMMYYYY-000125?token=…`) and open it **in a separate/anonymous browser** (applicants must not be signed in as staff).
3. Enter the passport number → read instructions, test camera/mic, consent to recording → **Begin**.
4. Answer by voice (Chrome/Edge) or typing. Use **Repeat question** freely. Submit each answer; Sarah moves on.
5. On completion, staff open the interview → **Responses & Evaluation** to see scores/feedback, correct them, add remarks and **Finalise review**. **Report** tab → Print/Save as PDF.

## Tests (actually executed — see `docs/TESTING_REPORT.md`)

```bat
cd D:\AI-Development\FCAI\apps\web && npm run build     :: production build (37 routes)
set AI_PROVIDER=mock & npm start                        :: terminal 1
node D:\AI-Development\FCAI\tests\smoke-test.mjs        :: 24/24 end-to-end API checks
node D:\AI-Development\FCAI\tests\ollama-test.mjs       :: live Ollama semantic evaluation check
```

## Configuration

Copy `.env.example` (repo root) to `apps/web/.env`. Key variables: `DATABASE_URL`, `AUTH_SECRET`, `AI_PROVIDER`
(`ollama|anthropic|mock`), `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `ANTHROPIC_API_KEY`, `WORDPRESS_API_KEY`,
`INTERVIEW_LINK_BASE`, `STORAGE_*`, `SMTP_*`. **Never commit a real `.env`.** Full reference in
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Project documentation

- `docs/API.md` — REST + WordPress integration API
- `docs/USER_MANUAL.md` — staff & applicant guides
- `docs/DEPLOYMENT.md` — production (Postgres, Docker, HTTPS), WordPress install, desktop install, backup/retention
- `docs/TESTING_REPORT.md` — what was tested, results, known limitations (incl. local-LLM latency)
- `DEVELOPMENT_PROGRESS.md` · `TODO.md` · `CHANGELOG.md`

## Non-negotiable safeguards (enforced in code)
- AI scores are **advisory**; human review finalises every interview. Nothing auto-rejects an applicant.
- Approved answers are **never shown** to applicants in assessment mode; semantic evaluation credits meaning, not exact wording.
- Passport numbers are **masked** unless the role has `applicants:passport`; recordings/documents live in **private** storage behind authenticated staff APIs; interview tokens are stored **hashed** and expire.
- Visa/embassy content in the seed data is **configurable sample content** — verify it with the relevant mission/employer before live use; it is not legal advice.
- Sarah is labelled a **virtual AI interviewer**, never presented as a real person. Recording requires explicit consent.
