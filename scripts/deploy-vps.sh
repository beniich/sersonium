#!/usr/bin/env bash
# ==============================================================================
# SENSORIUM + Agent Orbit — Script d'installation & déploiement VPS Linux (Ubuntu/Debian)
# Usage: sudo bash scripts/deploy-vps.sh [DOMAINE]
# Exemple: sudo bash scripts/deploy-vps.sh sersonium.cloudindustrie.com
# ==============================================================================
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DOMAIN="${1:-}"
APP_PORT="${PORT:-3000}"

if [ "$EUID" -ne 0 ]; then
  echo "❌ Exécutez ce script en root : sudo bash scripts/deploy-vps.sh [DOMAINE]"
  exit 1
fi

echo "=== [1/7] Mise à jour système & outils ==="
apt-get update -y
apt-get install -y curl git build-essential nginx

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d 'v')" -lt 20 ]; then
  echo "=== [2/7] Installation Node.js 22 LTS ==="
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
else
  echo "=== [2/7] Node.js $(node -v) déjà installé ==="
fi

if ! command -v pm2 >/dev/null 2>&1; then
  npm install -g pm2
fi

cd "$APP_DIR"

if [ ! -f .env ]; then
  echo "❌ Fichier .env manquant dans $APP_DIR."
  echo "   Copiez .env.example vers .env et renseignez DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, CSRF_SECRET."
  exit 1
fi

echo "=== [3/7] Installation des dépendances npm ==="
npm ci --no-audit --no-fund

echo "=== [4/7] Génération Prisma & synchronisation DB ==="
npx prisma generate
npx prisma db push

echo "=== [5/7] Compilation Frontend + Backend (npm run build) ==="
npm run build

echo "=== [6/7] Démarrage PM2 (NODE_ENV=production) ==="
mkdir -p data logs
pm2 delete sensorium-app >/dev/null 2>&1 || true
NODE_ENV=production PORT="$APP_PORT" pm2 start dist/server.mjs --name sensorium-app --time
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true

echo "=== [7/7] Configuration Nginx Reverse Proxy ==="
SERVER_NAME="${DOMAIN:-_}"
cat > /etc/nginx/sites-available/sensorium <<EOF
server {
    listen 80;
    server_name $SERVER_NAME;

    client_max_body_size 25M;

    location / {
        proxy_pass http://127.0.0.1:$APP_PORT;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
    }
}
EOF

ln -sf /etc/nginx/sites-available/sensorium /etc/nginx/sites-enabled/sensorium
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

if [ -n "$DOMAIN" ]; then
  echo "💡 Pour activer HTTPS (Let's Encrypt) :"
  echo "   apt-get install -y certbot python3-certbot-nginx && certbot --nginx -d $DOMAIN"
fi

sleep 2
echo "=== Vérification Santé ==="
curl -fsS "http://127.0.0.1:$APP_PORT/api/v1/health" && echo ""
curl -fsS "http://127.0.0.1:$APP_PORT/api/orbit-v1/health" && echo ""
echo "✅ Déploiement terminé !"
