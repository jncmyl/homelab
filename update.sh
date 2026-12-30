#!/usr/bin/env bash
set -euo pipefail

# HomeLab Updater (SHA-256 verified, atomic swap, automatic rollback on failed health check)
# Remote : curl -fsSL __HOMELAB_BASE_URL__/update.sh | sudo bash
# Local  : sudo homelab-update [--check|--force|--rollback|--enable-auto|--disable-auto|--tarball FILE]

main() {
  local DEFAULT_BASE_URL="__HOMELAB_BASE_URL__"
  if [[ "$DEFAULT_BASE_URL" == __HOMELAB_* ]]; then
    DEFAULT_BASE_URL="https://casaos-clone-129477811930.us-east1.run.app"
  fi

  local INSTALL_DIR="/opt/homelab"
  local PORT="8080"
  local BIND_HOST="0.0.0.0"
  local BASE_URL="$DEFAULT_BASE_URL"
  local UNIT_FILE="/etc/systemd/system/homelab.service"

  # Read defaults from existing systemd unit if present
  if [[ -f "$UNIT_FILE" ]]; then
    local val
    val="$(grep -E '^WorkingDirectory=' "$UNIT_FILE" | head -n1 | cut -d= -f2- || true)"
    [[ -n "$val" ]] && INSTALL_DIR="$val"
    val="$(grep -E '^Environment=PORT=' "$UNIT_FILE" | head -n1 | cut -d= -f3- || true)"
    [[ -n "$val" ]] && PORT="$val"
    val="$(grep -E '^Environment=HOMELAB_HOST=' "$UNIT_FILE" | head -n1 | cut -d= -f3- || true)"
    [[ -n "$val" ]] && BIND_HOST="$val"
    val="$(grep -E '^Environment=HOMELAB_UPDATE_URL=' "$UNIT_FILE" | head -n1 | cut -d= -f3- || true)"
    [[ -n "$val" ]] && BASE_URL="$val"
  fi

  local CHECK_ONLY=0
  local FORCE=0
  local ROLLBACK=0
  local ENABLE_AUTO=0
  local DISABLE_AUTO=0
  local NO_SERVICE=0
  local TARBALL_PATH=""

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --check) CHECK_ONLY=1; shift ;;
      --force) FORCE=1; shift ;;
      --rollback) ROLLBACK=1; shift ;;
      --enable-auto) ENABLE_AUTO=1; shift ;;
      --disable-auto) DISABLE_AUTO=1; shift ;;
      --no-service) NO_SERVICE=1; shift ;;
      --tarball) TARBALL_PATH="${2:-}"; shift 2 ;;
      --url) BASE_URL="${2:-$BASE_URL}"; shift 2 ;;
      --dir) INSTALL_DIR="${2:-$INSTALL_DIR}"; shift 2 ;;
      *) echo "Unknown flag: $1" >&2; exit 1 ;;
    esac
  done

  BASE_URL="${BASE_URL%/}"

  if [[ "$NO_SERVICE" -eq 0 && $EUID -ne 0 ]]; then
    echo "Please run as root (e.g. sudo homelab-update)." >&2
    exit 1
  fi

  if [[ "$ENABLE_AUTO" -eq 1 && "$DISABLE_AUTO" -eq 1 ]]; then
    echo "Cannot pass both --enable-auto and --disable-auto." >&2
    exit 1
  fi

  if [[ "$ENABLE_AUTO" -eq 1 ]]; then
    if [[ "$NO_SERVICE" -ne 0 ]]; then
      echo "--enable-auto cannot be used with --no-service." >&2
      exit 1
    fi
    cat >/etc/systemd/system/homelab-update.service <<EOF
[Unit]
Description=HomeLab Automatic Update Check & Install
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=${INSTALL_DIR}/update.sh
EOF
    cat >/etc/systemd/system/homelab-update.timer <<EOF
[Unit]
Description=Run HomeLab automatic updates daily

[Timer]
OnCalendar=*-*-* 04:00:00
RandomizedDelaySec=30m
Persistent=true

[Install]
WantedBy=timers.target
EOF
    systemctl daemon-reload
    systemctl enable --now homelab-update.timer
    echo "Automatic daily HomeLab updates enabled (04:00 +/- 30m)."
    exit 0
  fi

  if [[ "$DISABLE_AUTO" -eq 1 ]]; then
    if [[ "$NO_SERVICE" -ne 0 ]]; then
      echo "--disable-auto cannot be used with --no-service." >&2
      exit 1
    fi
    systemctl disable --now homelab-update.timer 2>/dev/null || true
    rm -f /etc/systemd/system/homelab-update.timer /etc/systemd/system/homelab-update.service
    systemctl daemon-reload
    echo "Automatic HomeLab updates disabled."
    exit 0
  fi

  read_version() {
    local pkg_file="$1/package.json"
    if [[ -f "$pkg_file" ]]; then
      node -e "try{const p=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));process.stdout.write(String(p.version||'0.0.0'));}catch{process.stdout.write('0.0.0');}" "$pkg_file"
    else
      echo "0.0.0"
    fi
  }

  probe_health() {
    local probe_host="$BIND_HOST"
    if [[ -z "$probe_host" || "$probe_host" == "0.0.0.0" || "$probe_host" == "::" ]]; then
      probe_host="127.0.0.1"
    fi
    local i
    for i in $(seq 1 30); do
      if curl -sf "http://${probe_host}:${PORT}/api/health" >/dev/null 2>&1; then
        return 0
      fi
      sleep 0.5
    done
    return 1
  }

  local PREV_DIR="${INSTALL_DIR}.prev"
  local NEXT_DIR="${INSTALL_DIR}.next"
  local OLD_PREV_DIR="${INSTALL_DIR}.prev.old"
  local FAILED_DIR="${INSTALL_DIR}.failed"

  if [[ "$ROLLBACK" -eq 1 ]]; then
    if [[ ! -d "$PREV_DIR" ]]; then
      echo "No previous version found at ${PREV_DIR}." >&2
      exit 1
    fi
    local cur_v prev_v
    cur_v="$(read_version "$INSTALL_DIR")"
    prev_v="$(read_version "$PREV_DIR")"
    echo "-> Rolling back HomeLab: v${cur_v} -> v${prev_v}..."
    rm -rf "$FAILED_DIR"
    if [[ -d "$INSTALL_DIR" ]]; then
      mv "$INSTALL_DIR" "$FAILED_DIR"
    fi
    mv "$PREV_DIR" "$INSTALL_DIR"
    mv "$FAILED_DIR" "$PREV_DIR" 2>/dev/null || true
    if [[ "$NO_SERVICE" -eq 0 ]]; then
      ln -sf "${INSTALL_DIR}/update.sh" /usr/local/bin/homelab-update
      systemctl restart homelab.service
      if probe_health; then
        echo "Rollback succeeded! HomeLab v${prev_v} is healthy."
      else
        echo "Warning: service restarted after rollback, but /api/health did not respond within 15s." >&2
        exit 1
      fi
    else
      echo "Rollback succeeded! Restored v${prev_v} in ${INSTALL_DIR}."
    fi
    exit 0
  fi

  TMP_DIR="$(mktemp -d /tmp/homelab-update-XXXXXX)"
  cleanup() {
    if [[ -n "${TMP_DIR:-}" && -d "${TMP_DIR:-}" ]]; then
      rm -rf "$TMP_DIR"
    fi
  }
  trap cleanup EXIT

  local INSTALLED_VERSION LATEST_VERSION EXPECTED_SHA="" TARBALL_URL="" RELEASE_NOTES="" ARCHIVE_FILE=""
  INSTALLED_VERSION="$(read_version "$INSTALL_DIR")"

  if [[ -n "$TARBALL_PATH" ]]; then
    if [[ ! -f "$TARBALL_PATH" ]]; then
      echo "Tarball not found: ${TARBALL_PATH}" >&2
      exit 1
    fi
    ARCHIVE_FILE="$TARBALL_PATH"
    LATEST_VERSION="local-archive"
    if [[ "$CHECK_ONLY" -eq 1 ]]; then
      echo "Installed version : v${INSTALLED_VERSION}"
      echo "Offline archive   : ${TARBALL_PATH}"
      exit 0
    fi
  else
    local MANIFEST_FILE="${TMP_DIR}/manifest.json"
    echo "-> Checking ${BASE_URL}/releases/manifest.json ..."
    curl -fsSL "$BASE_URL/releases/manifest.json" -o "$MANIFEST_FILE"

    local parsed
    parsed="$(node -e "
      const m = JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8'));
      const lines = [
        String(m.version || '').trim(),
        String(m.sha256 || '').trim().toLowerCase(),
        String(m.tarballUrl || '/releases/homelab.tar.gz').trim(),
        String(m.notes || '').replace(/[\r\n]+/g, ' ').trim(),
      ];
      process.stdout.write(lines.join('\n'));
    " "$MANIFEST_FILE")"

    LATEST_VERSION="$(printf '%s\n' "$parsed" | sed -n '1p')"
    EXPECTED_SHA="$(printf '%s\n' "$parsed" | sed -n '2p')"
    TARBALL_URL="$(printf '%s\n' "$parsed" | sed -n '3p')"
    RELEASE_NOTES="$(printf '%s\n' "$parsed" | sed -n '4p')"

    if [[ -z "$LATEST_VERSION" ]]; then
      echo "Invalid update manifest: missing version." >&2
      exit 1
    fi

    if [[ "$CHECK_ONLY" -eq 1 ]]; then
      echo "Installed version : v${INSTALLED_VERSION}"
      echo "Latest version    : v${LATEST_VERSION}"
      if [[ -n "$RELEASE_NOTES" ]]; then
        echo "Release notes     : ${RELEASE_NOTES}"
      fi
      if [[ "$INSTALLED_VERSION" != "$LATEST_VERSION" ]]; then
        echo "Status            : Update available (v${INSTALLED_VERSION} -> v${LATEST_VERSION})"
      else
        echo "Status            : Up to date"
      fi
      exit 0
    fi

    if [[ "$FORCE" -eq 0 && "$INSTALLED_VERSION" == "$LATEST_VERSION" ]]; then
      echo "HomeLab is already up to date (v${INSTALLED_VERSION})."
      exit 0
    fi

    if [[ "$TARBALL_URL" == /* ]]; then
      TARBALL_URL="${BASE_URL}${TARBALL_URL}"
    fi
    ARCHIVE_FILE="${TMP_DIR}/homelab.tar.gz"
    echo "-> Downloading HomeLab v${LATEST_VERSION} from ${TARBALL_URL} ..."
    curl -fsSL "$TARBALL_URL" -o "$ARCHIVE_FILE"

    if [[ ! "$EXPECTED_SHA" =~ ^[0-9a-f]{64}$ ]]; then
      echo "Update manifest is missing a valid SHA-256 checksum. Aborting." >&2
      exit 1
    fi

    local ACTUAL_SHA
    ACTUAL_SHA="$(node -e "
      const crypto = require('crypto');
      const fs = require('fs');
      const hash = crypto.createHash('sha256').update(fs.readFileSync(process.argv[1])).digest('hex');
      process.stdout.write(hash);
    " "$ARCHIVE_FILE")"

    if [[ "$ACTUAL_SHA" != "$EXPECTED_SHA" ]]; then
      echo "SHA-256 checksum mismatch!" >&2
      echo "  Expected: ${EXPECTED_SHA}" >&2
      echo "  Actual  : ${ACTUAL_SHA}" >&2
      echo "Aborting update; installed files were not modified." >&2
      exit 1
    fi
    echo "-> SHA-256 verified (${ACTUAL_SHA:0:12}...)."
  fi

  echo "-> Staging release in ${NEXT_DIR} ..."
  rm -rf "$NEXT_DIR"
  mkdir -p "$NEXT_DIR"
  tar -xzf "$ARCHIVE_FILE" -C "$NEXT_DIR"

  if [[ ! -f "${NEXT_DIR}/package.json" || ! -f "${NEXT_DIR}/server.js" ]]; then
    rm -rf "$NEXT_DIR"
    echo "Staged release is missing package.json or server.js. Aborting." >&2
    exit 1
  fi

  node --check "${NEXT_DIR}/server.js"
  chmod +x "${NEXT_DIR}/install.sh" "${NEXT_DIR}/update.sh" "${NEXT_DIR}/uninstall.sh" 2>/dev/null || true

  if [[ "$NO_SERVICE" -eq 0 ]]; then
    chown -R root:root "$NEXT_DIR"
    chmod -R a+rX "$NEXT_DIR"
  fi

  local NEW_VERSION
  NEW_VERSION="$(read_version "$NEXT_DIR")"

  echo "-> Swapping v${INSTALLED_VERSION} -> v${NEW_VERSION} ..."
  rm -rf "$OLD_PREV_DIR"
  if [[ -d "$PREV_DIR" ]]; then
    mv "$PREV_DIR" "$OLD_PREV_DIR"
  fi
  if [[ -d "$INSTALL_DIR" ]]; then
    mv "$INSTALL_DIR" "$PREV_DIR"
  fi
  mv "$NEXT_DIR" "$INSTALL_DIR"
  rm -rf "$OLD_PREV_DIR"

  if [[ "$NO_SERVICE" -eq 0 ]]; then
    ln -sf "${INSTALL_DIR}/update.sh" /usr/local/bin/homelab-update
    echo "-> Restarting homelab.service and checking /api/health ..."
    if ! systemctl restart homelab.service || ! probe_health; then
      echo "Health check failed after updating to v${NEW_VERSION}! Rolling back..." >&2
      rm -rf "$FAILED_DIR"
      mv "$INSTALL_DIR" "$FAILED_DIR"
      if [[ -d "$PREV_DIR" ]]; then
        mv "$PREV_DIR" "$INSTALL_DIR"
        systemctl restart homelab.service || true
        echo "Rolled back to v${INSTALLED_VERSION}." >&2
      fi
      rm -rf "$FAILED_DIR"
      exit 1
    fi
  fi

  echo "========================================================"
  echo "  HomeLab updated cleanly: v${INSTALLED_VERSION} -> v${NEW_VERSION}"
  if [[ -n "$RELEASE_NOTES" ]]; then
    echo "  Notes: ${RELEASE_NOTES}"
  fi
  echo "  Data & vault files were untouched."
  echo "  Rollback anytime: sudo homelab-update --rollback"
  echo "========================================================"
}

main "$@"
