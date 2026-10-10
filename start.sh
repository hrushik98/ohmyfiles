#!/usr/bin/env bash
#
# Build and start OhMyFiles with Docker.
#   Frontend (Vite dev server, hot reload) -> http://localhost:5503
#   Backend  (node server.mjs, /api)        -> http://localhost:5504
#
set -euo pipefail

cd "$(dirname "$0")"

COMPOSE="docker compose"
if ! docker compose version >/dev/null 2>&1; then
  COMPOSE="docker-compose"
fi

echo "==> Stopping any previous containers"
$COMPOSE down --remove-orphans

echo "==> Building images"
$COMPOSE build

echo "==> Starting containers"
# Detached on purpose: a foreground `compose up` gets torn down with the
# terminal, which kills the containers.
$COMPOSE up -d

echo "==> Waiting for services to accept connections"
wait_for() {
  local name=$1 url=$2
  for _ in $(seq 1 60); do
    if curl -fsS -o /dev/null "$url" 2>/dev/null; then
      echo "    $name is ready at $url"
      return 0
    fi
    sleep 1
  done
  echo "    $name did NOT come up at $url" >&2
  return 1
}

wait_for "frontend" "http://localhost:5503/"
wait_for "backend"  "http://localhost:5504/"

cat <<EOF

  Frontend : http://localhost:5503
  Backend  : http://localhost:5504

  Logs     : $COMPOSE logs -f
  Stop     : $COMPOSE down

EOF