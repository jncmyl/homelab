# HomeLab Docker Stacks — Home Assistant Custom Integration

Native, zero-dependency Home Assistant integration (`homelab_docker`) that exposes your HomeLab host telemetry, Docker Compose stacks, containers, alerts, and Power Modes directly inside Home Assistant with **UI setup (no manual YAML)**.

## Installation

### Option 1: 1-Click from HomeLab
Open **HomeLab → Home Assistant → Bridge & Setup** and click **Install Component Locally** (when Home Assistant runs on the same host with its `/config` under `/mnt/user/appdata/home-assistant`). Restart Home Assistant.

### Option 2: Download Tarball / Manual Copy
Download `homelab-docker-ha-component.tar.gz` from HomeLab and extract `custom_components/homelab_docker` into your Home Assistant `/config/custom_components/` directory, then restart Home Assistant.

### Option 3: HACS (Custom Repository)
Add your HomeLab repository URL in HACS as a custom Integration, install **HomeLab Docker Stacks**, and restart Home Assistant.

## Setup in Home Assistant
1. In HomeLab, copy your **Bridge URL** (e.g. `http://192.168.1.10:8080`) and **Bridge Bearer Token** from **Home Assistant → Bridge & Setup**.
2. In Home Assistant, go to **Settings → Devices & Services → Add Integration → HomeLab Docker Stacks**.
3. Enter your HomeLab base URL, Bearer token, and polling interval (default `15s`).

## Entities Created
- **Host Device (`HomeLab`)**: CPU %, CPU Temp, RAM %, Disk %, Running Stacks, Running Containers, Active Alerts, Health Problem binary sensor, Array Online binary sensor, Safe Mode binary sensor, Power Mode `select`, Recovery Snapshot & Refresh `button`s.
- **Per-Stack Devices** (`via_device: HomeLab`): Stack Control `switch`, Running & Problem `binary_sensor`s, Status / Running Containers / CPU / Memory `sensor`s, Restart & Pull/Update `button`s.

## Services
- `homelab_docker.stack_action` — `{ slug, action: start|stop|restart|update, force?: bool }`
- `homelab_docker.container_action` — `{ name, action: start|stop|restart }`
- `homelab_docker.set_power_mode` — `{ mode: normal|eco|away|movie|ai_boost|<custom> }`
- `homelab_docker.create_snapshot` — `{ label?: string }`
