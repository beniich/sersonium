#!/usr/bin/env bash
# ==============================================================================
# SENSORIUM — Déploiement Production AlmaLinux 8/9 (Docker Compose + Nginx + SSL)
# ==============================================================================
# Usage :
#   sudo bash scripts/setup-almalinux-docker.sh [DOMAINE] [EMAIL_CERTBOT]
#
# Exemples :
#   sudo bash scripts/setup-almalinux-docker.sh sersonium.cloudindustrie.com
#   sudo bash scripts/setup-almalinux-docker.sh sersonium.cloudindustrie.com admin@cloudindustrie.com
# ==============================================================================
set -Eeuo pipefail

DOMAIN="${1:-sersonium.cloudindustrie.com}"
CERTBOT_EMAIL="${2:-}"
APP_DIR="${APP_DIR:-/opt/sersonium}"
REPO_URL="${REPO_URL:-https://github.com/beniich/sersonium.git}"
OWNER="${SUDO_USER:-root}"

log() { printf '\n==> %s\n' "$*"; }
die() { printf 'ERREUR: %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "Exécute ce script en root : sudo bash $0 $*"
grep -qiE 'almalinux|rocky|centos|rhel' /etc/os-release || echo "⚠️  OS non-RHEL détecté — poursuite."

# ------------------------------------------------------------------------------
# 1. Prérequis système & Firewall
# ------------------------------------------------------------------------------
log "[1/9] Mise à jour & prérequis système"
dnf install -y git curl wget nano dnf-plugins-core openssl
if [[ "$(systemctl is-enabled firewalld 2>/dev/null || true)" == "masked" ]]; then
  echo "ℹ️  firewalld est masqué (CSF/iptables probable) — configuration firewalld ignorée."
  if command -v csf >/dev/null 2>&1; then
    if grep -q '^DOCKER = "0"' /etc/csf/csf.conf 2>/dev/null; then
      sed -i 's/^DOCKER = "0"/DOCKER = "1"/' /etc/csf/csf.conf
      csf -r || true
      echo "✅ CSF : option DOCKER=\"1\" activée pour autoriser le pont Docker."
    fi
    echo "ℹ️  CSF détecté : assure-toi que les ports 22, 80, 443 sont ouverts dans /etc/csf/csf.conf (TCP_IN)."
  fi
else
  dnf install -y firewalld
  systemctl enable --now firewalld
  firewall-cmd --permanent --add-service=ssh || true
  firewall-cmd --permanent --add-service=http
  firewall-cmd --permanent --add-service=https
  firewall-cmd --reload
fi

# ------------------------------------------------------------------------------
# 2. Docker & Docker Compose
# ------------------------------------------------------------------------------
log "[2/9] Installation de Docker + Docker Compose"
if ! rpm -q docker-ce >/dev/null 2>&1 || ! systemctl list-unit-files docker.service 2>/dev/null | grep -q 'docker\.service'; then
  dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
  dnf install -y --allowerasing docker-ce docker-ce-cli containerd.io docker-compose-plugin
fi
systemctl enable --now docker
docker --version
docker compose version

# ------------------------------------------------------------------------------
# 3. Clone / Mise à jour du dépôt
# ------------------------------------------------------------------------------
log "[3/9] Préparation du dépôt dans ${APP_DIR}"
mkdir -p "$(dirname "$APP_DIR")"
if [[ -d "${APP_DIR}/.git" ]]; then
  git -C "$APP_DIR" pull --ff-only
else
  [[ ! -e "$APP_DIR" || -z "$(ls -A "$APP_DIR" 2>/dev/null)" ]] || die "${APP_DIR} existe déjà et n'est pas un dépôt git."
  git clone "$REPO_URL" "$APP_DIR"
fi
chown -R "${OWNER}:${OWNER}" "$APP_DIR"
cd "$APP_DIR"

# ------------------------------------------------------------------------------
# 4. Génération automatique du .env et override Compose
# ------------------------------------------------------------------------------
log "[4/9] Configuration de ${APP_DIR}/.env"
if [[ ! -f "${APP_DIR}/.env" ]]; then
  cat > "${APP_DIR}/.env" <<EOF
NODE_ENV=production
PORT=3000
APP_URL=https://${DOMAIN}

# Base PostgreSQL (Docker Compose)
DATABASE_URL=postgresql://sensorium_user:sensorium_secret_2026@postgres:5432/sensorium_db?schema=public

# Secrets cryptographiques générés automatiquement
JWT_ACCESS_SECRET=$(openssl rand -hex 64)
JWT_REFRESH_SECRET=$(openssl rand -hex 64)
CSRF_SECRET=$(openssl rand -hex 64)
ENCRYPTION_KEY=$(openssl rand -hex 32)
EDGE_SECRET=$(openssl rand -hex 32)
UEM_AGENT_API_KEY=$(openssl rand -hex 32)

COOKIE_SECURE=true
CORS_ALLOWED_ORIGINS=https://${DOMAIN}

# Redis & MinIO (Docker Compose)
REDIS_URL=redis://redis:6379
MINIO_ENDPOINT=http://minio:9000
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY=minioadmin_secret_2026
MINIO_DEFAULT_BUCKET=sensorium-vault

# Clés optionnelles (IA Gemini / PayPal / Google OAuth)
GEMINI_API_KEY=${GEMINI_API_KEY:-}
GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID:-}
GOOGLE_CLIENT_SECRET=${GOOGLE_CLIENT_SECRET:-}
PAYPAL_MODE=${PAYPAL_MODE:-sandbox}
PAYPAL_CLIENT_ID=${PAYPAL_CLIENT_ID:-}
PAYPAL_CLIENT_SECRET=${PAYPAL_CLIENT_SECRET:-}
EOF
  chown "${OWNER}:${OWNER}" "${APP_DIR}/.env"
  chmod 600 "${APP_DIR}/.env"
  echo "✅ Fichier .env généré avec secrets aléatoires."
else
  echo "ℹ️  ${APP_DIR}/.env déjà présent — conservé."
fi

if [[ ! -f "${APP_DIR}/docker-compose.override.yml" ]]; then
  cat > "${APP_DIR}/docker-compose.override.yml" <<'EOF'
services:
  sensorium-app:
    env_file:
      - .env
EOF
  chown "${OWNER}:${OWNER}" "${APP_DIR}/docker-compose.override.yml"
fi

# ------------------------------------------------------------------------------
# 5. Lancement de la stack Docker Compose
# ------------------------------------------------------------------------------
log "[5/9] Build & démarrage Docker Compose"
docker compose up -d --build
docker compose exec -T sensorium-app npx prisma db push --skip-generate || true
docker compose ps

# ------------------------------------------------------------------------------
# 6. Installation & configuration Nginx / Apache (+ SELinux)
# ------------------------------------------------------------------------------
log "[6/9] Configuration Reverse Proxy & SELinux"
if command -v setsebool >/dev/null 2>&1; then
  setsebool -P httpd_can_network_connect 1 || true
fi

USE_NGINX=true
if systemctl is-active --quiet httpd 2>/dev/null && ! systemctl is-active --quiet nginx 2>/dev/null; then
  USE_NGINX=false
  echo "ℹ️  Apache (httpd / CWP) est actif sur le port 80 — configuration du proxy Apache."
  APACHE_CONF_DIR="/etc/httpd/conf.d"
  [[ -d /usr/local/apache/conf.d ]] && APACHE_CONF_DIR="/usr/local/apache/conf.d"
  cat > "${APACHE_CONF_DIR}/${DOMAIN}.proxy.conf" <<EOF
<VirtualHost *:80>
    ServerName ${DOMAIN}
    ProxyPreserveHost On
    ProxyRequests Off
    ProxyPass / http://127.0.0.1:3000/
    ProxyPassReverse / http://127.0.0.1:3000/
    RewriteEngine On
    RewriteCond %{HTTP:Upgrade} websocket [NC]
    RewriteCond %{HTTP:Connection} upgrade [NC]
    RewriteRule ^/?(.*) "ws://127.0.0.1:3000/\$1" [P,L]
</VirtualHost>
EOF
  if command -v httpd >/dev/null 2>&1; then
    httpd -t && systemctl reload httpd
  elif [[ -x /usr/local/apache/bin/apachectl ]]; then
    /usr/local/apache/bin/apachectl -t && systemctl reload httpd
  else
    systemctl reload httpd
  fi
else
  dnf install -y nginx
  systemctl enable --now nginx
  cat > "/etc/nginx/conf.d/${DOMAIN}.conf" <<EOF
server {
    listen 80;
    server_name ${DOMAIN};

    client_max_body_size 50M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 86400;
    }
}
EOF
  nginx -t && systemctl reload nginx
fi

# ------------------------------------------------------------------------------
# 7. Certbot HTTPS (Let's Encrypt)
# ------------------------------------------------------------------------------
log "[7/9] Installation de Certbot"
if [[ "$USE_NGINX" == "true" ]]; then
  dnf install -y certbot python3-certbot-nginx
  if [[ -n "$CERTBOT_EMAIL" ]]; then
    certbot --nginx --non-interactive --agree-tos -m "$CERTBOT_EMAIL" -d "$DOMAIN" --redirect || {
      echo "⚠️  Certbot a échoué (vérifiez que le DNS A de ${DOMAIN} pointe vers ce serveur)."
    }
  else
    echo "ℹ️  Aucun email Certbot passé : lance ensuite manuellement :"
    echo "    sudo certbot --nginx -d ${DOMAIN}"
  fi
else
  echo "ℹ️  Proxy Apache/CWP configuré : active SSL via CWP AutoSSL pour ${DOMAIN}."
fi

# ------------------------------------------------------------------------------
# 8. Service systemd (reboot) & Timer auto-déploiement (commit GitHub)
# ------------------------------------------------------------------------------
log "[8/9] Création des services systemd (reboot + auto-deploy sur commit)"
chmod +x "${APP_DIR}/scripts/autodeploy.sh" 2>/dev/null || true

cat > /etc/systemd/system/sersonium.service <<EOF
[Unit]
Description=Sersonium Application (Docker Compose)
Requires=docker.service
After=docker.service network-online.target csf.service
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=${APP_DIR}
ExecStart=/usr/bin/docker compose up -d
ExecStop=/usr/bin/docker compose down
TimeoutStartSec=0

[Install]
WantedBy=multi-user.target
EOF

cat > /etc/systemd/system/sersonium-autodeploy.service <<EOF
[Unit]
Description=Sersonium Auto-Deploy on GitHub Commit
After=docker.service network-online.target
Requires=docker.service

[Service]
Type=oneshot
WorkingDirectory=${APP_DIR}
ExecStart=/usr/bin/env bash ${APP_DIR}/scripts/autodeploy.sh
EOF

cat > /etc/systemd/system/sersonium-autodeploy.timer <<EOF
[Unit]
Description=Check origin/main every 2 minutes for new Sersonium commits

[Timer]
OnBootSec=1min
OnUnitActiveSec=2min
Unit=sersonium-autodeploy.service

[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable sersonium.service
systemctl enable --now sersonium-autodeploy.timer

# ------------------------------------------------------------------------------
# 9. Vérification finale
# ------------------------------------------------------------------------------
log "[9/9] Vérification locale"
sleep 3
curl -fsS http://127.0.0.1:3000/api/orbit-v1/health && echo "" || echo "⚠️  L'app démarre encore — vérifie avec : cd ${APP_DIR} && docker compose logs -f sensorium-app"

echo ""
echo "=================================================================="
echo " ✅ Déploiement terminé !"
echo " Dossier   : ${APP_DIR}"
echo " URL       : https://${DOMAIN}"
echo " Logs      : cd ${APP_DIR} && docker compose logs -f sensorium-app"
echo " HTTPS     : sudo certbot --nginx -d ${DOMAIN}"
echo "=================================================================="
