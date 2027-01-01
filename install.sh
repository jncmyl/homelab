#!/usr/bin/env bash
set -euo pipefail

# HomeLab One-Line Installer (Unraid + OpenMediaVault + CasaOS Hybrid)
# Remote : curl -fsSL __HOMELAB_BASE_URL__/install.sh | sudo bash
# Offline: sudo bash install.sh --tarball ./HomeLab-v1.0.tar.gz

DEFAULT_BASE_URL="__HOMELAB_BASE_URL__"
if [[ "$DEFAULT_BASE_URL" == __HOMELAB_* ]]; then
  DEFAULT_BASE_URL="https://casaos-clone-129477811930.us-east1.run.app"
fi

INSTALL_DIR="/opt/homelab"
DATA_DIR="/var/lib/homelab"
STORAGE_ROOT="/srv/homelab"
PORT="8080"
BIND_HOST="0.0.0.0"
TRUST_PROXY=0
WITH_DOCKER=1
WITH_TERMINAL=1
ENABLE_ROOT_EXPLORER=0
TERMINAL_USER=""
TTYD_PORT="7681"
TARBALL_PATH=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) PORT="${2:-8080}"; shift 2 ;;
    --bind) BIND_HOST="${2:-0.0.0.0}"; shift 2 ;;
    --trust-proxy) TRUST_PROXY=1; shift ;;
    --with-docker) WITH_DOCKER=1; shift ;;
    --no-docker) WITH_DOCKER=0; shift ;;
    --with-terminal) WITH_TERMINAL=1; shift ;;
    --no-terminal) WITH_TERMINAL=0; shift ;;
    --enable-root-explorer) ENABLE_ROOT_EXPLORER=1; shift ;;
    --terminal-user) TERMINAL_USER="${2:-}"; shift 2 ;;
    --ttyd-port) TTYD_PORT="${2:-7681}"; shift 2 ;;
    --dir) INSTALL_DIR="${2:-/opt/homelab}"; shift 2 ;;
    --data-dir) DATA_DIR="${2:-/var/lib/homelab}"; shift 2 ;;
    --storage) STORAGE_ROOT="${2:-/srv/homelab}"; shift 2 ;;
    --tarball) TARBALL_PATH="${2:-}"; shift 2 ;;
    --url) DEFAULT_BASE_URL="${2:-$DEFAULT_BASE_URL}"; shift 2 ;;
    *) echo "Unknown flag: $1" >&2; exit 1 ;;
  esac
done

echo "========================================================"
echo "  HomeLab Installer — Personal Cloud & NAS OS"
echo "========================================================"

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root (e.g. curl ... | sudo bash)." >&2
  exit 1
fi

if [[ "$(uname -s)" != "Linux" ]]; then
  echo "HomeLab systemd installer targets Linux servers." >&2
  exit 1
fi

# 1. Ensure curl & tar exist
if command -v apt-get >/dev/null 2>&1; then
  PKG_MGR="apt"
elif command -v dnf >/dev/null 2>&1; then
  PKG_MGR="dnf"
elif command -v yum >/dev/null 2>&1; then
  PKG_MGR="yum"
elif command -v pacman >/dev/null 2>&1; then
  PKG_MGR="pacman"
else
  PKG_MGR="unknown"
fi

install_node() {
  echo "-> Installing Node.js 22 LTS..."
  case "$PKG_MGR" in
    apt)
      apt-get update -qq
      apt-get install -y -qq curl ca-certificates tar gnupg
      curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
      apt-get install -y -qq nodejs
      ;;
    dnf)
      dnf install -y -q curl ca-certificates tar
      curl -fsSL https://rpm.nodesource.com/setup_22.x | bash -
      dnf install -y -q nodejs
      ;;
    yum)
      yum install -y -q curl ca-certificates tar
      curl -fsSL https://rpm.nodesource.com/setup_22.x | bash -
      yum install -y -q nodejs
      ;;
    pacman)
      pacman -Sy --noconfirm curl ca-certificates tar nodejs npm
      ;;
    *)
      echo "Could not auto-install Node.js 22. Please install Node.js >= 20 manually." >&2
      exit 1
      ;;
  esac
}

if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
  if [[ "$NODE_MAJOR" -lt 20 ]]; then
    install_node
  else
    echo "-> Found Node.js v$(node -v | sed 's/^v//')"
  fi
else
  install_node
fi

# 2. Fetch or verify tarball
TMP_ARCHIVE=""
cleanup() {
  if [[ -n "$TMP_ARCHIVE" && -f "$TMP_ARCHIVE" ]]; then
    rm -f "$TMP_ARCHIVE"
  fi
}
trap cleanup EXIT

if [[ -z "$TARBALL_PATH" ]]; then
  TMP_ARCHIVE="$(mktemp /tmp/homelab-XXXXXX.tar.gz)"
  TMP_MANIFEST="$(mktemp /tmp/homelab-manifest-XXXXXX.json)"
  ARCHIVE_URL="${DEFAULT_BASE_URL%/}/releases/homelab.tar.gz"
  MANIFEST_URL="${DEFAULT_BASE_URL%/}/releases/manifest.json"
  echo "-> Downloading HomeLab from ${ARCHIVE_URL} ..."
  if ! curl -fsSL "$ARCHIVE_URL" -o "$TMP_ARCHIVE"; then
    ARCHIVE_URL="https://api.github.com/repos/jncmyl/homelab/tarball"
    MANIFEST_URL=""
    echo "-> Primary URL unavailable; falling back to GitHub archive (${ARCHIVE_URL}) ..."
    curl -fsSL "$ARCHIVE_URL" -o "$TMP_ARCHIVE"
  fi
  if [[ -n "$MANIFEST_URL" ]] && curl -fsSL "$MANIFEST_URL" -o "$TMP_MANIFEST" 2>/dev/null; then
    EXPECTED_SHA="$(node -e "try{const m=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));const s=String(m.sha256||'').toLowerCase();if(/^[0-9a-f]{64}$/.test(s))process.stdout.write(s);}catch{}" "$TMP_MANIFEST")"
    if [[ -n "$EXPECTED_SHA" ]]; then
      ACTUAL_SHA="$(node -e "const c=require('crypto'),f=require('fs');process.stdout.write(c.createHash('sha256').update(f.readFileSync(process.argv[1])).digest('hex'));" "$TMP_ARCHIVE")"
      if [[ "$ACTUAL_SHA" != "$EXPECTED_SHA" ]]; then
        rm -f "$TMP_MANIFEST"
        echo "SHA-256 checksum mismatch while downloading HomeLab archive! Aborting." >&2
        exit 1
      fi
      echo "-> SHA-256 verified (${ACTUAL_SHA:0:12}...)."
    fi
  fi
  rm -f "$TMP_MANIFEST"
  TARBALL_PATH="$TMP_ARCHIVE"
else
  if [[ ! -f "$TARBALL_PATH" ]]; then
    echo "Tarball not found: $TARBALL_PATH" >&2
    exit 1
  fi
  echo "-> Installing from local archive: $TARBALL_PATH"
fi

# 3. Extract, create dedicated non-root user & vault directories
echo "-> Installing files into ${INSTALL_DIR} ..."
SERVICE_USER="homelab"
if ! id -u "$SERVICE_USER" >/dev/null 2>&1; then
  NOLOGIN_SHELL="$(command -v nologin || echo /usr/sbin/nologin)"
  useradd --system --no-create-home --shell "$NOLOGIN_SHELL" "$SERVICE_USER"
fi

DOCKER_STATUS="disabled (--no-docker)"
EXTRA_DOCKER=""
if [[ "$WITH_DOCKER" -eq 1 ]]; then
  if getent group docker >/dev/null 2>&1; then
    usermod -aG docker "$SERVICE_USER"
    EXTRA_DOCKER=$'SupplementaryGroups=docker\nReadWritePaths=-/run/docker.sock'
    DOCKER_STATUS="enabled (live Host Docker + Compose)"
  else
    DOCKER_STATUS="not detected (Docker group missing)"
  fi
fi

mkdir -p "$INSTALL_DIR" "$DATA_DIR"
mkdir -p "${STORAGE_ROOT}"/{media,documents,downloads,backups,appdata,isos}
TAR_OPTS=()
if ! tar -tzf "$TARBALL_PATH" 2>/dev/null | grep -qE '^(\./)?package\.json$'; then
  if tar -tzf "$TARBALL_PATH" 2>/dev/null | grep -qE '^[^/]+/package\.json$'; then
    TAR_OPTS=(--strip-components=1)
  fi
fi
tar -xzf "$TARBALL_PATH" ${TAR_OPTS[@]+"${TAR_OPTS[@]}"} -C "$INSTALL_DIR"
chmod +x "${INSTALL_DIR}/install.sh" "${INSTALL_DIR}/update.sh" "${INSTALL_DIR}/uninstall.sh" 2>/dev/null || true

chown -R root:root "$INSTALL_DIR"
chmod -R a+rX "$INSTALL_DIR"
chown -R "${SERVICE_USER}:${SERVICE_USER}" "$DATA_DIR" "$STORAGE_ROOT"
chmod 700 "$DATA_DIR"
chmod 750 "$STORAGE_ROOT"
if [[ -f "${INSTALL_DIR}/update.sh" ]]; then
  ln -sf "${INSTALL_DIR}/update.sh" /usr/local/bin/homelab-update
fi

# 4. Optional Real Ubuntu Terminal (ttyd bound strictly to 127.0.0.1 behind login proxy)
TERM_STATUS="disabled (--no-terminal)"
TERM_ENV="Environment=HOMELAB_DISABLE_TERMINAL=1"
if [[ "$WITH_TERMINAL" -eq 1 ]]; then
  if ! command -v ttyd >/dev/null 2>&1; then
    echo "-> Installing ttyd for real Ubuntu PTY terminal..."
    case "$PKG_MGR" in
      apt) apt-get update -qq && apt-get install -y -qq ttyd || true ;;
      dnf) dnf install -y -q ttyd || true ;;
      pacman) pacman -Sy --noconfirm ttyd || true ;;
    esac
  fi

  if command -v ttyd >/dev/null 2>&1; then
    if [[ -z "$TERMINAL_USER" ]]; then
      if [[ -n "${SUDO_USER:-}" && "${SUDO_USER}" != "root" ]] && id -u "${SUDO_USER}" >/dev/null 2>&1; then
        TERMINAL_USER="${SUDO_USER}"
      else
        TERMINAL_USER="$(awk -F: '$3 >= 1000 && $3 < 65000 && $1 != "nobody" { print $1; exit }' /etc/passwd || true)"
      fi
      TERMINAL_USER="${TERMINAL_USER:-$SERVICE_USER}"
    fi
    TERMINAL_HOME="$(getent passwd "$TERMINAL_USER" | cut -d: -f6 || true)"
    TERMINAL_HOME="${TERMINAL_HOME:-/}"

    if systemctl list-unit-files 2>/dev/null | grep -q '^ttyd\.service'; then
      systemctl disable --now ttyd.service >/dev/null 2>&1 || true
    fi

    TTYD_BIN="$(command -v ttyd)"
    cat >/etc/systemd/system/homelab-ttyd.service <<EOF
[Unit]
Description=HomeLab Real Ubuntu PTY Terminal (ttyd, localhost only)
After=network-online.target

[Service]
Type=simple
User=${TERMINAL_USER}
Group=${TERMINAL_USER}
WorkingDirectory=${TERMINAL_HOME}
Environment=HOME=${TERMINAL_HOME}
ExecStart=${TTYD_BIN} -i 127.0.0.1 -p ${TTYD_PORT} -W -b /terminal /bin/bash -l
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
    TERM_ENV="Environment=HOMELAB_TTYD_PORT=${TTYD_PORT}"
    TERM_STATUS="enabled (user: ${TERMINAL_USER}, 127.0.0.1:${TTYD_PORT} behind login)"
  else
    TERM_STATUS="ttyd unavailable (using Safe Command Runner)"
  fi
fi

# 5. Write hardened systemd service unit
NODE_BIN="$(command -v node)"
PROTECT_HOME="true"
for p in "$INSTALL_DIR" "$DATA_DIR" "$STORAGE_ROOT"; do
  if [[ "$p" == /home/* || "$p" == /root/* ]]; then
    PROTECT_HOME="false"
  fi
done

EXTRA_ENV=""
if [[ "$TRUST_PROXY" -eq 1 ]]; then
  EXTRA_ENV="Environment=HOMELAB_TRUST_PROXY=1"
fi

NO_NEW_PRIVS="true"
PROTECT_SYS="strict"
ROOT_EXPLORER_STATUS="restricted (default hardened sandbox)"
if [[ "$ENABLE_ROOT_EXPLORER" -eq 1 ]]; then
  NO_NEW_PRIVS="false"
  PROTECT_SYS="false"
  ROOT_EXPLORER_STATUS="unlocked (sudo -n enabled — review /etc/sudoers.d/ carefully)"
fi

cat >/etc/systemd/system/homelab.service <<EOF
[Unit]
Description=HomeLab — Unified Personal Cloud & NAS OS
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=simple
User=${SERVICE_USER}
Group=${SERVICE_USER}
WorkingDirectory=${INSTALL_DIR}
Environment=NODE_ENV=production
Environment=HOMELAB_HOST=${BIND_HOST}
Environment=HOMELAB_AUTH_MODE=local
Environment=HOMELAB_UPDATE_URL=${DEFAULT_BASE_URL}
${TERM_ENV}
${EXTRA_ENV}
Environment=PORT=${PORT}
Environment=HOMELAB_DATA_DIR=${DATA_DIR}
Environment=HOMELAB_STORAGE_ROOT=${STORAGE_ROOT}
ExecStart=${NODE_BIN} ${INSTALL_DIR}/server.js
Restart=always
RestartSec=3
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=${NO_NEW_PRIVS}
PrivateTmp=true
ProtectSystem=${PROTECT_SYS}
ProtectHome=${PROTECT_HOME}
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
ReadWritePaths=${DATA_DIR} ${STORAGE_ROOT}
${EXTRA_DOCKER}

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
if [[ -f /etc/systemd/system/homelab-ttyd.service ]]; then
  systemctl enable --now homelab-ttyd.service || true
fi
systemctl enable --now homelab.service

LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
LAN_IP="${LAN_IP:-127.0.0.1}"

INSTALLED_VER="$(node -e "try{console.log(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).version||'1.6.0')}catch{console.log('1.6.0')}" "${INSTALL_DIR}/package.json")"
echo ""
echo "========================================================"
echo "  HomeLab v${INSTALLED_VER} is running as non-root '${SERVICE_USER}'!"
echo "  Open in browser : http://${LAN_IP}:${PORT}"
echo "  Bind address    : ${BIND_HOST}"
echo "  Live Docker     : ${DOCKER_STATUS}"
echo "  Real Terminal   : ${TERM_STATUS}"
echo "  Root Explorer   : ${ROOT_EXPLORER_STATUS}"
echo "  First visit     : You'll create your local admin login"
echo "  Update anytime  : sudo homelab-update"
echo "  Auto-updates    : sudo homelab-update --enable-auto"
echo "  Reset password  : sudo HOMELAB_DATA_DIR=${DATA_DIR} node ${INSTALL_DIR}/server.js --reset-password && sudo systemctl restart homelab"
echo "  Data directory  : ${DATA_DIR} (0700)"
echo "  Storage vault   : ${STORAGE_ROOT} (0750)"
echo "  Service logs    : journalctl -u homelab -f"
echo "  Uninstall       : sudo bash ${INSTALL_DIR}/uninstall.sh"
echo "========================================================"
if [[ "$ENABLE_ROOT_EXPLORER" -eq 1 ]]; then
  echo "  WARNING: --enable-root-explorer relaxed NoNewPrivileges/ProtectSystem."
  echo "  Grant only minimal scoped commands via /etc/sudoers.d/homelab if needed."
fi
