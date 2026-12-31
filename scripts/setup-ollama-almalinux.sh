#!/usr/bin/env bash
# ==============================================================================
# SENSORIUM — Installation & Configuration d'Ollama sur AlmaLinux (Docker bridge)
# ==============================================================================
# Usage :
#   sudo bash scripts/setup-ollama-almalinux.sh [MODELE]
#
# Exemple :
#   sudo bash scripts/setup-ollama-almalinux.sh qwen2.5:7b
# ==============================================================================
set -Eeuo pipefail

MODEL="${1:-qwen2.5:7b}"
APP_DIR="${APP_DIR:-/opt/sersonium}"

[[ $EUID -eq 0 ]] || { echo "ERREUR: Exécute en root (sudo bash $0)"; exit 1; }

echo "==> [1/4] Vérification / Installation d'Ollama"
if ! command -v ollama >/dev/null 2>&1; then
  curl -fsSL https://ollama.com/install.sh | sh
else
  echo "ℹ️  Ollama déjà installé : $(ollama --version 2>/dev/null || echo ok)"
fi

echo "==> [2/4] Configuration d'Ollama pour le pont Docker (0.0.0.0:11434)"
mkdir -p /etc/systemd/system/ollama.service.d
cat > /etc/systemd/system/ollama.service.d/override.conf <<'EOF'
[Service]
Environment="OLLAMA_HOST=0.0.0.0:11434"
EOF

systemctl daemon-reload
systemctl enable --now ollama
systemctl restart ollama

echo "==> [3/4] Téléchargement du modèle ${MODEL}"
ollama pull "$MODEL"

echo "==> [4/4] Mise à jour de ${APP_DIR}/.env"
if [[ -f "${APP_DIR}/.env" ]]; then
  if grep -q '^OLLAMA_BASE_URL=' "${APP_DIR}/.env"; then
    sed -i 's|^OLLAMA_BASE_URL=.*|OLLAMA_BASE_URL=http://host.docker.internal:11434|' "${APP_DIR}/.env"
  else
    echo "OLLAMA_BASE_URL=http://host.docker.internal:11434" >> "${APP_DIR}/.env"
  fi
  if grep -q '^OLLAMA_DEFAULT_MODEL=' "${APP_DIR}/.env"; then
    sed -i "s|^OLLAMA_DEFAULT_MODEL=.*|OLLAMA_DEFAULT_MODEL=${MODEL}|" "${APP_DIR}/.env"
  else
    echo "OLLAMA_DEFAULT_MODEL=${MODEL}" >> "${APP_DIR}/.env"
  fi
  cd "$APP_DIR" && docker compose up -d --force-recreate sensorium-app
fi

echo "✅ Ollama prêt (${MODEL}) et connecté à sensorium-app."
