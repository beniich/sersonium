#!/usr/bin/env bash
# ==============================================================================
# SENSORIUM + Agent Orbit — Script d'installation & déploiement AlmaLinux / RHEL
# Usage: sudo bash scripts/deploy-almalinux.sh [DOMAINE]
# Exemple: sudo bash scripts/deploy-almalinux.sh sersonium.cloudindustrie.com
# ==============================================================================
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DOMAIN="${1:-}"
APP_PORT="${PORT:-3000}"

if [ "$EUID" -ne 0 ]; then
  echo "❌ Exécutez ce script en root : sudo bash scripts/deploy-almalinux.sh [DOMAINE]"
  exit 1
fi

echo "=== [1/8] Mise à jour système & outils (AlmaLinux / dnf) ==="
dnf install -y epel-release || true
dnf install -y curl git gcc-c++ make nginx policycoreutils-python-utils

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d 'v')" -lt 20 ]; then
  echo "=== [2/8] Installation Node.js 22 LTS ==="
  curl -fsSL https://rpm.nodesource.com/setup_22.x | bash -
  dnf install -y nodejs
else
  echo "=== [2/8] Node.js $(node -v) déjà installé ==="
fi

if ! command -v pm2 >/dev/null 2>&1; then
  npm install -g pm2
fi

cd "$APP_DIR"

if [ ! -f .env ]; then
  echo "❌ Fichier .env manquant dans $APP_DIR."
  echo "   Créez .env et renseignez DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, CSRF_SECRET, GEMINI_API_KEY, CORS_ALLOWED_ORIGINS."
  exit 1
fi

echo "=== [3/8] Installation des dépendances npm ==="
npm ci --no-audit --no-fund

echo "=== [4/8] Génération Prisma & synchronisation DB ==="
npx prisma generate
npx prisma db push

echo "=== [5/8] Compilation Frontend + Backend (npm run build) ==="
NODE_OPTIONS="--max-old-space-size=4096" npm run build

echo "=== [6/8] Démarrage PM2 (NODE_ENV=production) ==="
mkdir -p data logs
pm2 delete sensorium-app >/dev/null 2>&1 || true
NODE_ENV=production PORT="$APP_PORT" pm2 start dist/server.mjs --name sensorium-app --time
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true

echo "=== [7/8] Configuration Nginx Reverse Proxy & SELinux ==="
SERVER_NAME="${DOMAIN:-_}"
cat > /etc/nginx/conf.d/sensorium.conf <<EOF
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

# Autoriser Nginx à communiquer avec Node.js sur 127.0.0.1:3000 sous SELinux
if command -v setsebool >/dev/null 2>&1; then
  setsebool -P httpd_can_network_connect 1 || true
fi

# Ouvrir HTTP/HTTPS dans firewalld si actif
if systemctl is-active --quiet firewalld; then
  firewall-cmd --permanent --add-service=http || true
  firewall-cmd --permanent --add-service=https || true
  firewall-cmd --reload || true
fi

nginx -t
systemctl enable --now nginx
systemctl reload nginx

echo "=== [8/8] Vérification Santé ==="
sleep 2
curl -fsS "http://127.0.0.1:$APP_PORT/api/v1/health" && echo ""
curl -fsS "http://127.0.0.1:$APP_PORT/api/orbit-v1/health" && echo ""

if [ -n "$DOMAIN" ]; then
  echo "💡 Pour activer HTTPS (Let's Encrypt) :"
  echo "   sudo dnf install -y certbot python3-certbot-nginx"
  echo "   sudo certbot --nginx -d $DOMAIN"
fi

echo "✅ Déploiement AlmaLinux terminé !"
