# FCAI Deployment Guide

## 1. Central web application (production)

### Deploy to the fcai subdomain (VPS — recommended)
Prereqs: a VPS (e.g. Hostinger VPS) with DNS `fcai.firstclassemployment.com A → <VPS public IP>`,
and **no other app owning that subdomain’s web root** (if WordPress was deleted there, also purge
Hostinger/CDN cache — a cached WP homepage can keep answering 200 for a while).

```bash
git clone <your-repo-url> /opt/fcai && cd /opt/fcai
cp .env.example apps/web/.env   # set REAL secrets: AUTH_SECRET, POSTGRES_PASSWORD, SMTP (Hostinger info@),
                                # DIALOG_ESMS_* passwords if used, a NEW strong WORDPRESS_API_KEY.
                                # APP_URL/NEXT_PUBLIC_APP_URL/INTERVIEW_LINK_BASE stay https://fcai.firstclassemployment.com
                                # AI on VPS: AI_PROVIDER=anthropic (+key) recommended; ollama 7B needs a big box.
sudo bash scripts/deploy-fcai-vps.sh
curl https://fcai.firstclassemployment.com/api/ai/health   # expect 200 {provider: ...}
```

The script installs Docker + Nginx + Certbot, builds the app (Postgres + web bound to 127.0.0.1:3000),
proxies `fcai.firstclassemployment.com → 127.0.0.1:3000` with HTTPS, opens the firewall, and publishes any
desktop update artifacts found in `apps/desktop/release/` to the update feed. Afterwards: desktop URL =
`https://fcai.firstclassemployment.com`, WP plugin (on the apex) Central API base = same, interview links
already use the subdomain. **Rotate the dev `WORDPRESS_API_KEY` (`fcai-wp-dev-key-…`) before go-live** and
update the WP plugin setting to match.

Quick tunnel option for testing only: expose this PC’s server with a Cloudflare Tunnel/ngrok hostname
mapped to `fcai.firstclassemployment.com` (requires a Cloudflare/ngrok account + token) — the PC must stay on.
Recommended: PostgreSQL + a Node host behind HTTPS. Docker Compose is provided (`docker-compose.yml`, `apps/web/Dockerfile`).

```bash
# 1) Infrastructure
cp .env.example apps/web/.env   # then edit: see table below; use a real DATABASE_URL + secrets
# 2) Local/dev (SQLite, zero infra):
cd apps/web && npm install && npx prisma db push && npm run db:seed && npm run build && npm start
# 3) Production (Postgres via Docker):
docker compose up -d --build
```

**Switching SQLite → PostgreSQL:** in `apps/web/prisma/schema.prisma` set `provider = "postgresql"`, set
`DATABASE_URL="postgresql://user:pass@host:5432/fcai?schema=public"`, run `npx prisma migrate dev --name init`
(or `db push` for a fresh DB), then `npm run db:seed`. The schema uses plain strings instead of enums precisely so it
ports between SQLite and Postgres unchanged. Back up `dev.db` (SQLite) or a `pg_dump` (Postgres) on your normal schedule;
Private uploads (documents/recordings/logo/avatar) are stored under the persistent storage root (see `STORAGE_LOCAL_PATH` below — **outside** the deployed app folder, so git redeploys cannot wipe them; the old `./uploads` inside the app folder WAS wiped on every Hostinger redeploy, losing recordings/logo). Back up that storage folder with the same retention as the DB. Files uploaded before this change were lost on redeploy and must be re-uploaded/re-recorded.

### Environment variables (`apps/web/.env`)
| Variable | Purpose / notes |
|---|---|
| `DATABASE_URL` | SQLite file for dev; Postgres URL for production. |
| `AUTH_SECRET` / `SESSION_SECRET` | ≥32-char random secrets; JWT signing. **Required in production.** |
| `APP_URL`, `NEXT_PUBLIC_APP_URL` | Public base URL of the web app. |
| `INTERVIEW_LINK_BASE` | Base for applicant links: `https://fcai.firstclassemployment.com/ai-interview`. Defaults to `NEXT_PUBLIC_APP_URL/ai-interview`. |
| `AI_PROVIDER` | `ollama` (default dev) · `anthropic` · `mock` (offline heuristic, dev only). |
| `OLLAMA_BASE_URL`, `OLLAMA_MODEL` | e.g. `http://localhost:11434`, `qwen2.5-coder:7b`. Ollama is reasoning-only (no voice). |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Optional cloud reasoning provider. |
| `SPEECH_TO_TEXT_API_KEY`, `TEXT_TO_SPEECH_API_KEY` | Reserved for hosted speech providers; blank = browser-native Web Speech (Chrome/Edge). |
| `SMTP_HOST/PORT/USERNAME/PASSWORD` (+ `SMTP_FROM`) | Hostinger email defaults: `smtp.hostinger.com` : `587` (STARTTLS; or `465` SSL), username = full mailbox address, password = that mailbox's password, From = `First Class Employment <admin@firstclassemployment.com>`. Blank host = no email sending (links shown in admin UI for manual sending). Verify anytime with `node tests/hostinger-smtp-test.mjs` (reads `apps/web/.env`, sends a test mail to the mailbox itself). Ensure SPF/DKIM for the domain in Hostinger DNS to avoid spam folder placement. |
| `STORAGE_PROVIDER`, `STORAGE_LOCAL_PATH` | Private local storage. **Absolute path recommended on the server** (e.g. `/home/<user>/fcai-storage/uploads` in the Hostinger panel env). A relative value (default `./uploads`) is resolved under `<home>/fcai-storage/uploads` — outside the app folder so redeploys don't wipe it; reads fall back to the legacy app-dir `uploads/` for pre-change files. Object storage (S3-compatible) fields are reserved: `STORAGE_ACCESS_KEY/SECRET_KEY/BUCKET`. |
| `WORDPRESS_API_KEY` | Shared secret for the JobApp.lk plugin (`X-FCAI-API-Key`). Rotate in `.env` **and** WordPress settings together. |
| `INTERVIEW_TOKEN_TTL_HOURS`, `RECORDING_RETENTION_DAYS` | Link validity (default 72h). Retention is enforced operationally — purge old files per your policy. |

Put the app behind **HTTPS** (required for camera/mic in browsers and to protect tokens/passport data).
Set secure cookies automatically in production (`NODE_ENV=production`).

## 2. AI provider notes (honest performance)
- **Ollama local (tested with `qwen2.5-coder:7b` on the dev Windows machine):** structured semantic evaluation took
  ~55 s for one answer (cold) — functional, but slow for live interviews. For snappy live use pick a faster local model
  (e.g. a 3B-class instruct model) or Anthropic. Evaluation calls time out gracefully to the labelled heuristic engine;
  the model is kept warm (`keep_alive: 30m`) between answers. See `docs/TESTING_REPORT.md`.
- **Anthropic:** set `AI_PROVIDER=anthropic` + key. Same prompt/response contract.
- **Mock:** deterministic offline heuristic (token-overlap vs approved key points + synonym groups). Development/demos only.

## 3. WordPress plugin (installed on firstclassemployment.com)

> **Domain topology (decided):** WordPress stays on the apex `https://firstclassemployment.com`;
> FCAI runs on **`https://fcai.firstclassemployment.com`**. All FCAI URLs are configured for the
> subdomain: `APP_URL`/`INTERVIEW_LINK_BASE=https://fcai.firstclassemployment.com[/ai-interview]`,
> desktop default server URL, WP plugin Central API base URL, and Dialog delivery-report URL.
> DNS/hosting must point the `fcai` subdomain to the FCAI Node server (with HTTPS) — until then,
> production URLs will 404 and local testing should use `http://localhost:3000`.
> The “WORDPRESS · WordPress integration (firstclassemployment.com)” row in FCAI → Settings is a
> descriptive DB record only; live values are the WP plugin's Central API base URL
> (`https://fcai.firstclassemployment.com`) + `WORDPRESS_API_KEY` (must match server `.env`).
> Email domains are unaffected: mailboxes stay `@firstclassemployment.com` (info@/admin@).

## 3. WordPress plugin (JobApp.lk)
1. Zip is `wordpress-plugin/fcai-wordpress-plugin.zip` → WP Admin → Plugins → Add New → Upload → Activate.
   (Or upload the `fcai-wordpress-plugin/` folder to `wp-content/plugins/`.)
2. FCAI → Settings: **Central FCAI API base URL** = scheme+host of the central app (no path), **API key** =
   `WORDPRESS_API_KEY`. Save. The key never appears in frontend JS.
3. Optional: assign the **FCAI Manager** role to job consultants; Administrators also get access.
4. FCAI → Create Interview to generate applicant links. Requires PHP ≥ 7.4, WP ≥ 5.8. (No PHP runtime was available
   on the dev machine to lint-execute it — see known limitations.)

## 4. Windows desktop app
`FCAI-Setup.exe` (built by electron-builder, NSIS): install per-user, create shortcuts “FCAI - First Class AI”.
On first launch enter the central URL (HTTPS in production), Test connection, Save & open. Rebuild after changes:
`cd apps/desktop && npm install && npm run dist`. **Single-click in-app updates:** the build publishes to a generic
feed at `https://fcai.firstclassemployment.com/api/desktop-updates`, which FCAI itself serves via
`GET /api/desktop-updates/[latest.yml|FCAI-Setup.exe|FCAI-Setup.exe.blockmap]` from `<server>/desktop-updates/`
(env `DESKTOP_UPDATE_DIR` overrides the directory). After each desktop build, copy `release/latest.yml`,
`FCAI-Setup.exe` and the `.blockmap` into that directory on the server (bump `version` in `apps/desktop/package.json`
first) — staff then use Settings → Desktop updates → *Check for updates* → *Install update* (or enable the
startup check). For local testing set a PC’s feed URL to `http://localhost:3000/api/desktop-updates`.
Code-sign the installer with your company certificate for SmartScreen trust.

## 5. Operations checklist
- Change the `admin@firstclassemployment.com` password (and all seeded demo passwords) immediately after first sign-in; disable unused demo accounts.
- Restrict `uploads/` + DB backups to authorised staff; recordings/documents are never served publicly.
- Review the Audit Log regularly; rotate `WORDPRESS_API_KEY`/`AUTH_SECRET` on staff changes.
- Verify seeded country/visa/employer texts against the actual missions/employers before go-live (they are labelled
  sample/configurable content, not legal advice), then maintain them in the admin UI.
- Privacy: publish your privacy notice for applicants (what is recorded, why, retention, rights) and keep consent wording consistent with it.
