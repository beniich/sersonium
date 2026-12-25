#!/usr/bin/env bash
# ==============================================================================
# SENSORIUM + Agent Orbit — Configuration AlmaLinux 8/9 + CWP Panel + Application
# ==============================================================================
# Usage :
#   sudo bash scripts/setup-almalinux-cwp.sh <DOMAINE_APP> [HOSTNAME_CWP] [PHASE]
#
# Exemples :
#   # Étape 1 : Installer CWP (puis reboot)
#   sudo bash scripts/setup-almalinux-cwp.sh sersonium.cloudindustrie.com srv1.cloudindustrie.com cwp
#
#   # Étape 2 (après reboot) : Installer & démarrer l'application SENSORIUM
#   sudo bash scripts/setup-almalinux-cwp.sh sersonium.cloudindustrie.com srv1.cloudindustrie.com app
#
#   # Mode auto (par défaut : installe CWP s'il est absent, sinon déploie l'app)
#   sudo bash scripts/setup-almalinux-cwp.sh sersonium.cloudindustrie.com srv1.cloudindustrie.com
#
# Variables d'environnement optionnelles :
#   APP_DIR=/var/www/sensorium-orbit
#   REPO_URL=https://github.com/beniich/sersonium.git
#   APP_PORT=3000
# ==============================================================================
set -Eeuo pipefail

APP_DOMAIN="${1:-}"
CWP_HOSTNAME="${2:-}"
PHASE="${3:-auto}"

APP_DIR="${APP_DIR:-/var/www/sensorium-orbit}"
REPO_URL="${REPO_URL:-https://github.com/beniich/sersonium.git}"
APP_PORT="${APP_PORT:-3000}"

if [ "$EUID" -ne 0 ]; then
  echo "❌ Ce script doit être exécuté en root : sudo bash $0 <DOMAINE_APP> [HOSTNAME_CWP] [cwp|app|auto]"
  exit 1
fi

if [ -z "$APP_DOMAIN" ]; then
  echo "❌ Domaine de l'application manquant."
  echo "   Usage : sudo bash $0 sersonium.cloudindustrie.com srv1.cloudindustrie.com [cwp|app|auto]"
  exit 1
fi

if [ "$APP_PORT" = "80" ] || [ "$APP_PORT" = "443" ]; then
  echo "❌ APP_PORT=${APP_PORT} entre en conflit avec Apache/Nginx géré par CWP (80/443). Utilisez un port interne (ex: 3000)."
  exit 1
fi

if [ -z "$CWP_HOSTNAME" ]; then
  # CWP exige un FQDN distinct du domaine principal de l'application
  CWP_HOSTNAME="srv1.${APP_DOMAIN}"
fi
# Détection AlmaLinux 8 / 9
OS_ID="unknown"
OS_VER="0"
if [ -f /etc/os-release ]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  OS_ID="${ID:-unknown}"
  OS_VER="${VERSION_ID:-0}"
fi
OS_MAJOR="${OS_VER%%.*}"

echo "=================================================================="
echo " SENSORIUM + CWP Installer — OS: ${OS_ID} ${OS_VER}"
echo " Domaine App  : ${APP_DOMAIN}"
echo " Hostname CWP : ${CWP_HOSTNAME}"
echo " Dossier App  : ${APP_DIR}"
echo " Port Node.js : ${APP_PORT}"
echo " Phase        : ${PHASE}"
echo "=================================================================="

if [ "$OS_ID" != "almalinux" ] && [ "$OS_ID" != "rocky" ] && [ "$OS_ID" != "centos" ]; then
  echo "⚠️  Attention : OS détecté = ${OS_ID}. CWP est officiellement conçu pour AlmaLinux 8/9."
fi

is_cwp_installed() {
  systemctl is-active --quiet cwpsrv 2>/dev/null
}

install_cwp() {
  if is_cwp_installed; then
    echo "ℹ️  CWP Panel est déjà installé dans /usr/local/cwpsrv — étape ignorée (idempotent)."
    return 0
  fi

  if rpm -q httpd >/dev/null 2>&1 || rpm -q nginx >/dev/null 2>&1; then
    echo "❌ Apache (httpd) ou Nginx est déjà installé sur ce serveur."
    echo "   CWP exige un AlmaLinux minimal fraîchement installé sans serveur web existant."
    exit 1
  fi

  echo ""
  echo "=== [CWP 1/5] Vérification des prérequis serveur ==="
  RAM_MB="$(free -m | awk '/^Mem:/{print $2}')"
  echo "RAM détectée : ${RAM_MB} Mo"
  if [ "$RAM_MB" -lt 1800 ]; then
    echo "⚠️  CWP recommande au moins 2 Go de RAM (4 Go recommandés avec build Node.js)."
  fi

  # Création d'un swap de 2 Go s'il n'y en a pas (évite les OOM pendant vite build)
  if [ "$(free -m | awk '/^Swap:/{print $2}')" -lt 512 ] && [ ! -f /swapfile ]; then
    echo "=== [CWP 1b] Création d'un fichier swap de 2 Go ==="
    fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
    chmod 600 /swapfile
    mkswap /swapfile
    swapon /swapfile
    if ! grep -q '^/swapfile ' /etc/fstab; then
      echo "/swapfile swap swap defaults 0 0" >> /etc/fstab
    fi
  fi

  echo "=== [CWP 2/5] Configuration du Hostname FQDN : ${CWP_HOSTNAME} ==="
  hostnamectl set-hostname "${CWP_HOSTNAME}"

  echo "=== [CWP 3/5] Mise à jour du système AlmaLinux ==="
  dnf -y install epel-release || true
  dnf -y install curl wget tar git
  dnf -y update

  echo "=== [CWP 4/5] Désactivation de SELinux (requis par CWP) ==="
  if [ -f /etc/selinux/config ]; then
    sed -i 's/^SELINUX=.*/SELINUX=disabled/' /etc/selinux/config || true
  fi
  if command -v setenforce >/dev/null 2>&1; then
    setenforce 0 || true
  fi

  echo "=== [CWP 5/5] Téléchargement & Installation de Control Web Panel (CWP) ==="
  cd /usr/local/src
  rm -f cwp-latest
  curl -fLo cwp-latest https://centos-webpanel.com/cwp-latest
  if ! sh cwp-latest; then
    echo "⚠️  L'installateur CWP a renvoyé un code de sortie non-zéro — vérification de l'état réel de cwpsrv..."
  fi
  if ! systemctl is-active --quiet cwpsrv && ! systemctl is-enabled --quiet cwpsrv; then
    echo "❌ Le service cwpsrv n'est pas actif/installé : installation CWP incomplète."
    exit 1
  fi

  SERVER_IP="$(hostname -I | awk '{print $1}')"
  echo ""
  echo "=================================================================="
  echo "✅ CWP Panel installé avec succès !"
  echo "   Admin HTTP  : http://${SERVER_IP}:2030"
  echo "   Admin HTTPS : https://${SERVER_IP}:2031"
  echo "   Identifiant : root (mot de passe root du serveur)"
  echo ""
  echo "⚠️  ÉTAPE OBLIGATOIRE : redémarrez le serveur maintenant :"
  echo "   reboot"
  echo ""
  echo "   Puis, après redémarrage, lancez la phase application :"
  echo "   sudo bash $0 ${APP_DOMAIN} ${CWP_HOSTNAME} app"
  echo "=================================================================="
}

configure_cwp_proxy_templates() {
  echo "=== [APP 6/7] Génération des configurations Reverse Proxy pour CWP ==="
  mkdir -p "${APP_DIR}/deploy/cwp"

  # 1. Template Apache (VirtualHost standard CWP)
  cat > "${APP_DIR}/deploy/cwp/${APP_DOMAIN}.apache.proxy.conf" <<EOF
# À inclure dans CWP : WebServer Settings -> WebServer Conf Editor -> Apache vhost de ${APP_DOMAIN}
# (ou via un include personnalisé dans /usr/local/apache/conf.d/vhosts/${APP_DOMAIN}.conf)
# Assurez-vous que les modules mod_proxy, mod_proxy_http et mod_proxy_wstunnel sont actifs.

ProxyPreserveHost On
ProxyRequests Off

RewriteEngine On
RewriteCond %{HTTP:Upgrade} =websocket [NC]
RewriteRule /(.*) ws://127.0.0.1:${APP_PORT}/\$1 [P,L]

ProxyPass / http://127.0.0.1:${APP_PORT}/
ProxyPassReverse / http://127.0.0.1:${APP_PORT}/

RequestHeader set X-Forwarded-Proto "https" expr=%{HTTPS}==on
RequestHeader set X-Forwarded-Proto "http" expr=%{HTTPS}!=on
EOF

  # 2. Template Nginx Reverse Proxy (si vous utilisez le mode Nginx + Apache dans CWP)
  cat > "${APP_DIR}/deploy/cwp/${APP_DOMAIN}.nginx.proxy.conf" <<EOF
# À utiliser dans CWP : WebServer Settings -> WebServer Domain Conf -> Nginx proxy pour ${APP_DOMAIN}
location / {
    proxy_pass http://127.0.0.1:${APP_PORT};
    proxy_http_version 1.1;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_read_timeout 120s;
    client_max_body_size 25M;
}
EOF

  # Si le vhost Nginx CWP existe déjà, on crée un fichier include prêt à l'emploi
  if [ -d /etc/nginx/conf.d/vhosts ]; then
    echo "ℹ️  Dossier Nginx CWP détecté : /etc/nginx/conf.d/vhosts"
    echo "   Modèles générés dans : ${APP_DIR}/deploy/cwp/"
  fi

  # SELinux : autoriser httpd/nginx à proxifier vers 127.0.0.1:${APP_PORT}
  if command -v getenforce >/dev/null 2>&1; then
    SELINUX_STATE="$(getenforce 2>/dev/null || echo 'Unknown')"
    echo "SELinux mode : ${SELINUX_STATE}"
    if [ "${SELINUX_STATE}" != "Disabled" ] && command -v setsebool >/dev/null 2>&1; then
      setsebool -P httpd_can_network_connect 1 || true
    fi
  fi

  # Validation non destructive des configs Apache / Nginx si présentes
  if command -v httpd >/dev/null 2>&1; then
    httpd -t || echo "⚠️  Vérifiez la configuration Apache dans CWP (httpd -t)."
  fi
  if command -v nginx >/dev/null 2>&1; then
    nginx -t || echo "⚠️  Vérifiez la configuration Nginx dans CWP (nginx -t)."
  fi

  # Ouverture des ports CWP et Web dans CSF si présent (sans exposer le port Node 3000 publiquement)
  if command -v csf >/dev/null 2>&1; then
    echo "ℹ️  Pare-feu CSF détecté (CWP gère déjà les ports 80, 443, 2030, 2031)."
    csf -r >/dev/null 2>&1 || true
  fi
}

install_app() {
  echo ""
  echo "=== [APP 1/7] Vérification & Installation de Node.js 22 LTS + PM2 ==="
  dnf -y install curl git gcc-c++ make

  if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d 'v')" -lt 20 ]; then
    curl -fsSL https://rpm.nodesource.com/setup_22.x | bash -
    dnf -y install nodejs
  else
    echo "Node.js $(node -v) déjà installé."
  fi

  if ! command -v pm2 >/dev/null 2>&1; then
    npm install -g pm2
  fi

  echo "=== [APP 2/7] Récupération du code source dans ${APP_DIR} ==="
  mkdir -p "${APP_DIR}"
  if [ ! -d "${APP_DIR}/.git" ]; then
    # Si le script est lancé depuis un clone déjà existant, on l'utilise directement
    SCRIPT_REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
    if [ -f "${SCRIPT_REPO_DIR}/package.json" ] && [ "${SCRIPT_REPO_DIR}" != "${APP_DIR}" ]; then
      cp -a "${SCRIPT_REPO_DIR}/." "${APP_DIR}/"
    elif [ -z "$(ls -A "${APP_DIR}")" ]; then
      git clone "${REPO_URL}" "${APP_DIR}"
    else
      echo "❌ ${APP_DIR} n'est pas vide et ne contient pas de dépôt git."
      exit 1
    fi
  else
    if ! git -c safe.directory="${APP_DIR}" -C "${APP_DIR}" pull --ff-only; then
      echo "❌ git pull --ff-only a échoué dans ${APP_DIR} (modifications locales ou divergence)."
      echo "   Résolvez avec : git -C ${APP_DIR} status"
      exit 1
    fi
  fi

  cd "${APP_DIR}"

  echo "=== [APP 3/7] Vérification du fichier .env ==="
  if [ ! -f "${APP_DIR}/.env" ]; then
    JWT_A="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
    JWT_R="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
    CSRF_S="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
    ENV_DB_URL="${DATABASE_URL:-postgresql://USER:PASSWORD@HOST:5432/DBNAME?sslmode=require}"
    ENV_GEMINI_KEY="${GEMINI_API_KEY:-}"
    cat > "${APP_DIR}/.env" <<EOF
NODE_ENV="production"
PORT="${APP_PORT}"
APP_URL="https://${APP_DOMAIN}"
COOKIE_SECURE="true"
CORS_ALLOWED_ORIGINS="https://${APP_DOMAIN}"

# Secrets cryptographiques générés automatiquement
JWT_ACCESS_SECRET="${JWT_A}"
JWT_REFRESH_SECRET="${JWT_R}"
CSRF_SECRET="${CSRF_S}"

# ⚠️ Renseignez votre base PostgreSQL (Neon / PostgreSQL local) et vos clés API :
DATABASE_URL="${ENV_DB_URL}"
GEMINI_API_KEY="${ENV_GEMINI_KEY}"

# Optionnel : Google OAuth / PayPal
GOOGLE_CLIENT_ID="${GOOGLE_CLIENT_ID:-}"
GOOGLE_CLIENT_SECRET="${GOOGLE_CLIENT_SECRET:-}"
PAYPAL_MODE="${PAYPAL_MODE:-sandbox}"
PAYPAL_CLIENT_ID="${PAYPAL_CLIENT_ID:-}"
PAYPAL_CLIENT_SECRET="${PAYPAL_CLIENT_SECRET:-}"
EOF
    ENV_OWNER="${SUDO_USER:-${USER:-root}}"
    chown "${ENV_OWNER}:${ENV_OWNER}" "${APP_DIR}/.env"
    chmod 600 "${APP_DIR}/.env"
    if [ -z "${DATABASE_URL:-}" ]; then
      echo ""
      echo "⚠️  Fichier ${APP_DIR}/.env créé avec des secrets JWT/CSRF sécurisés."
      echo "   Éditez ${APP_DIR}/.env pour renseigner DATABASE_URL (et GEMINI_API_KEY), puis relancez :"
      echo "   sudo -E bash $0 ${APP_DOMAIN} ${CWP_HOSTNAME} app"
      exit 0
    fi
  fi

  if grep -q "USER:PASSWORD@HOST:5432/DBNAME" "${APP_DIR}/.env"; then
    echo "❌ ${APP_DIR}/.env contient encore le placeholder DATABASE_URL."
    echo "   Éditez-le avec : nano ${APP_DIR}/.env"
    exit 1
  fi

  echo "=== [APP 4/7] Installation npm & Synchronisation Prisma ==="
  npm ci --no-audit --no-fund
  npx prisma generate
  npx prisma db push

  echo "=== [APP 5/7] Build Production Frontend + Backend ==="
  NODE_OPTIONS="--max-old-space-size=4096" npm run build

  ENV_OWNER="${SUDO_USER:-${USER:-root}}"
  mkdir -p "${APP_DIR}/data" "${APP_DIR}/logs"
  chown -R "${ENV_OWNER}:${ENV_OWNER}" "${APP_DIR}/data" "${APP_DIR}/logs"
  if [ -f "${APP_DIR}/.env" ]; then
    chown "${ENV_OWNER}:${ENV_OWNER}" "${APP_DIR}/.env"
    chmod 600 "${APP_DIR}/.env"
  fi

  # Arrêter un éventuel ancien processus PM2 si présent
  if command -v pm2 >/dev/null 2>&1; then
    pm2 delete sensorium-app >/dev/null 2>&1 || true
  fi

  # Créer et activer l'unité systemd native pour maintenir Node.js actif après reboot
  NODE_BIN="$(command -v node || true)"
  if [ -z "${NODE_BIN}" ] || [ ! -x "${NODE_BIN}" ]; then
    echo "❌ Binaire node introuvable dans le PATH."
    exit 1
  fi
  if [ ! -f "${APP_DIR}/dist/server.mjs" ]; then
    echo "❌ Build incomplet : ${APP_DIR}/dist/server.mjs est absent."
    exit 1
  fi

  cat > /etc/systemd/system/sensorium.service <<EOF
[Unit]
Description=SENSORIUM + Agent Orbit (Node.js)
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=60
StartLimitBurst=5

[Service]
Type=simple
User=${ENV_OWNER}
WorkingDirectory=${APP_DIR}
EnvironmentFile=${APP_DIR}/.env
Environment=NODE_ENV=production
Environment=PORT=${APP_PORT}
ExecStart=${NODE_BIN} ${APP_DIR}/dist/server.mjs
Restart=always
RestartSec=5
StandardOutput=append:${APP_DIR}/logs/sensorium.log
StandardError=append:${APP_DIR}/logs/sensorium.error.log

[Install]
WantedBy=multi-user.target
EOF

  if command -v systemd-analyze >/dev/null 2>&1; then
    systemd-analyze verify /etc/systemd/system/sensorium.service || true
  fi

  systemctl daemon-reload
  systemctl enable --now sensorium.service
  systemctl restart sensorium.service

  configure_cwp_proxy_templates

  echo "=== [APP 7/7] Vérification de santé de l'application ==="
  sleep 3
  systemctl is-active --quiet sensorium.service || {
    echo "❌ Le service sensorium.service n'a pas démarré :"
    journalctl -u sensorium.service -n 30 --no-pager || true
    exit 1
  }
  curl -fsS "http://127.0.0.1:${APP_PORT}/api/v1/health" && echo ""
  curl -fsS "http://127.0.0.1:${APP_PORT}/api/orbit-v1/health" && echo ""

  SERVER_IP="$(hostname -I | awk '{print $1}')"
  SELINUX_DISPLAY="$(command -v getenforce >/dev/null 2>&1 && getenforce || echo 'N/A')"
  echo ""
  echo "=================================================================="
  echo "✅ Application SENSORIUM active (systemd: sensorium.service) sur 127.0.0.1:${APP_PORT}"
  echo "   SELinux : ${SELINUX_DISPLAY} | Owner : ${ENV_OWNER}"
  echo ""
  echo "   Prochaines étapes dans CWP (https://${SERVER_IP}:2031) :"
  echo "   1. Créer un compte utilisateur CWP et ajouter le domaine : ${APP_DOMAIN}"
  echo "   2. Activer AutoSSL (Let's Encrypt) pour ${APP_DOMAIN}"
  echo "      (Note Cloudflare : passez le DNS en 'DNS only / nuage gris' pendant"
  echo "       l'émission AutoSSL, puis réactivez le proxy en SSL 'Full (strict)')"
  echo "   3. Appliquer le reverse proxy via CWP -> WebServer Settings -> vHost Templates"
  echo "      (pour éviter l'écrasement lors des rebuilds CWP), à partir des modèles :"
  echo "      - Apache : ${APP_DIR}/deploy/cwp/${APP_DOMAIN}.apache.proxy.conf"
  echo "      - Nginx  : ${APP_DIR}/deploy/cwp/${APP_DOMAIN}.nginx.proxy.conf"
  echo "   4. Valider (httpd -t / nginx -t) et recharger Apache/Nginx depuis CWP."
  echo "=================================================================="
}

case "$PHASE" in
  cwp)
    install_cwp
    ;;
  app)
    install_app
    ;;
  auto)
    if is_cwp_installed; then
      echo "ℹ️  CWP est déjà installé -> Lancement direct du déploiement de l'application."
      install_app
    else
      echo "ℹ️  CWP non détecté -> Installation de CWP (phase 1)."
      install_cwp
    fi
    ;;
  *)
    echo "❌ Phase invalide : ${PHASE} (attendu: cwp, app ou auto)"
    exit 1
    ;;
esac
