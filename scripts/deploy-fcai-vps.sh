#!/usr/bin/env bash
# FCAI VPS deployment for https://fcai.firstclassemployment.com (Ubuntu 22.04/24.04)
# Run AS ROOT (or sudo) from a checkout of this repo, e.g. /opt/fcai:
#   sudo bash scripts/deploy-fcai-vps.sh
# Prerequisites:
#   - DNS: fcai.firstclassemployment.com A record -> THIS server's public IP
#   - apps/web/.env prepared from .env.example with REAL secrets (AUTH_SECRET, POSTGRES_PASSWORD,
#     SMTP_HOSTING info@ mailbox password, DIALOG_ESMS_* if used, WORDPRESS_API_KEY strong random).
#     AI on a small VPS: set AI_PROVIDER=anthropic (+ANTHROPIC_API_KEY) or mock; local Ollama 7B is heavy.
set -euo pipefail
cd "$(dirname "$0")/.."
DOMAIN="fcai.firstclassemployment.com"
echo "== FCAI deploy to https://${DOMAIN} =="

if [ ! -f apps/web/.env ]; then
  echo "ERROR: apps/web/.env not found. Copy .env.example to apps/web/.env and set real secrets first." >&2
  exit 1
fi

# 1) Docker + Compose
if ! command -v docker >/dev/null 2>&1; then
  apt-get update -y && apt-get install -y docker.io docker-compose-v2 nginx certbot python3-certbot-nginx ufw curl git
  systemctl enable --now docker nginx
fi

# 2) Build + start (Postgres + web on 127.0.0.1:3000 only; nginx fronts it)
docker compose pull db || true
docker compose build web
docker compose up -d db
# Fresh DB? initialise schema + seed (idempotent-ish: db push is safe on an existing DB)
docker compose run --rm web npx prisma db push
docker compose up -d web

# 3) Nginx reverse proxy + HTTPS
cat > "/etc/nginx/sites-available/${DOMAIN}" <<'NGINX'
server {
    listen 80;
    server_name fcai.firstclassemployment.com;
    client_max_body_size 60m;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 180s;
    }
}
NGINX
ln -sf "/etc/nginx/sites-available/${DOMAIN}" "/etc/nginx/sites-enabled/${DOMAIN}"
nginx -t && systemctl reload nginx
certbot --nginx -d "${DOMAIN}" --non-interactive --agree-tos --redirect || echo "certbot failed - check DNS points here, then re-run: sudo certbot --nginx -d ${DOMAIN}"

# 4) Firewall
ufw allow OpenSSH || true
ufw allow 'Nginx Full' || true
ufw --force enable || true

# 5) Desktop update feed artifacts (optional): if a desktop build exists, publish it
if [ -f apps/desktop/release/latest.yml ]; then
  mkdir -p apps/web/desktop-updates
  cp apps/desktop/release/latest.yml apps/desktop/release/FCAI-Setup.exe apps/desktop/release/FCAI-Setup.exe.blockmap apps/web/desktop-updates/
  echo "Desktop update feed published to apps/web/desktop-updates/"
fi

echo "== Verify =="
sleep 3
curl -fsS "http://127.0.0.1:3000/api/ai/health" || true
curl -fsS "https://${DOMAIN}/api/ai/health" || echo "Public HTTPS check failed - DNS may still be propagating."
echo "Done. Sign in at https://${DOMAIN} with admin@firstclassemployment.com"
