# FCAI deployment handoff — fcai.firstclassemployment.com

For the deployment engineer/assistant picking this up: this ZIP is the FCAI Node.js project.
Deploy the **web app (`apps/web`)** to `https://fcai.firstclassemployment.com` with HTTPS and
verify `GET /api/ai/health` returns HTTP 200.

## What’s in the ZIP
- `apps/web/` — Next.js 14 (App Router) + React + TypeScript + Prisma application (source only;
  no `node_modules`, no `.next`, no `.env`, no database file)
- `docker-compose.yml` + `apps/web/Dockerfile` — Postgres + web deployment (web on 127.0.0.1:3000)
- `.env.example` — every environment variable (copy to `apps/web/.env` on the server and fill secrets there)
- `scripts/deploy-fcai-vps.sh` — Ubuntu VPS installer (Docker, Nginx reverse proxy, Certbot HTTPS)
- `docs/DEPLOYMENT.md` — full deployment, backup and operations guide
- `apps/web/desktop-updates/` — empty dir served at `/api/desktop-updates/*` (desktop auto-update feed;
  drop `latest.yml` + `FCAI-Setup.exe` + `.blockmap` here when publishing desktop updates)

## Option A — Hostinger Business Web Hosting (Node.js + MySQL, assigned port)
The project has been adapted for this target; no Docker/Postgres needed:
```bash
# In the extracted app folder (apps/web), with hPanel MySQL credentials in apps/web/.env:
# DATABASE_URL="mysql://USER:PASSWORD@localhost:3306/DATABASE"
npm install --no-audit
npx prisma generate --schema=prisma/schema.mysql.prisma
npx prisma db push --schema=prisma/schema.mysql.prisma
npm run db:seed        # first deploy only (uses SEED_ADMIN_PASSWORD from .env; requires devDependencies installed)
npx next build         # NOTE: build script is now just `next build` (no implicit prisma generate), so the MySQL client above stays intact
# Start command (Hostinger Node panel): npm start   (package.json start = `next start`, respects the panel-assigned PORT)
```
`prisma/schema.mysql.prisma` is the MySQL variant (long text fields are `@db.Text`); the default
`prisma/schema.prisma` remains for local SQLite / VPS PostgreSQL. HTTPS is provided by Hostinger for the
fcai subdomain; verify `GET /api/ai/health` returns 200 after deploy.

## Deploy (manual equivalent of the script) — VPS/Docker path
```bash
# Node >= 20 (or Docker). Example with Docker Compose from the repo root:
cp .env.example apps/web/.env   # then EDIT secrets (see below)
docker compose up -d --build
docker compose run --rm web npx prisma db push
docker compose exec web npm run db:seed    # only on first deploy; uses SEED_ADMIN_PASSWORD from .env
# Front it with Nginx/Caddy on 443 -> 127.0.0.1:3000, server_name fcai.firstclassemployment.com
curl https://fcai.firstclassemployment.com/api/ai/health   # expect 200 {"success":true,...}
```

Without Docker:
```bash
cd apps/web && npm install --no-audit
npx prisma generate && npx prisma db push   # SQLite dev.db or Postgres via DATABASE_URL
npm run db:seed                              # first deploy only
npm run build && npm start                   # port 3000
```

## Required environment (set on the SERVER only — never commit real values)
From `.env.example`: `DATABASE_URL` (Postgres in production), `AUTH_SECRET` + `SESSION_SECRET`
(strong random), `APP_URL`/`NEXT_PUBLIC_APP_URL`/`INTERVIEW_LINK_BASE` =
`https://fcai.firstclassemployment.com[/ai-interview]`, `AI_PROVIDER` (`anthropic` recommended on a
small VPS — set `ANTHROPIC_API_KEY`; or `mock` for a basic demo; `ollama` needs a large box),
`WORDPRESS_API_KEY` (NEW strong random — give the same value to the WordPress plugin settings on
firstclassemployment.com), `SMTP_*` Hostinger (`smtp.hostinger.com:587`, user/From
`info@firstclassemployment.com`, mailbox password), optional `DIALOG_ESMS_*` + masks
(`FIRST CLASS`, `Jobapp.lk`). `SEED_ADMIN_PASSWORD` controls the seeded `admin@firstclassemployment.com`
password on first seed — set it strong, sign in, then change it in-app.

## Notes
- WordPress (with the FCAI plugin) lives on the **apex** `firstclassemployment.com`; this Node app owns the **fcai subdomain** only. Do not point the subdomain at shared PHP hosting — it needs the Node runtime (VPS/container).
- Uploads (`apps/web/uploads/`) and desktop-update files must be on writable/persistent storage.
- Health check: `GET /api/ai/health`. Login afterwards: `admin@firstclassemployment.com` (password = `SEED_ADMIN_PASSWORD` used at seed time).
