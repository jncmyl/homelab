# HomeLab — Unified Personal Cloud & NAS OS

**HomeLab** combines the best of **Unraid** (parity array, flexible drive merge pools, cache pools, mover, KVM virtual machines), **OpenMediaVault** (SMB/NFS/SSH/Rsync services, user ACLs, cron jobs, system logs), and **CasaOS** (sleek one-click app store, starter packs, Docker Compose editor, and unified file explorer) in a modern glassmorphic, **zero-dependency, local-first** web dashboard.

No cloud account, npm package install, build step, or external database is required when self-hosted on Linux. All state saves atomically to local JSON, and your files live directly on disk.

---

## Live Demo (No Login Needed)

- **Open HomeLab Demo:** https://casaos-clone-129477811930.us-east1.run.app
- Safe to explore: the hosted demo runs in an isolated sandbox with sample virtual drives and **will not touch your computer or physical drives**.

---

## What's New in v1.7.0 — Home Assistant & Docker Stacks Integration

- **Native Home Assistant Custom Component (`homelab_docker`):** Zero-YAML UI setup (`home-assistant/custom_components/homelab_docker/`) exposing HomeLab host sensors, per-stack devices (switch, running/problem sensors, CPU/RAM sensors, Restart & Pull/Update buttons), Power Mode `select`, and services (`stack_action`, `container_action`, `set_power_mode`, `create_snapshot`).
- **Stack-Level Docker Compose Bridge (`/api/ha/bridge/*`):** Bearer-token authenticated REST bridge (`0600` token at `<DATA_DIR>/ha-bridge-token.json`, never exported) with opt-in **Allow HA Stack Control**, protected-stack lockout prevention, and Safe Mode guards.
- **Zero-Dependency MQTT 3.1.1 Auto-Discovery:** Built-in pure Node.js TCP MQTT client (`lib/mqttClient.js`) that auto-publishes retained HA Discovery configs and subscribes to stack & Power Mode commands via Mosquitto.
- **Power & Scene Modes:** One-click & HA-automated modes (**Normal**, **Eco / Sleep**, **Away**, **Movie Night**, **AI Boost**) that pause heavy stacks and wake needed ones without touching protected stacks.
- **Self-Healing Watchdog & Alerts:** Monitors unhealthy stacks, SMART status, disk usage, RAM, and temperatures, with optional rate-limited auto-restart and HA push notifications.
- **Live YAML Generators & 2-Way Control:** Generates ready-to-paste **Lovelace Dashboard**, **Smart Automations**, **REST Package**, and **HA + Mosquitto Compose** files directly from your live stacks—plus a 2-way **Smart Home Control** panel and pinned Overview quick controls.

## What's in v1.6.0

- **48 One-Click Apps & Consolidated Categories:** Unified **Productivity & Docs** (7 apps), **AI & Automation** (2 apps), **Backups & Sync**, **Media**, **Media Automation**, **Smart Home**, **Network**, **Security**, **Cloud**, **Dev Tools**, and **Monitoring** rendered as collapsible left-to-right category cards.
- **Unified System Resources & Glass Readability:** Compact live telemetry card (CPU, Memory, Network sparkline, Apps & Workloads) plus sidebar mini-gauges, customizable **Card Glass Opacity** slider, **Ultra-Clear / Balanced Glass / High Contrast** presets, and a **High Contrast Text & Blur** toggle.
- **Customizable Badges, Avatars & WebP Wallpapers:** 9 HomeLab badges, 9 profile avatars, and 11 photographic wallpapers across Nature, Steampunk, Cyber & Neon, and Sci-Fi & Space—all optimized to **WebP** (~90% smaller assets for fast page loads and ~2 MB releases). Upload custom images or add them by URL (fetched & verified server-side with SSRF defense and magic-byte validation so they load offline under strict CSP).
- **Merged File Explorer & Shared Folders:** Browse Vault folders, SMB/NFS shared folders, and remote mounts in one place—plus **Safe-Mode-gated System Root (`/`)** access with:
  - Admin password confirmation required to turn Safe Mode OFF on authenticated Linux installs.
  - Protected credential & OS path denylist (`/etc/shadow`, `/etc/sudoers`, `/boot`, `/proc`, `/sys`, `/dev`, etc.).
  - Audit log entry in **System Logs** for every root read, write, rename, download, and delete.
  - Raw binary streaming downloads (no UTF-8 corruption or 5 MB download cap).
  - Systemd sandbox status banner + optional `--enable-root-explorer` installer flag.
- **Real Linux vs. Demo Data Separation:** Self-hosted Linux installs boot cleanly with real host details and optional systemd service detection (no fake disks or sample `Compute Node`), plus a one-click **Clear Demo Sample Data** button in Settings for upgraded installs.
- **Multi-Node Read-Only Agent (`--agent`):** Run `node /opt/homelab/server.js --agent` on secondary LAN or Tailscale hosts to serve Bearer-token-authenticated live CPU, RAM, Disk, and container counts inside **Cluster Nodes**.
- **Modular Zero-Dependency Architecture & CI:** Clean ES modules across `lib/`, `routes/`, and `public/js/views/`, automated `node --test` security/asset/agent tests (`npm test`), and GitHub Actions CI.

---

## Local Admin Login & Beginner Safety

- **First-Run Setup (Linux installs):** On your first visit to `http://<LAN_IP>:8080`, HomeLab prompts you to create a local admin username and password (stored securely as a salted `scrypt` hash in `/var/lib/homelab/auth.json`, mode `0600`), with an optional **30-day Remember Me** session cookie.
- **Forgot your password?** Reset it locally anytime over SSH:
  ```bash
  sudo node /opt/homelab/server.js --reset-password && sudo systemctl restart homelab
  ```
- **Safe Mode (ON by default):** Protects your Parity drive, minimum Mirror drives, custom merged pool members, core `appdata` share, critical daemons (`SSH`, `SMART`, `Docker`), and locks System Root (`/`) access. Turning Safe Mode OFF requires entering your admin password on self-hosted installs.
- **Open Preview Mode:** The hosted preview runs without a login screen so you can explore the UI right away.

---

## One-Line Linux Install (`curl`)

Run on Ubuntu, Debian, Fedora, Arch, or Raspberry Pi OS:

```bash
curl -fsSL https://raw.githubusercontent.com/jncmyl/homelab/main/install.sh | sudo bash
```

Optional flags (`-s -- ...`):

```bash
curl -fsSL https://raw.githubusercontent.com/jncmyl/homelab/main/install.sh | sudo bash -s -- --port 80
curl -fsSL https://raw.githubusercontent.com/jncmyl/homelab/main/install.sh | sudo bash -s -- --port 8080 --storage /srv/homelab
curl -fsSL https://raw.githubusercontent.com/jncmyl/homelab/main/install.sh | sudo bash -s -- --bind 127.0.0.1 --trust-proxy
curl -fsSL https://raw.githubusercontent.com/jncmyl/homelab/main/install.sh | sudo bash -s -- --enable-root-explorer
```

Hosted preview mirror (if GitHub is unreachable):

```bash
curl -fsSL https://casaos-clone-129477811930.us-east1.run.app/install.sh | sudo bash
```

---

## Offline Install (from GitHub Releases)

Download the tarball from [GitHub Releases](https://github.com/jncmyl/homelab/releases/latest) (e.g., `homelab-v1.6.0.tar.gz`), then run:

```bash
sudo bash install.sh --tarball ./homelab-v1.6.0.tar.gz
```

Or run directly without systemd (pass `HOMELAB_NO_AUTH=1` only if you want to skip login locally):

```bash
mkdir -p homelab && tar -xzf homelab-v1.6.0.tar.gz -C homelab && cd homelab
npm start
# Open http://localhost:8080
```

---

## Multi-Node Read-Only Agent Mode

Monitor additional LAN or Tailscale Linux servers right inside **Cluster Nodes**:

```bash
node /opt/homelab/server.js --agent
```

- Listens on port `8091` by default (override with `HOMELAB_AGENT_PORT`).
- Auto-generates a `0600` secret Bearer token at `<DATA_DIR>/agent-token.json` (or set `HOMELAB_AGENT_TOKEN`).
- Strictly read-only (`GET /agent/health`, `GET /agent/metrics`, `GET /agent/containers`).
- Paste the agent URL (e.g., `http://192.168.1.11:8091`) and Bearer token under **Settings → Nodes & Backup → Add Node**. Tokens are never exported in `dashboard.config.json` or JSON backups.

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

# One-line remote update:
curl -fsSL https://raw.githubusercontent.com/jncmyl/homelab/main/update.sh | sudo bash

# Run tests & build a release from source:
npm test                             # Zero-dependency node:test suite
npm run release                      # Validates code, rebuilds tarballs, writes releases/manifest.json
```

---

## Security Hardening

- **Dedicated Non-Root Service User:** `install.sh` creates a locked-down `homelab` system user (`nologin`) and runs `homelab.service` with `NoNewPrivileges=true`, `PrivateTmp=true`, `ProtectSystem=strict`, `ProtectKernelTunables=true`, `ProtectKernelModules=true`, `ProtectControlGroups=true`, read-only code in `/opt/homelab` (`root:root`), `0700` data dir, and `CAP_NET_BIND_SERVICE`. Only if you explicitly pass `--enable-root-explorer` are `NoNewPrivileges` and `ProtectSystem` relaxed for optional `sudo -n` System Root explorer access.
- **Real Live Docker Access:** Adds `homelab` to the `docker` group when Docker is installed (pass `--no-docker` to disable). Direct socket mutations are blocked when Safe Mode is ON.
- **Auth-Gated Ubuntu Terminal (PTY):** Installs `ttyd` bound strictly to `127.0.0.1:7681` and proxies HTTP + WebSockets behind your login cookie with CSWSH `Origin` validation.
- **HTTP Security Headers, Strict CSP & CSRF Protection:** Every response sets strict CSP (`script-src 'self'`, `img-src 'self' data: blob:`), `nosniff`, `SAMEORIGIN`, `no-referrer`, `Permissions-Policy`, COOP, and HSTS on HTTPS. Mutating API calls enforce `Origin`/`Referer` verification and reject form-encoded CSRF `Content-Type`s (`415`).
- **Hardened Assets & Vault:** Custom avatar/background uploads validate real image magic bytes (PNG/JPEG/WebP/GIF), URL imports fetch server-side with private/loopback/metadata SSRF blocking, and `/custom-assets/*` is gated behind local login. Vault operations block escaping symlinks, and System Root enforces credential/OS path denylists + audit logging.

---

## Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | Web UI listening port |
| `HOMELAB_HOST` | `127.0.0.1` (`0.0.0.0` via systemd) | Bind address |
| `HOMELAB_AUTH_MODE` | auto (`local` via systemd) | Set `local` to enforce local login |
| `HOMELAB_TRUST_PROXY` | `0` (`1` with `--trust-proxy`) | Trust `X-Forwarded-For` / `X-Forwarded-Proto` from private/loopback proxies |
| `HOMELAB_DEMO_DATA` | `0` (`1` in Cloud preview) | Seed sample demo drives/apps/VMs on initial startup |
| `HOMELAB_AGENT_PORT` | `8091` | Listening port for `--agent` read-only mode |
| `HOMELAB_AGENT_TOKEN` | auto-generated (`0600`) | Optional explicit Bearer token for `--agent` mode |
| `HOMELAB_TTYD_PORT` | `7681` | Localhost port for `homelab-ttyd.service` PTY backend |
| `HOMELAB_DISABLE_TERMINAL` | `0` (`1` with `--no-terminal`) | Force Safe Command Runner even if `ttyd` is running |
| `DOCKER_SOCKET_PATH` | `/var/run/docker.sock` | Optional Docker Engine Unix socket for container auto-discovery |
| `HOMELAB_CONFIG_FILE` | auto (`dashboard.config.json`) | Optional path to declarative `dashboard.config.json` |
| `HOMELAB_UPDATE_URL` | hosted preview URL | Release server base URL for update checks & `homelab-update` |
| `HOMELAB_DATA_DIR` | `./homelab-data` (`/var/lib/homelab`) | Local `state.json`, `auth.json`, `custom-assets/`, and `snapshots/` |
| `HOMELAB_STORAGE_ROOT` | `./homelab-vault` (`/srv/homelab`) | Real vault file root for File Explorer & Shared Folders |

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
