#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HS_DIR="${SEAL_HS_DIR:-/tmp/seal-hs}"
VENV="${SEAL_VENV:-/tmp/synapse-venv}"

echo "==> Seal local stack"
echo "    messenger: $ROOT"
echo "    homeserver data: $HS_DIR"

if [[ ! -x "$VENV/bin/python" ]]; then
  echo "Creating Synapse venv at $VENV"
  python3 -m venv "$VENV"
  "$VENV/bin/pip" install -U pip wheel
  "$VENV/bin/pip" install matrix-synapse
fi

mkdir -p "$HS_DIR"
if [[ ! -f "$HS_DIR/homeserver.yaml" ]]; then
  "$VENV/bin/python" -m synapse.app.homeserver \
    --server-name localhost \
    --config-path "$HS_DIR/homeserver.yaml" \
    --generate-config \
    --report-stats=no

  cat >> "$HS_DIR/homeserver.yaml" <<'YAML'

public_baseurl: http://127.0.0.1:8008/
enable_registration: true
enable_registration_without_verification: true
encryption_enabled_by_default_for_room_type: all
suppress_key_server_warning: true
trusted_key_servers: []
YAML
fi

if ! curl -fsS "http://127.0.0.1:8008/_matrix/client/versions" >/dev/null 2>&1; then
  echo "Starting Synapse on :8008"
  (
    cd "$HS_DIR"
    nohup "$VENV/bin/python" -m synapse.app.homeserver --config-path homeserver.yaml \
      >"$HS_DIR/seal-homeserver.out" 2>&1 &
    echo $! >"$HS_DIR/seal-homeserver.pid"
  )
  for _ in $(seq 1 40); do
    if curl -fsS "http://127.0.0.1:8008/_matrix/client/versions" >/dev/null 2>&1; then
      break
    fi
    sleep 0.25
  done
fi

echo "Homeserver OK"
cd "$ROOT"
npm run dev -- --host 127.0.0.1 --port 5173
