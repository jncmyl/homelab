# Standalone Dockge → Existing Home Assistant Integration

Connect all of your **Dockge / Docker Compose stacks** directly into your **existing Home Assistant** — **no HomeLab dashboard, no npm packages, and no custom Docker image build required**.

## What You Get in Home Assistant
- **Host Device (`HomeLab`)**: CPU %, CPU Temp, RAM %, Disk %, Docker Disk GB, Running/Stopped Stacks, Running Containers, Active Alerts, Health Problem binary sensor, Power Mode selector (`normal`, `eco`, `away`, `movie`, `ai_boost`), Recovery Snapshot & Refresh buttons.
- **Per-Stack Devices** (one per Dockge stack, including stopped `compose.yaml` stacks):
  - `switch` to start/stop the whole stack (critical stacks like `home-assistant`, `dockge`, `tailscale`, `pihole`, `adguard`, `traefik` are **protected** by default)
  - `binary_sensor` for Running & Problem
  - `sensor` for Status, Running Containers (with container/port attributes), CPU %, and Memory MB
  - `button` for **Restart** and **Pull & Update**
- **Built-in Helper Page** at `http://<server-ip>:8129` to preview discovered stacks and 1-click copy tailored **Lovelace Dashboard**, **Smart Automations**, and **REST Package** YAML.

## 1-Line Install on Your Dockge Server (SSH)

```bash
curl -fsSL https://raw.githubusercontent.com/jncmyl/homelab/main/home-assistant/standalone/install-existing-ha.sh | sudo bash
```

Pass custom paths if needed:
```bash
curl -fsSL https://raw.githubusercontent.com/jncmyl/homelab/main/home-assistant/standalone/install-existing-ha.sh | sudo bash -s -- --ha-config /path/to/config --stacks-dir /opt/stacks
```

Or offline from `ha-docker-stacks-standalone.tar.gz`:
```bash
tar -xzf ha-docker-stacks-standalone.tar.gz
sudo bash standalone/install-existing-ha.sh
```

The installer automatically:
1. Detects your existing Home Assistant container's `/config` mount via `docker inspect`.
2. Detects your Dockge `/opt/stacks` folder (override with `--stacks-dir /path/to/stacks` or `--ha-config /path/to/config`).
3. Copies `custom_components/homelab_docker/` into your existing Home Assistant config (backing up any prior copy).
4. Creates `<stacks-dir>/ha-docker-bridge/` with `compose.yaml`, `ha-docker-bridge.mjs`, and a `0600` `.env` containing a generated `BRIDGE_TOKEN`.
5. Starts `ha-docker-bridge` so it shows up directly inside Dockge!

## Optional Push Alerts & Self-Healing
Edit `<stacks-dir>/ha-docker-bridge/.env` (or edit in Dockge) to enable:
```env
AUTO_HEAL=1
HA_URL=http://127.0.0.1:8123
HA_TOKEN=<your HA long-lived access token>
HA_NOTIFY_SERVICE=notify.mobile_app_your_phone
```
Then restart the `ha-docker-bridge` stack in Dockge.

## Connect Inside Home Assistant
1. Restart Home Assistant (**Developer Tools → Restart**).
2. Go to **Settings → Devices & Services → Add Integration → HomeLab Docker Stacks**.
3. Enter `http://<server-ip>:8129` and the `BRIDGE_TOKEN` printed by the installer.
