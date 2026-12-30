#!/usr/bin/env bash
set -euo pipefail

INSTALL_DIR="/opt/homelab"
DATA_DIR="/var/lib/homelab"
STORAGE_ROOT="/srv/homelab"
PURGE_DATA=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dir) INSTALL_DIR="${2:-/opt/homelab}"; shift 2 ;;
    --purge-data) PURGE_DATA=1; shift ;;
    *) echo "Unknown flag: $1" >&2; exit 1 ;;
  esac
done

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root (sudo bash uninstall.sh)." >&2
  exit 1
fi

echo "-> Stopping and disabling homelab.service..."
systemctl disable --now homelab-update.timer 2>/dev/null || true
rm -f /etc/systemd/system/homelab-update.timer /etc/systemd/system/homelab-update.service
systemctl disable --now homelab-ttyd.service 2>/dev/null || true
rm -f /etc/systemd/system/homelab-ttyd.service
systemctl disable --now homelab.service 2>/dev/null || true
rm -f /etc/systemd/system/homelab.service /usr/local/bin/homelab-update
systemctl daemon-reload

echo "-> Removing ${INSTALL_DIR}..."
rm -rf "$INSTALL_DIR" "${INSTALL_DIR}.prev"

if [[ "$PURGE_DATA" -eq 1 ]]; then
  echo "-> Purging ${DATA_DIR} and ${STORAGE_ROOT}..."
  rm -rf "$DATA_DIR" "$STORAGE_ROOT"
  if id -u homelab >/dev/null 2>&1; then
    echo "-> Removing system user homelab..."
    userdel homelab 2>/dev/null || true
  fi
else
  echo "-> Kept your data in ${DATA_DIR} and ${STORAGE_ROOT}. Pass --purge-data to delete them."
fi

echo "HomeLab uninstalled."
