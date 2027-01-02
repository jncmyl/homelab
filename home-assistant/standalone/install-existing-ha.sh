#!/usr/bin/env bash
set -euo pipefail

# One-line installer for attaching Docker Stacks (Dockge) directly into an existing Home Assistant.
# Remote : curl -fsSL https://raw.githubusercontent.com/jncmyl/homelab/main/home-assistant/standalone/install-existing-ha.sh | sudo bash
# Local  : sudo bash standalone/install-existing-ha.sh
# No HomeLab dashboard, no npm install, and no custom Docker build required.

REPO_OWNER="jncmyl"
REPO_NAME="homelab"
REPO_REF="main"

HA_CONFIG=""
STACKS_DIR=""
BRIDGE_PORT="8129"
START_STACK=1

usage() {
  cat <<EOF
Usage: sudo bash install-existing-ha.sh [options]

Options:
  --ha-config <dir>   Path to your existing Home Assistant /config directory
                      (auto-detected via "docker inspect" if omitted)
  --stacks-dir <dir>  Path to your Dockge stacks directory (default: auto-detected or /opt/stacks)
  --port <port>       Port for ha-docker-bridge HTTP API (default: 8129)
  --ref <branch>      GitHub branch/tag to download when run via curl (default: main)
  --no-start          Copy files and write .env without running "docker compose up -d"
  -h, --help          Show this help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --ha-config) HA_CONFIG="$2"; shift 2 ;;
    --stacks-dir) STACKS_DIR="$2"; shift 2 ;;
    --port) BRIDGE_PORT="$2"; shift 2 ;;
    --ref) REPO_REF="$2"; shift 2 ;;
    --no-start) START_STACK=0; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage; exit 1 ;;
  esac
done

SCRIPT_PATH="${BASH_SOURCE[0]:-}"
SCRIPT_DIR=""
HA_ROOT=""
COMP_SRC=""
BRIDGE_SRC=""
COMPOSE_SRC=""

if [[ -n "$SCRIPT_PATH" && -f "$SCRIPT_PATH" ]]; then
  SCRIPT_DIR="$(cd "$(dirname "$SCRIPT_PATH")" && pwd)"
  HA_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
  COMP_SRC="${HA_ROOT}/custom_components/homelab_docker"
  BRIDGE_SRC="${SCRIPT_DIR}/ha-docker-bridge.mjs"
  COMPOSE_SRC="${SCRIPT_DIR}/compose.yaml"
fi

TMP_DIR=""
cleanup() {
  if [[ -n "$TMP_DIR" && -d "$TMP_DIR" ]]; then
    rm -rf "$TMP_DIR"
  fi
}
trap cleanup EXIT

if [[ -z "$COMP_SRC" || ! -d "$COMP_SRC" || ! -f "$BRIDGE_SRC" || ! -f "$COMPOSE_SRC" ]]; then
  if ! command -v curl >/dev/null 2>&1 || ! command -v tar >/dev/null 2>&1; then
    echo "ERROR: curl and tar are required for remote installation." >&2
    exit 1
  fi
  ARCHIVE_URL="https://github.com/${REPO_OWNER}/${REPO_NAME}/archive/refs/heads/${REPO_REF}.tar.gz"
  TMP_DIR="$(mktemp -d)"
  echo "Downloading HomeLab Home Assistant bundle from ${ARCHIVE_URL} ..."
  curl -fsSL "$ARCHIVE_URL" | tar -xz -C "$TMP_DIR"
  EXTRACTED_HA="$(find "$TMP_DIR" -maxdepth 2 -type d -name 'home-assistant' | head -n 1 || true)"
  if [[ -z "$EXTRACTED_HA" ]]; then
    echo "ERROR: Downloaded archive did not contain home-assistant/ directory." >&2
    exit 1
  fi
  COMP_SRC="${EXTRACTED_HA}/custom_components/homelab_docker"
  BRIDGE_SRC="${EXTRACTED_HA}/standalone/ha-docker-bridge.mjs"
  COMPOSE_SRC="${EXTRACTED_HA}/standalone/compose.yaml"
fi

if [[ ! -d "$COMP_SRC" || ! -f "$BRIDGE_SRC" || ! -f "$COMPOSE_SRC" ]]; then
  echo "ERROR: Required integration files are missing." >&2
  exit 1
fi

# Auto-detect Home Assistant /config volume mount (image match first, then name match)
if [[ -z "$HA_CONFIG" ]] && command -v docker >/dev/null 2>&1; then
  HA_CONTAINER="$(docker ps -a --format '{{.Names}}\t{{.Image}}' | awk -F'\t' 'tolower($2) ~ /home[-_]?assistant|homeassistant/ {print $1; exit}' || true)"
  if [[ -z "$HA_CONTAINER" ]]; then
    HA_CONTAINER="$(docker ps -a --format '{{.Names}}' | grep -iE 'home[-_]?assistant|homeassistant|^hass$' | head -n 1 || true)"
  fi
  if [[ -n "$HA_CONTAINER" ]]; then
    echo "Detected Home Assistant container: ${HA_CONTAINER}"
    HA_CONFIG="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/config"}}{{.Source}}{{end}}{{end}}' "$HA_CONTAINER" 2>/dev/null || true)"
  fi
fi
if [[ -z "$HA_CONFIG" || ! -d "$HA_CONFIG" ]]; then
  echo "ERROR: Could not auto-detect Home Assistant /config directory." >&2
  echo "Re-run with: --ha-config /path/to/homeassistant/config" >&2
  exit 1
fi

# Auto-detect Dockge stacks directory (image match first, then name match)
if [[ -z "$STACKS_DIR" ]] && command -v docker >/dev/null 2>&1; then
  DOCKGE_CT="$(docker ps -a --format '{{.Names}}\t{{.Image}}' | awk -F'\t' 'tolower($2) ~ /dockge/ {print $1; exit}' || true)"
  if [[ -z "$DOCKGE_CT" ]]; then
    DOCKGE_CT="$(docker ps -a --format '{{.Names}}' | grep -iE 'dockge' | head -n 1 || true)"
  fi
  if [[ -n "$DOCKGE_CT" ]]; then
    echo "Detected Dockge container: ${DOCKGE_CT}"
    STACKS_DIR="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/opt/stacks"}}{{.Source}}{{end}}{{end}}' "$DOCKGE_CT" 2>/dev/null || true)"
  fi
fi
if [[ -z "$STACKS_DIR" ]]; then
  STACKS_DIR="/opt/stacks"
fi

# 1. Install Home Assistant custom component into existing HA /config
COMP_DST="${HA_CONFIG}/custom_components/homelab_docker"
mkdir -p "${HA_CONFIG}/custom_components"
if [[ -d "$COMP_DST" ]]; then
  BACKUP_DIR="${HA_CONFIG}/custom_components/.homelab_docker.bak.$(date +%s)"
  mv "$COMP_DST" "$BACKUP_DIR"
  echo "Backed up previous component to ${BACKUP_DIR}"
fi
cp -r "$COMP_SRC" "$COMP_DST"
find "$COMP_DST" -name '__pycache__' -type d -exec rm -rf {} + 2>/dev/null || true
if [[ "$(id -u)" -eq 0 ]] && command -v stat >/dev/null 2>&1; then
  HA_OWNER="$(stat -c '%u:%g' "$HA_CONFIG" 2>/dev/null || true)"
  if [[ -n "$HA_OWNER" ]]; then
    chown -R "$HA_OWNER" "$COMP_DST" 2>/dev/null || true
  fi
fi
echo "Installed custom component -> ${COMP_DST}"

# 2. Install standalone Dockge stack into <STACKS_DIR>/ha-docker-bridge
BRIDGE_DIR="${STACKS_DIR}/ha-docker-bridge"
mkdir -p "${BRIDGE_DIR}/data"
cp "$BRIDGE_SRC" "${BRIDGE_DIR}/ha-docker-bridge.mjs"
cp "$COMPOSE_SRC" "${BRIDGE_DIR}/compose.yaml"
chmod 755 "${BRIDGE_DIR}/ha-docker-bridge.mjs"

ENV_FILE="${BRIDGE_DIR}/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  if command -v openssl >/dev/null 2>&1; then
    TOKEN="hlha_$(openssl rand -hex 24)"
  else
    TOKEN="hlha_$(od -An -tx1 -N24 /dev/urandom | tr -d ' \n')"
  fi
  umask 077
  cat > "$ENV_FILE" <<EOF
BRIDGE_PORT=${BRIDGE_PORT}
STACKS_DIR=${STACKS_DIR}
BRIDGE_TOKEN=${TOKEN}
ALLOW_STACK_CONTROL=1
AUTO_HEAL=0
EOF
  chmod 600 "$ENV_FILE"
  echo "Generated new Bearer token -> ${ENV_FILE}"
else
  echo "Keeping existing ${ENV_FILE}"
  TOKEN="$(grep '^BRIDGE_TOKEN=' "$ENV_FILE" | head -n1 | cut -d= -f2- || true)"
fi

# 3. Start bridge stack so it immediately appears in Dockge
if [[ "$START_STACK" -eq 1 ]] && command -v docker >/dev/null 2>&1; then
  if docker compose version >/dev/null 2>&1; then
    (cd "$BRIDGE_DIR" && docker compose up -d)
  elif command -v docker-compose >/dev/null 2>&1; then
    (cd "$BRIDGE_DIR" && docker-compose up -d)
  else
    echo "WARNING: docker compose not found; start ${BRIDGE_DIR}/compose.yaml in Dockge." >&2
  fi
fi

# Detect best IP (prefer Tailscale 100.x if present)
DISPLAY_IP="127.0.0.1"
if command -v tailscale >/dev/null 2>&1; then
  TS_IP="$(tailscale ip -4 2>/dev/null | head -n1 || true)"
  [[ -n "$TS_IP" ]] && DISPLAY_IP="$TS_IP"
fi
if [[ "$DISPLAY_IP" == "127.0.0.1" ]] && command -v hostname >/dev/null 2>&1; then
  LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  [[ -n "$LAN_IP" ]] && DISPLAY_IP="$LAN_IP"
fi

cat <<EOF

====================================================================
  Done! Standalone Dockge -> Home Assistant Bridge is ready.
====================================================================
  Dockge stack : ${BRIDGE_DIR}
  HA component : ${COMP_DST}
  Bridge URL   : http://${DISPLAY_IP}:${BRIDGE_PORT}
  Bearer Token : ${TOKEN}

Next steps in your existing Home Assistant:
  1. Restart Home Assistant (Developer Tools -> Restart).
  2. Go to Settings -> Devices & Services -> Add Integration
     -> Search "HomeLab Docker Stacks".
  3. Paste Bridge URL & Bearer Token above.
  4. Optional: Open http://${DISPLAY_IP}:${BRIDGE_PORT} in your browser,
     paste the token, and copy your tailored Lovelace Dashboard &
     Smart Automations YAML!
====================================================================
EOF
