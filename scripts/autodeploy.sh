#!/usr/bin/env bash
# ==============================================================================
# SENSORIUM — Auto-déploiement sur nouveau commit origin/main (sans SSH entrant)
# ==============================================================================
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/sersonium}"
BRANCH="${DEPLOY_BRANCH:-main}"
LOCK_FILE="/run/sersonium-autodeploy.lock"

exec 9>"$LOCK_FILE"
flock -n 9 || exit 0

cd "$APP_DIR"

git fetch origin "$BRANCH" --quiet
LOCAL_SHA="$(git rev-parse HEAD)"
REMOTE_SHA="$(git rev-parse "origin/${BRANCH}")"

if [[ "$LOCAL_SHA" == "$REMOTE_SHA" ]]; then
  exit 0
fi

echo "==> Nouveau commit détecté (${LOCAL_SHA:0:7} -> ${REMOTE_SHA:0:7}) — déploiement..."
git pull --ff-only origin "$BRANCH"

if [[ -f "${APP_DIR}/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${APP_DIR}/.env"
  set +a
fi

docker compose build \
  --build-arg VITE_GOOGLE_MAPS_API_KEY="${VITE_GOOGLE_MAPS_API_KEY:-}" \
  --build-arg VITE_PAYPAL_CLIENT_ID="${VITE_PAYPAL_CLIENT_ID:-sb}"

docker compose up -d
docker compose exec -T sensorium-app npx prisma db push --skip-generate || true
echo "✅ Déploiement automatique terminé (${REMOTE_SHA:0:7})."
