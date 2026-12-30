# HomeLab — Unified Personal Cloud & NAS OS

**HomeLab** combines the best of **Unraid** (parity array, flexible drive merge pools, cache pools, mover, KVM virtual machines), **OpenMediaVault** (SMB/NFS/SSH/Rsync services, user ACLs, cron jobs, system logs), and **CasaOS** (sleek one-click app store, starter packs, Docker Compose editor, and clean vault file browser) in a modern dark-obsidian, **zero-dependency, local-first** web dashboard.

No cloud account or external database is required when self-hosted on Linux. All state saves atomically to local JSON, and your files live directly on disk.

---

## Live Demo (No Login Needed)

- **Open HomeLab Demo:** https://casaos-clone-129477811930.us-east1.run.app
- Safe to explore: the hosted demo runs in an isolated sandbox with sample virtual drives and **will not touch your computer or physical drives**.

---

## Local Admin Login & Beginner Safety
- **First-Run Setup (Linux installs):** On your first visit to `http://<LAN_IP>:8080`, HomeLab prompts you to create a local admin username and password (stored securely as a salted `scrypt` hash in `/var/lib/homelab/auth.json`, mode `0600`), with an optional **30-day Remember Me** session cookie and inline **Forgot password?** SSH hint.
- **Forgot your password?** Reset it locally anytime over SSH:
  ```bash
  sudo node /opt/homelab/server.js --reset-password && sudo systemctl restart homelab
  ```
- **Live Telemetry Rings & Breakdowns:** Overview displays SVG ring gauges for CPU, Memory, Apps & Services, and Network (with Tailscale IP detection when present) with expandable live process/container breakdowns (`ps` / `docker stats`), plus a compact **App Launcher** with `Files & Vault`, `App Store` (search handoff), and `Storage & Drives` tiles, live filtering, and responsive 1080p/4K density scaling.
- **32 One-Click Apps & Starter Packs:** Includes media, networking, backup, and ops apps such as **Dockge**, **Dozzle**, **Beszel**, **IT-Tools**, **Stirling-PDF**, **Audiobookshelf**, **Navidrome**, and **Mealie** alongside **Jellyfin**, **Immich**, **Home Assistant**, **Pi-hole**, **Tailscale**, and more.
- **Remote Network Shares (SMB / NFS) & Power Controls:** Mount remote SMB/CIFS or NFS shares under `/mnt/<name>` directly from **Shares & Files** (passwords are never saved in `state.json` or backups), jump into the terminal from the topbar, and manage sessions, password changes, or safe reboot confirmations from the **Session & Power** modal.
- **Flexible Drive Merge Options:** Under **Storage & Drives**, combine drives using **MergerFS Union**, **Parity Array**, **RAID 1 Mirror**, **JBOD Span**, or **RAID 0 Stripe**, and create **custom merged drive pools** with live usable-space and protection previews.
- **Safe Mode (ON by default):** Protects your Parity drive, minimum Mirror drives, custom merged pool members, core `appdata` share, and critical daemons (`SSH`, `SMART`, `Docker`) from accidental removal, warns on destructive terminal commands (`--confirm` required), checks port conflicts with 1-click auto-fix, and saves **automatic recovery snapshots** before removals, mode switches, or pool changes.
- **Open Preview Mode:** The hosted preview runs without a login screen so you can explore the UI right away.

---

## One-Line Linux Install (`curl`)

Run on Ubuntu, Debian, Fedora, Arch, or Raspberry Pi OS:

```bash
curl -fsSL https://raw.githubusercontent.com/jncmyl/homelab/HEAD/install.sh | sudo bash
```

Optional flags (`-s -- ...`):

```bash
curl -fsSL https://raw.githubusercontent.com/jncmyl/homelab/HEAD/install.sh | sudo bash -s -- --port 80
curl -fsSL https://raw.githubusercontent.com/jncmyl/homelab/HEAD/install.sh | sudo bash -s -- --port 8080 --storage /srv/homelab
```

Hosted preview mirror (if GitHub is unreachable):

```bash
curl -fsSL https://casaos-clone-129477811930.us-east1.run.app/install.sh | sudo bash
```

---

## Offline Install (from GitHub Releases)

Download **Source code (tar.gz)** from [GitHub Releases](https://github.com/jncmyl/homelab/releases/latest) (`homelab-1.2.8.tar.gz`), extract `install.sh` (or download it separately), then run (`install.sh` automatically strips GitHub's top-level folder):

```bash
sudo bash install.sh --tarball ./homelab-1.2.8.tar.gz
```

Or run directly without systemd (pass `HOMELAB_NO_AUTH=1` only if you want to skip login locally):

```bash
mkdir -p homelab && tar -xzf homelab-1.2.8.tar.gz --strip-components=1 -C homelab && cd homelab
npm start
# Open http://localhost:8080
```

---

## Pushing & Installing Updates

HomeLab supports SHA-256 verified updates with atomic swaps and automatic health-check rollback (your `/var/lib/homelab` data, login, and `/srv/homelab` vault files are never touched).

```bash
# On an installed Linux server:
sudo homelab-update                  # Check, verify SHA-256, swap, health-check
sudo homelab-update --check          # Preview version & notes without modifying files
sudo homelab-update --enable-auto    # Optional daily automatic updates (04:00 +/- 30m)
sudo homelab-update --disable-auto   # Turn off automatic updates
sudo homelab-update --rollback       # Instant rollback to previous version

# One-line remote update (works even on older installs):
curl -fsSL https://raw.githubusercontent.com/jncmyl/homelab/HEAD/update.sh | sudo bash

# Offline update from GitHub archive or tarball:
sudo homelab-update --tarball ./homelab.tar.gz

# Publishing a new release from source:
npm run release                      # Validates code, rebuilds tarballs, writes releases/manifest.json
```

---

## Security Hardening

- **Dedicated Non-Root Service User:** `install.sh` creates a locked-down `homelab` system user (`nologin`) and runs `homelab.service` with `NoNewPrivileges=true`, `PrivateTmp=true`, `ProtectSystem=strict`, `ProtectKernelTunables=true`, `ProtectKernelModules=true`, `ProtectControlGroups=true`, read-only code in `/opt/homelab` (`root:root`), `0700` data dir, and `CAP_NET_BIND_SERVICE` so `--port 80` works without root.
- **Real Live Docker Access (default when Docker is installed):** Adds `homelab` to the `docker` group so **Apps → Host Docker** discovers and controls real containers and **App Store / Custom Compose** deploys real `docker compose up -d` stacks under `/srv/homelab/appdata/`. Pass `--no-docker` to disable.
- **Real Auth-Gated Ubuntu Terminal (PTY, default on Linux):** Installs `ttyd` bound strictly to `127.0.0.1:7681` (`homelab-ttyd.service`) and proxies HTTP + WebSockets through HomeLab behind your login session cookie with CSWSH `Origin` validation. Pass `--terminal-user <name>` to pick the shell user, or `--no-terminal` to stay on the Safe Command Runner.
- **Additional Installer Flags:** `--bind 127.0.0.1` (loopback only behind a reverse proxy), `--trust-proxy` (`HOMELAB_TRUST_PROXY=1`), and `--ttyd-port <port>`.
- **HTTP Security Headers & Strict CSP:** Every response sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, `Content-Security-Policy` (`script-src 'self'`, `frame-src 'self'`, `frame-ancestors 'self'`), and HSTS on HTTPS requests.
- **Symlink-Safe Vault & Proxy-Safe Auth:** Vault file operations resolve real paths and reject symlinks escaping `STORAGE_ROOT` (and hide escaping/dangling symlinks in listings). Forwarded headers and `Host` values are validated so clients cannot spoof login rate limits or inject into `/install.sh` or `/update.sh`.

---

## Docker Compose (Optional Read-Only Auto-Discovery)

Mount `/var/run/docker.sock` **read-only (`:ro`)** to auto-detect running containers, map well-known images (Jellyfin, Plex, Home Assistant, Immich, Pi-hole, AdGuard Home, Sonarr, Radarr, Ollama, and more), and merge overrides from `dashboard.config.json`:

```yaml
services:
  homelab:
    image: node:22-alpine
    container_name: homelab
    working_dir: /app
    command: node server.js
    restart: unless-stopped
    ports:
      - "8080:8080"
    environment:
      - PORT=8080
      - HOMELAB_HOST=0.0.0.0
      - HOMELAB_DATA_DIR=/var/lib/homelab
      - HOMELAB_STORAGE_ROOT=/srv/homelab
      - DOCKER_SOCKET_PATH=/var/run/docker.sock
    volumes:
      - ./:/app:ro
      - ./homelab-data:/var/lib/homelab
      - ./homelab-vault:/srv/homelab
      - ./dashboard.config.json:/var/lib/homelab/dashboard.config.json:ro
      - /var/run/docker.sock:/var/run/docker.sock:ro
```

- **Graceful fallback:** If `/var/run/docker.sock` is not mounted or permission is denied, HomeLab stays online automatically in **Interactive Preview / Demo** mode with sample data.
- **Safe Mode protection:** When **Safe Mode ON** is enabled (default), direct Docker socket controls (start/stop/restart/remove) are hidden in the UI and blocked (`HTTP 403`) on the backend. Discovery reads strictly over `GET` endpoints.
- **Filtering & overrides (`dashboard.config.json`):** Add `"hiddenContainers": ["postgres", "redis", "*_ml"]` or set `"hidden": true` on an app entry to hide helper/sidecar containers, and override `name`, `url`, `icon`, `category`, or `nodeId` per app while keeping multi-node `nodes` intact.

---

## Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | Web UI listening port |
| `HOMELAB_HOST` | `127.0.0.1` (`0.0.0.0` via systemd) | Bind address |
| `HOMELAB_AUTH_MODE` | auto (`local` via systemd) | Set `local` to enforce local login |
| `HOMELAB_TRUST_PROXY` | `0` (`1` with `--trust-proxy`) | Trust `X-Forwarded-For` / `X-Forwarded-Proto` from non-loopback proxies |
| `HOMELAB_TTYD_PORT` | `7681` | Localhost port for `homelab-ttyd.service` PTY backend |
| `HOMELAB_DISABLE_TERMINAL` | `0` (`1` with `--no-terminal`) | Force Safe Command Runner even if `ttyd` is running |
| `DOCKER_SOCKET_PATH` | `/var/run/docker.sock` | Optional read-only Docker Engine Unix socket for container auto-discovery |
| `HOMELAB_CONFIG_FILE` | auto (`dashboard.config.json`) | Optional path to declarative `dashboard.config.json` |
| `HOMELAB_UPDATE_URL` | hosted preview URL | Release server base URL for update checks & `homelab-update` |
| `HOMELAB_DATA_DIR` | `./homelab-data` (`/var/lib/homelab`) | Local `state.json`, `auth.json`, and `snapshots/` |
| `HOMELAB_STORAGE_ROOT` | `./homelab-vault` (`/srv/homelab`) | Real vault file root for Shares & Files |

---

## Managing the Service

```bash
sudo systemctl status homelab
sudo systemctl restart homelab
journalctl -u homelab -f
sudo node /opt/homelab/server.js --reset-password && sudo systemctl restart homelab
sudo bash /opt/homelab/uninstall.sh          # keeps data
sudo bash /opt/homelab/uninstall.sh --purge-data
```
