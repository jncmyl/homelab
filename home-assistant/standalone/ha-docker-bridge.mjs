#!/usr/bin/env node
// Standalone Zero-Dependency Dockge -> Home Assistant Docker Stacks Bridge (v1.7.0)
// Pure Node.js 22 built-ins only; talks directly to /var/run/docker.sock + Dockge /stacks.

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const VERSION = '1.7.0';
const MAX_SOCKET_BYTES = 4 * 1024 * 1024;
const STATS_CACHE_MS = 6000;
const DF_CACHE_MS = 30000;
const WINDOW_MS = 15 * 60 * 1000;
const COMMON_WEB_PORTS = new Set([
  80, 443, 3000, 3001, 3002, 5000, 5001, 5055, 5678, 6767, 7878,
  8000, 8080, 8081, 8086, 8096, 8123, 8181, 8222, 8384, 8443,
  8686, 8888, 8989, 9000, 9090, 9696, 9925, 11434, 13378, 32400, 4533, 2283,
]);

const DEFAULT_PROTECTED_STACKS = new Set([
  'home-assistant',
  'homeassistant',
  'hass',
  'dockge',
  'ha-docker-bridge',
  'mosquitto',
  'tailscale',
  'pihole',
  'adguard',
  'adguardhome',
  'traefik',
  'caddy',
  'nginx-proxy-manager',
  'homelab',
]);

const POWER_MODES = {
  normal: {
    id: 'normal',
    name: 'Normal (All Stacks)',
    icon: 'play',
    description: 'Start and keep all active Dockge stacks running normally.',
    pauseCategories: [],
    ensureCategories: [
      'Smart Home', 'Network & Security', 'Media', 'Media Automation',
      'Downloads', 'AI & Automation', 'Monitoring', 'Backups & Sync', 'Dev Tools', 'System',
    ],
  },
  eco: {
    id: 'eco',
    name: 'Eco / Sleep Mode',
    icon: 'shield',
    description: 'Pause AI, download, and dev stacks while keeping smart home, DNS, and monitoring online.',
    pauseCategories: ['AI & Automation', 'Downloads', 'Media Automation', 'Dev Tools'],
    ensureCategories: ['Smart Home', 'Network & Security', 'Monitoring'],
  },
  away: {
    id: 'away',
    name: 'Away Mode',
    icon: 'power',
    description: 'Pause media and AI stacks while away; keep security, cameras, backups, and smart home running.',
    pauseCategories: ['Media', 'Media Automation', 'AI & Automation'],
    ensureCategories: ['Smart Home', 'Network & Security', 'Backups & Sync', 'Monitoring'],
  },
  movie: {
    id: 'movie',
    name: 'Movie Night',
    icon: 'play',
    description: 'Keep media servers running and pause heavy downloads, backups, and AI jobs.',
    pauseCategories: ['Downloads', 'Backups & Sync', 'AI & Automation'],
    ensureCategories: ['Media', 'Smart Home'],
  },
  ai_boost: {
    id: 'ai_boost',
    name: 'AI Boost',
    icon: 'merge',
    description: 'Run local AI & automation stacks and pause downloads and backups to free RAM/CPU.',
    pauseCategories: ['Downloads', 'Backups & Sync'],
    ensureCategories: ['AI & Automation', 'Smart Home'],
  },
};

const CATEGORY_RULES = [
  { cat: 'Smart Home', re: /home[-_]?assistant|homeassistant|zigbee|zwave|esphome|mosquitto|mqtt|frigate|scrypted|homebridge|matter|mealie/i },
  { cat: 'Media Automation', re: /sonarr|radarr|prowlarr|lidarr|readarr|bazarr|overseerr|jellyseerr|seerr|tdarr|unpackerr|flaresolverr|recyclarr/i },
  { cat: 'Media', re: /jellyfin|plex|emby|immich|audiobookshelf|navidrome|tautulli|photoprism|stash|kavita|komga|calibre/i },
  { cat: 'Downloads', re: /qbittorrent|transmission|deluge|sabnzbd|nzbget|aria2|jdownloader|rtorrent|flood/i },
  { cat: 'AI & Automation', re: /ollama|open[-_]?webui|n8n|node[-_]?red|comfyui|whisper|vllm|llama|anythingllm|litellm/i },
  { cat: 'Network & Security', re: /pihole|pi-hole|adguard|traefik|caddy|nginx[-_]?proxy|vaultwarden|bitwarden|tailscale|wireguard|wg-easy|gluetun|cloudflared|authelia|authentik|crowdsec|npm/i },
  { cat: 'Monitoring', re: /uptime[-_]?kuma|grafana|prometheus|netdata|glances|beszel|dozzle|influxdb|loki|alertmanager|healthchecks/i },
  { cat: 'Backups & Sync', re: /syncthing|duplicati|restic|kopia|borg|urbackup|nextcloud|owncloud|paperless|stirling/i },
  { cat: 'Dev Tools', re: /gitea|forgejo|gitlab|code[-_]?server|coder|jenkins|it[-_]?tools|adminer|pgadmin|portainer|dockge/i },
];

function toStackSlug(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'stack';
}

function toEntitySlug(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'stack';
}

function toDisplayName(raw) {
  const cleaned = String(raw || '')
    .replace(/^homelab-/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.replace(/\b[a-z]/g, (ch) => ch.toUpperCase()) : 'Stack';
}

function stripSlash(name) {
  return String(name || '').replace(/^\/+/, '').trim();
}

function parseHealthStatus(statusStr) {
  const raw = String(statusStr || '');
  if (/\(healthy\)/i.test(raw)) return 'healthy';
  if (/\(unhealthy\)/i.test(raw)) return 'unhealthy';
  if (/\(starting\)/i.test(raw)) return 'starting';
  return 'none';
}

function classifyStackCategory(stackName, containers = []) {
  const hay = [
    stackName,
    ...containers.map((c) => `${c.name || ''} ${c.image || ''} ${c.service || ''}`),
  ].join(' ');
  for (const rule of CATEGORY_RULES) {
    if (rule.re.test(hay)) return rule.cat;
  }
  return 'System';
}

function splitImageRef(image) {
  const raw = String(image || '').trim();
  if (!raw) return { repo: '', tag: 'latest' };
  const digestIdx = raw.indexOf('@');
  if (digestIdx !== -1) return { repo: raw.slice(0, digestIdx), tag: '' };
  const lastSlash = raw.lastIndexOf('/');
  const lastColon = raw.lastIndexOf(':');
  if (lastColon > lastSlash) {
    return { repo: raw.slice(0, lastColon), tag: raw.slice(lastColon + 1) || 'latest' };
  }
  return { repo: raw, tag: 'latest' };
}

function pickBestWebPort(publishedPorts = []) {
  const valid = publishedPorts.filter((p) => Number(p.publicPort) > 0);
  if (!valid.length) return null;
  const tcp = valid.filter((p) => (p.type || 'tcp') === 'tcp');
  const candidates = tcp.length ? tcp : valid;
  const score = (p) => {
    let s = 0;
    if (!p.ip || p.ip === '0.0.0.0' || p.ip === '::') s += 100;
    if (COMMON_WEB_PORTS.has(Number(p.publicPort))) s += 50;
    if (COMMON_WEB_PORTS.has(Number(p.privatePort))) s += 25;
    if (Number(p.publicPort) === 80 || Number(p.publicPort) === 443) s += 10;
    return s;
  };
  return [...candidates].sort((a, b) => score(b) - score(a) || a.publicPort - b.publicPort)[0].publicPort;
}

function parseSimpleComposeYaml(yamlText) {
  const lines = String(yamlText || '').split(/\r?\n/);
  const services = [];
  let inServices = false;
  let servicesIndent = -1;
  let svcIndent = -1;
  let current = null;
  let inPorts = false;

  for (const rawLine of lines) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;
    const indent = rawLine.match(/^ */)[0].length;
    const trimmed = rawLine.trim();

    if (!inServices) {
      if (/^services\s*:\s*$/.test(trimmed)) {
        inServices = true;
        servicesIndent = indent;
      }
      continue;
    }

    if (indent <= servicesIndent) {
      break;
    }

    const svcMatch = trimmed.match(/^([a-zA-Z0-9._-]+)\s*:\s*$/);
    if (svcMatch && (svcIndent === -1 || indent === svcIndent)) {
      if (current) services.push(current);
      svcIndent = indent;
      current = { service: svcMatch[1], image: '', containerName: '', ports: [] };
      inPorts = false;
      continue;
    }

    if (!current) continue;
    if (indent <= svcIndent) continue;

    if (/^ports\s*:\s*$/.test(trimmed)) {
      inPorts = true;
      continue;
    }
    if (inPorts && trimmed.startsWith('-')) {
      const pMatch = trimmed.match(/(\d{2,5})\s*:\s*(\d{2,5})/);
      if (pMatch) {
        current.ports.push({ ip: '0.0.0.0', publicPort: Number(pMatch[1]), privatePort: Number(pMatch[2]), type: 'tcp' });
      }
      continue;
    }
    if (inPorts && !trimmed.startsWith('-')) {
      inPorts = false;
    }

    const imgMatch = trimmed.match(/^image\s*:\s*["']?([^"'\s#]+)["']?/);
    if (imgMatch) {
      current.image = imgMatch[1];
      continue;
    }
    const cnMatch = trimmed.match(/^container_name\s*:\s*["']?([^"'\s#]+)["']?/);
    if (cnMatch) {
      current.containerName = cnMatch[1];
    }
  }
  if (current) services.push(current);
  return services;
}

function scanDockgeStacks(stacksDir) {
  const result = [];
  if (!stacksDir) return result;
  let entries = [];
  try {
    if (!fs.existsSync(stacksDir) || !fs.statSync(stacksDir).isDirectory()) return result;
    entries = fs.readdirSync(stacksDir, { withFileTypes: true });
  } catch {
    return result;
  }

  const composeNames = ['compose.yaml', 'compose.yml', 'docker-compose.yml', 'docker-compose.yaml'];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const dirPath = path.join(stacksDir, entry.name);
    let composeFile = '';
    for (const candidate of composeNames) {
      const full = path.join(dirPath, candidate);
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          composeFile = full;
          break;
        }
      } catch {
        // Ignore unreadable file
      }
    }
    if (!composeFile) continue;
    let services = [];
    try {
      services = parseSimpleComposeYaml(fs.readFileSync(composeFile, 'utf8'));
    } catch {
      services = [];
    }
    result.push({
      dirName: entry.name,
      slug: toStackSlug(entry.name),
      composeFile,
      services,
    });
  }
  return result;
}

function dockerSocketRequest(socketPath, apiPath, { method = 'GET', timeoutMs = 5000, parseJson = true } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (out) => {
      if (settled) return;
      settled = true;
      resolve(out);
    };

    let req;
    try {
      req = http.request(
        {
          socketPath,
          path: apiPath,
          method,
          headers: {
            Host: 'localhost',
            Accept: parseJson ? 'application/json' : '*/*',
          },
          timeout: timeoutMs,
        },
        (res) => {
          const chunks = [];
          let total = 0;
          res.on('data', (chunk) => {
            total += chunk.length;
            if (total > MAX_SOCKET_BYTES) {
              req.destroy(new Error('Docker API response exceeded limit.'));
              return;
            }
            chunks.push(chunk);
          });
          res.on('end', () => {
            const statusCode = res.statusCode || 0;
            // Docker returns 304 for already-started / already-stopped containers.
            const ok = (statusCode >= 200 && statusCode < 300) || statusCode === 304;
            const text = Buffer.concat(chunks).toString('utf8');
            if (!parseJson || statusCode === 204 || statusCode === 304 || !text) {
              return finish({ ok, statusCode, data: parseJson ? null : text, error: ok ? null : text.slice(0, 300) });
            }
            try {
              const data = JSON.parse(text);
              return finish({ ok, statusCode, data, error: ok ? null : (data?.message || text.slice(0, 300)) });
            } catch (err) {
              return finish({ ok: false, statusCode, data: null, error: err.message });
            }
          });
          res.on('error', (err) => finish({ ok: false, statusCode: res.statusCode || 0, data: null, error: err.message }));
        }
      );
    } catch (err) {
      return finish({ ok: false, statusCode: 0, data: null, error: err.message });
    }

    req.on('timeout', () => req.destroy(new Error(`Docker socket timeout (${method} ${apiPath})`)));
    req.on('error', (err) => finish({ ok: false, statusCode: 0, data: null, error: err.message }));
    req.end();
  });
}

function calcCpuPercent(stats) {
  const cpuDelta = (Number(stats?.cpu_stats?.cpu_usage?.total_usage) || 0) - (Number(stats?.precpu_stats?.cpu_usage?.total_usage) || 0);
  const sysDelta = (Number(stats?.cpu_stats?.system_cpu_usage) || 0) - (Number(stats?.precpu_stats?.system_cpu_usage) || 0);
  const onlineCpus =
    Number(stats?.cpu_stats?.online_cpus) ||
    (Array.isArray(stats?.cpu_stats?.cpu_usage?.percpu_usage) ? stats.cpu_stats.cpu_usage.percpu_usage.length : 0) ||
    1;
  if (cpuDelta <= 0 || sysDelta <= 0) return 0;
  return Math.round(Math.min(100 * onlineCpus, (cpuDelta / sysDelta) * onlineCpus * 100) * 10) / 10;
}

function calcMemoryMb(stats) {
  const usage = Number(stats?.memory_stats?.usage) || 0;
  const cache = Number(stats?.memory_stats?.stats?.inactive_file ?? stats?.memory_stats?.stats?.cache ?? 0) || 0;
  const actual = Math.max(0, usage - cache);
  return Math.round((actual / 1048576) * 10) / 10;
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let idx = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await worker(items[i], i);
    }
  });
  await Promise.all(runners);
  return results;
}

function writeJson0600(filePath, payload) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, filePath);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Ignore on platforms without chmod
  }
}

function loadOrCreateToken(dataDir, envToken) {
  if (envToken && String(envToken).trim().length >= 16) {
    return String(envToken).trim();
  }
  const tokenPath = path.join(dataDir, 'bridge-token.json');
  try {
    if (fs.existsSync(tokenPath)) {
      const parsed = JSON.parse(fs.readFileSync(tokenPath, 'utf8'));
      if (parsed?.token && String(parsed.token).length >= 24) {
        return String(parsed.token);
      }
    }
  } catch {
    // Regenerate
  }
  const token = `hlha_${crypto.randomBytes(24).toString('hex')}`;
  writeJson0600(tokenPath, { token, createdAt: Date.now() });
  return token;
}

function timingSafeBearerMatch(authHeader, expectedToken) {
  const raw = String(authHeader || '');
  if (!raw.toLowerCase().startsWith('bearer ')) return false;
  const supplied = raw.slice(7).trim();
  if (!supplied || !expectedToken) return false;
  const a = Buffer.from(supplied, 'utf8');
  const b = Buffer.from(expectedToken, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function readCpuTempC() {
  try {
    const p = '/sys/class/thermal/thermal_zone0/temp';
    if (fs.existsSync(p)) {
      const raw = Number(fs.readFileSync(p, 'utf8').trim());
      if (Number.isFinite(raw) && raw > 0) return Math.round((raw > 1000 ? raw / 1000 : raw) * 10) / 10;
    }
  } catch {
    // Not available inside all containers
  }
  return 0;
}

function readDiskPercent() {
  try {
    if (typeof fs.statfsSync === 'function') {
      const st = fs.statfsSync('/');
      if (st.blocks > 0) {
        return Math.round(((st.blocks - st.bfree) / st.blocks) * 1000) / 10;
      }
    }
  } catch {
    // Ignore
  }
  return 0;
}

function yamlStr(val) {
  return JSON.stringify(String(val ?? ''));
}

function generateLovelaceYaml({ origin, hostname, stacks, modes }) {
  const lines = [
    `# Dockge Docker Stacks Dashboard for Home Assistant (${hostname})`,
    '# Paste into: Settings -> Dashboards -> Add Dashboard -> Edit -> Raw configuration editor',
    `title: ${yamlStr(`Docker Stacks (${hostname})`)}`,
    'views:',
    '  - title: Stacks',
    '    path: docker-stacks',
    '    icon: mdi:docker',
    '    cards:',
    '      - type: horizontal-stack',
    '        cards:',
    '          - type: gauge',
    '            entity: sensor.homelab_cpu_usage',
    '            name: CPU',
    '            min: 0',
    '            max: 100',
    '            severity: { green: 0, yellow: 70, red: 88 }',
    '          - type: gauge',
    '            entity: sensor.homelab_memory_usage',
    '            name: RAM',
    '            min: 0',
    '            max: 100',
    '            severity: { green: 0, yellow: 75, red: 90 }',
    '          - type: gauge',
    '            entity: sensor.homelab_disk_usage',
    '            name: Disk',
    '            min: 0',
    '            max: 100',
    '            severity: { green: 0, yellow: 75, red: 90 }',
    '      - type: markdown',
    '        title: Docker Host Summary',
    '        content: |',
    `          **Host:** ${hostname} (\`${origin}\`)`,
    '          **Running Stacks:** {{ states("sensor.homelab_running_stacks") }} | **Stopped:** {{ states("sensor.homelab_stopped_stacks") }}',
    '          **Docker Disk:** {{ states("sensor.homelab_docker_disk_usage") }} GB | **Alerts:** {{ states("sensor.homelab_active_alerts") }}',
    '      - type: grid',
    '        title: Power & Scene Modes',
    '        columns: 3',
    '        square: false',
    '        cards:',
    ...modes.map((m) =>
      [
        '          - type: button',
        `            name: ${yamlStr(m.name)}`,
        '            icon: mdi:tune-variant',
        '            tap_action:',
        '              action: call-service',
        '              service: homelab_docker.set_power_mode',
        '              data:',
        `                mode: ${yamlStr(m.id)}`,
      ].join('\n')
    ),
    '      - type: entities',
    '        title: Stack Switches',
    '        show_header_toggle: false',
    '        entities:',
    ...stacks.map((s) =>
      [
        `          - entity: switch.homelab_${s.entitySlug}`,
        `            name: ${yamlStr(`${s.name}${s.protected ? ' (Protected)' : ''}`)}`,
        '            secondary_info: last-changed',
      ].join('\n')
    ),
  ];

  if (stacks.length) {
    lines.push('      - type: grid', '        title: Quick Open & Status', '        columns: 2', '        square: false', '        cards:');
    for (const s of stacks) {
      lines.push(
        '          - type: tile',
        `            entity: switch.homelab_${s.entitySlug}`,
        `            name: ${yamlStr(s.name)}`,
        '            icon: mdi:docker',
        '            tap_action:',
        s.webUrl
          ? `              action: url\n              url_path: ${yamlStr(s.webUrl)}`
          : '              action: more-info'
      );
    }
  }
  return `${lines.join('\n')}\n`;
}

function generateAutomationsYaml({ hostname, stacks, notifyService }) {
  const svc = /^notify\.[a-z0-9_]+$/i.test(notifyService || '') ? notifyService : 'persistent_notification.create';
  const sample = stacks.find((s) => !s.protected)?.slug || stacks[0]?.slug || 'jellyfin';
  return [
    `# Smart Automations for Dockge Docker Stacks (${hostname})`,
    '# Add to /config/automations.yaml or create via Settings -> Automations -> Edit in YAML',
    '',
    '- id: dockge_stack_unhealthy_alert',
    '  alias: "Docker: Unhealthy Stack Alert"',
    '  trigger:',
    '    - platform: state',
    '      entity_id: binary_sensor.homelab_health_problem',
    '      to: "on"',
    '      for: "00:01:00"',
    '  action:',
    `    - action: ${svc}`,
    '      data:',
    `        title: "Docker Stack Warning (${hostname})"`,
    '        message: "One or more Docker stacks reported an unhealthy container or high usage."',
    '',
    '- id: dockge_night_eco_mode',
    '  alias: "Docker: Eco Mode Overnight"',
    '  trigger:',
    '    - platform: time',
    '      at: "01:30:00"',
    '  action:',
    '    - action: homelab_docker.set_power_mode',
    '      data:',
    '        mode: eco',
    '',
    '- id: dockge_morning_normal_mode',
    '  alias: "Docker: Resume Normal Mode"',
    '  trigger:',
    '    - platform: time',
    '      at: "07:00:00"',
    '  action:',
    '    - action: homelab_docker.set_power_mode',
    '      data:',
    '        mode: normal',
    '',
    '- id: dockge_weekly_snapshot_restart',
    '  alias: "Docker: Weekly Snapshot & Stack Restart"',
    '  trigger:',
    '    - platform: time',
    '      at: "03:45:00"',
    '  condition:',
    '    - condition: time',
    '      weekday: [sun]',
    '  action:',
    '    - action: homelab_docker.create_snapshot',
    '      data:',
    '        label: "Weekly HA Auto-Snapshot"',
    '    - action: homelab_docker.stack_action',
    '      data:',
    `        slug: ${yamlStr(sample)}`,
    '        action: restart',
    '',
  ].join('\n');
}

function generatePackageYaml({ origin, hostname, stacks, modes }) {
  const baseUrl = String(origin || 'http://127.0.0.1:8129').replace(/\/+$/, '');
  return [
    `# Optional REST YAML Package for Dockge Docker Stacks (${hostname})`,
    '# Prefer the native homelab_docker custom integration for zero-YAML setup.',
    '# secrets.yaml: homelab_bridge_token: "Bearer <YOUR_BRIDGE_TOKEN>"',
    'input_select:',
    '  homelab_power_mode:',
    `    name: ${yamlStr(`Docker Power Mode (${hostname})`)}`,
    '    options:',
    ...modes.map((m) => `      - ${yamlStr(m.id)}`),
    '',
    'rest:',
    `  - resource: ${yamlStr(`${baseUrl}/api/ha/bridge/summary`)}`,
    '    scan_interval: 15',
    '    headers:',
    '      Authorization: !secret homelab_bridge_token',
    '    sensor:',
    '      - name: "HomeLab Running Stacks"',
    '        value_template: "{{ value_json.counts.runningStacks }}"',
    '        json_attributes:',
    '          - stacks',
    '          - alerts',
    '          - activeMode',
    '    binary_sensor:',
    '      - name: "HomeLab Health Problem"',
    '        device_class: problem',
    '        value_template: "{{ value_json.alerts.alertCount > 0 }}"',
    '',
    'rest_command:',
    '  homelab_stack_action:',
    `    url: ${yamlStr(`${baseUrl}/api/ha/bridge/stacks/{{ slug }}/action`)}`,
    '    method: POST',
    '    headers:',
    '      Authorization: !secret homelab_bridge_token',
    '      Content-Type: "application/json"',
    '    payload: \'{"action": "{{ action }}"}\'',
    '  homelab_set_mode:',
    `    url: ${yamlStr(`${baseUrl}/api/ha/bridge/mode`)}`,
    '    method: POST',
    '    headers:',
    '      Authorization: !secret homelab_bridge_token',
    '      Content-Type: "application/json"',
    '    payload: \'{"mode": "{{ mode }}"}\'',
    '',
    `# Discovered stacks: ${stacks.map((s) => s.slug).join(', ') || 'none'}`,
    '',
  ].join('\n');
}

function renderHelperPage() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>HA Docker Stacks Bridge</title>
  <style>
    :root { color-scheme: dark; font-family: system-ui, -apple-system, sans-serif; }
    body { margin: 0; padding: 24px; background: #0b1120; color: #e2e8f0; }
    main { max-width: 980px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
    .card { background: #111827; border: 1px solid #1f2937; border-radius: 12px; padding: 16px; }
    h1 { margin: 0 0 6px; font-size: 20px; }
    h2 { margin: 0 0 8px; font-size: 15px; }
    p, .muted { color: #94a3b8; font-size: 13px; margin: 0; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    input { flex: 1; min-width: 240px; padding: 8px 10px; border-radius: 8px; border: 1px solid #334155; background: #0f172a; color: #f8fafc; font-family: monospace; }
    button { padding: 8px 12px; border-radius: 8px; border: 1px solid #0284c7; background: #0369a1; color: #fff; cursor: pointer; font-weight: 600; font-size: 12.5px; }
    button.sec { background: #1e293b; border-color: #334155; }
    pre { margin: 0; padding: 12px; border-radius: 8px; background: #020617; border: 1px solid #1e293b; overflow: auto; max-height: 380px; font-size: 12px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
    .tile { padding: 10px; border-radius: 8px; border: 1px solid #1e293b; background: #0f172a; font-size: 12.5px; }
    .pill { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 11px; background: #1e293b; }
  </style>
</head>
<body>
  <main>
    <div class="card">
      <h1>Standalone Dockge → Home Assistant Bridge</h1>
      <p>Paste your <code>BRIDGE_TOKEN</code> (from <code>.env</code> or <code>/data/bridge-token.json</code>) to preview discovered Dockge stacks and copy tailored Home Assistant YAML.</p>
      <div class="row" style="margin-top:12px">
        <input id="tok" type="password" placeholder="hlha_..." />
        <button id="loadBtn">Load Stacks</button>
        <button id="lovelaceBtn" class="sec">Lovelace YAML</button>
        <button id="autoBtn" class="sec">Automations YAML</button>
        <button id="pkgBtn" class="sec">REST Package</button>
        <button id="copyBtn" class="sec">Copy YAML</button>
      </div>
      <p id="status" class="muted" style="margin-top:8px">Token is never stored by the server page or leaked without authentication.</p>
    </div>
    <div class="card">
      <h2>Discovered Stacks</h2>
      <div id="stacks" class="grid"><span class="muted">Enter token and click Load Stacks.</span></div>
    </div>
    <div class="card">
      <h2>Generated YAML</h2>
      <pre id="yaml"># Click Lovelace YAML, Automations YAML, or REST Package above.</pre>
    </div>
  </main>
  <script>
    const el = (id) => document.getElementById(id);
    const esc = (s) => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    async function api(p) {
      const tok = el('tok').value.trim();
      const res = await fetch(p, { headers: { Authorization: 'Bearer ' + tok } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res;
    }
    el('loadBtn').onclick = async () => {
      try {
        const data = await (await api('/api/ha/bridge/summary')).json();
        el('status').textContent = data.counts.runningStacks + '/' + data.counts.totalStacks + ' stacks running · Mode: ' + data.activeMode;
        el('stacks').innerHTML = data.stacks.map((s) =>
          '<div class="tile"><strong>' + esc(s.name) + '</strong> ' +
          '<span class="pill">' + esc(s.state) + '</span>' +
          (s.protected ? ' <span class="pill">protected</span>' : '') +
          '<div class="muted" style="margin-top:4px">' + esc(s.category) + ' · ' + s.runningCount + '/' + s.totalCount + ' ct · ' + Math.round(s.memoryMb) + ' MB</div></div>'
        ).join('') || '<span class="muted">No stacks found.</span>';
      } catch (e) { el('status').textContent = 'Error: ' + e.message; }
    };
    async function loadYaml(kind) {
      try {
        const txt = await (await api('/api/ha/bridge/generate/' + kind)).text();
        el('yaml').textContent = txt;
        el('status').textContent = 'Loaded ' + kind + ' YAML.';
      } catch (e) { el('status').textContent = 'Error: ' + e.message; }
    }
    el('lovelaceBtn').onclick = () => loadYaml('lovelace');
    el('autoBtn').onclick = () => loadYaml('automations');
    el('pkgBtn').onclick = () => loadYaml('package');
    el('copyBtn').onclick = () => navigator.clipboard?.writeText(el('yaml').textContent || '');
  </script>
</body>
</html>`;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > 1024 * 1024) {
        req.destroy(new Error('Request body too large.'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

export function createStandaloneBridgeServer(options = {}) {
  const port = Number(options.port ?? process.env.PORT ?? 8129);
  const host = String(options.host ?? process.env.HOST ?? '0.0.0.0');
  const socketPath = String(options.dockerSocketPath ?? process.env.DOCKER_SOCKET_PATH ?? '/var/run/docker.sock');
  const stacksDir = String(options.stacksDir ?? process.env.STACKS_DIR ?? '/stacks');
  const dataDir = path.resolve(options.dataDir ?? process.env.DATA_DIR ?? './data');
  const allowStackControl = options.allowStackControl !== undefined
    ? Boolean(options.allowStackControl)
    : process.env.ALLOW_STACK_CONTROL !== '0';
  const autoHealEnabled = options.autoHeal !== undefined
    ? Boolean(options.autoHeal)
    : process.env.AUTO_HEAL === '1';
  const diskAlertPct = Number(options.diskAlertPct ?? process.env.DISK_ALERT_PCT ?? 85);
  const ramAlertPct = Number(options.ramAlertPct ?? process.env.RAM_ALERT_PCT ?? 90);
  const haUrl = String(options.haUrl ?? process.env.HA_URL ?? '').trim().replace(/\/+$/, '');
  const haToken = String(options.haToken ?? process.env.HA_TOKEN ?? '').trim();
  const haNotifyService = String(options.haNotifyService ?? process.env.HA_NOTIFY_SERVICE ?? 'notify.persistent_notification').trim();
  const hostname = String(options.hostname ?? process.env.BRIDGE_HOSTNAME ?? os.hostname());
  const fetchFn = options.fetchFn ?? globalThis.fetch;

  const extraProtected = String(options.protectedStacks ?? process.env.PROTECTED_STACKS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map(toStackSlug);
  const protectedSet = new Set([...DEFAULT_PROTECTED_STACKS, ...extraProtected]);

  fs.mkdirSync(dataDir, { recursive: true });
  const bridgeToken = loadOrCreateToken(dataDir, options.bridgeToken ?? process.env.BRIDGE_TOKEN);
  const statePath = path.join(dataDir, 'bridge-state.json');

  let bridgeState = { activeMode: 'normal', healHistory: {} };
  try {
    if (fs.existsSync(statePath)) {
      const saved = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      if (saved && typeof saved === 'object') {
        bridgeState = { activeMode: saved.activeMode || 'normal', healHistory: {} };
      }
    }
  } catch {
    // Use default state
  }

  function persistState() {
    try {
      writeJson0600(statePath, { activeMode: bridgeState.activeMode, updatedAt: Date.now() });
    } catch {
      // Ignore write error
    }
  }

  let statsCache = { at: 0, byId: {} };
  let dfCache = { at: 0, dockerDiskGb: 0, info: {} };
  const alertCooldowns = new Map();
  const restartHistory = new Map();

  async function getDockerInfoAndDf() {
    const now = Date.now();
    if (dfCache.at > 0 && now - dfCache.at < DF_CACHE_MS) {
      return dfCache;
    }
    const [infoRes, dfRes] = await Promise.all([
      dockerSocketRequest(socketPath, '/info', { timeoutMs: 3000 }),
      dockerSocketRequest(socketPath, '/system/df', { timeoutMs: 5000 }),
    ]);
    let dockerDiskBytes = 0;
    if (dfRes.ok && dfRes.data) {
      if (Number(dfRes.data.LayersSize) > 0) {
        dockerDiskBytes += Number(dfRes.data.LayersSize);
      } else if (Array.isArray(dfRes.data.Images)) {
        dockerDiskBytes += dfRes.data.Images.reduce((sum, img) => sum + Math.max(0, Number(img.Size) || 0), 0);
      }
      if (Array.isArray(dfRes.data.Containers)) {
        dockerDiskBytes += dfRes.data.Containers.reduce((sum, c) => sum + Math.max(0, Number(c.SizeRw) || 0), 0);
      }
      if (Array.isArray(dfRes.data.Volumes)) {
        dockerDiskBytes += dfRes.data.Volumes.reduce((sum, v) => sum + Math.max(0, Number(v.UsageData?.Size) || 0), 0);
      }
    }
    dfCache = {
      at: now,
      dockerDiskGb: Math.round((dockerDiskBytes / 1073741824) * 10) / 10,
      info: infoRes.ok && infoRes.data ? infoRes.data : {},
    };
    return dfCache;
  }

  async function getRunningStats(containers) {
    const now = Date.now();
    if (statsCache.at > 0 && now - statsCache.at < STATS_CACHE_MS) {
      return statsCache.byId;
    }
    const running = containers.filter((c) => String(c.State || '').toLowerCase() === 'running');
    const byId = {};
    await runWithConcurrency(running, 4, async (c) => {
      const id = String(c.Id || '');
      if (!id) return;
      const res = await dockerSocketRequest(
        socketPath,
        `/containers/${encodeURIComponent(id)}/stats?stream=0&one-shot=1`,
        { timeoutMs: 3500 }
      );
      if (res.ok && res.data) {
        byId[id] = {
          cpuPct: calcCpuPercent(res.data),
          memoryMb: calcMemoryMb(res.data),
        };
      }
    });
    statsCache = { at: now, byId };
    return byId;
  }

  async function sendHaAlert({ title, message, data = {} }) {
    if (!haUrl || !haToken) return;
    try {
      const raw = haNotifyService.toLowerCase();
      let domain = 'persistent_notification';
      let service = 'create';
      if (raw.startsWith('notify.') && raw !== 'notify.persistent_notification') {
        domain = 'notify';
        service = raw.slice('notify.'.length);
      }
      const headers = {
        Authorization: `Bearer ${haToken}`,
        'Content-Type': 'application/json',
      };
      await fetchFn(`${haUrl}/api/services/${domain}/${service}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ title, message, ...(domain === 'notify' ? { data } : {}) }),
        signal: AbortSignal.timeout(4000),
      });
      await fetchFn(`${haUrl}/api/events/homelab_alert`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ title, message, ...data }),
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      // Non-fatal alert error
    }
  }

  function buildWebUrl(webPort, hostOrigin) {
    if (!webPort) return '';
    let hostName = hostname || 'localhost';
    if (hostOrigin) {
      try {
        hostName = new URL(hostOrigin).hostname || hostName;
      } catch {
        // Keep hostname
      }
    }
    return `http://${hostName}:${Number(webPort)}`;
  }

  async function getSummary(hostOrigin = '') {
    const listRes = await dockerSocketRequest(socketPath, '/containers/json?all=1', { timeoutMs: 4000 });
    const rawContainers = listRes.ok && Array.isArray(listRes.data) ? listRes.data : [];
    const [statsById, meta] = await Promise.all([
      getRunningStats(rawContainers),
      getDockerInfoAndDf(),
    ]);
    const folderStacks = scanDockgeStacks(stacksDir);
    const folderBySlug = new Map(folderStacks.map((fsItem) => [fsItem.slug, fsItem]));

    const buckets = new Map();
    for (const c of rawContainers) {
      const id = String(c.Id || '');
      const labels = c.Labels && typeof c.Labels === 'object' ? c.Labels : {};
      const name = stripSlash((Array.isArray(c.Names) && c.Names[0]) || c.Name || id.slice(0, 12));
      const composeProject = String(labels['com.docker.compose.project'] || '').trim();
      const composeService = String(labels['com.docker.compose.service'] || name).trim();
      const composeFile = String(labels['com.docker.compose.project.config_files'] || '').split(',')[0].trim();
      const slug = toStackSlug(composeProject || name);

      if (!buckets.has(slug)) {
        const folder = folderBySlug.get(slug);
        buckets.set(slug, {
          slug,
          entitySlug: toEntitySlug(slug),
          name: toDisplayName(composeProject || name),
          composeProject,
          composeFile: composeFile || folder?.composeFile || '',
          source: composeProject ? 'dockge' : 'docker',
          portsSet: new Set(),
          publishedPorts: [],
          containers: [],
        });
      }
      const bucket = buckets.get(slug);
      if (!bucket.composeFile && composeFile) bucket.composeFile = composeFile;

      const published = [];
      for (const p of Array.isArray(c.Ports) ? c.Ports : []) {
        const pub = Number(p?.PublicPort) || 0;
        if (pub <= 0) continue;
        const entry = {
          ip: String(p?.IP || '0.0.0.0'),
          publicPort: pub,
          privatePort: Number(p?.PrivatePort) || pub,
          type: String(p?.Type || 'tcp').toLowerCase(),
        };
        published.push(entry);
        bucket.publishedPorts.push(entry);
        bucket.portsSet.add(pub);
      }

      const st = statsById[id] || { cpuPct: 0, memoryMb: 0 };
      const cState = String(c.State || 'exited').toLowerCase();
      bucket.containers.push({
        id: id.slice(0, 12),
        fullId: id,
        name,
        service: composeService,
        image: String(c.Image || ''),
        state: cState,
        status: String(c.Status || cState),
        health: parseHealthStatus(c.Status),
        webPort: pickBestWebPort(published),
        cpuPct: cState === 'running' ? st.cpuPct : 0,
        memoryMb: cState === 'running' ? st.memoryMb : 0,
      });
    }

    // Add stopped/down Dockge stacks discovered purely from STACKS_DIR
    for (const folder of folderStacks) {
      if (buckets.has(folder.slug)) continue;
      const portsSet = new Set();
      const publishedPorts = [];
      const containers = folder.services.map((svc) => {
        for (const p of svc.ports || []) {
          portsSet.add(p.publicPort);
          publishedPorts.push(p);
        }
        return {
          id: '',
          fullId: '',
          name: svc.containerName || `${folder.slug}-${svc.service}`,
          service: svc.service,
          image: svc.image || '',
          state: 'stopped',
          status: 'Not created (compose down)',
          health: 'none',
          webPort: pickBestWebPort(svc.ports || []),
          cpuPct: 0,
          memoryMb: 0,
        };
      });
      buckets.set(folder.slug, {
        slug: folder.slug,
        entitySlug: toEntitySlug(folder.slug),
        name: toDisplayName(folder.dirName),
        composeProject: folder.dirName,
        composeFile: folder.composeFile,
        source: 'dockge-stopped',
        portsSet,
        publishedPorts,
        containers,
      });
    }

    const stacks = [];
    for (const bucket of buckets.values()) {
      const totalCount = bucket.containers.length;
      const runningCount = bucket.containers.filter((c) => c.state === 'running').length;
      const unhealthyCount = bucket.containers.filter((c) => c.health === 'unhealthy').length;
      let state = 'stopped';
      if (unhealthyCount > 0) state = 'degraded';
      else if (totalCount > 0 && runningCount === totalCount) state = 'running';
      else if (runningCount > 0) state = 'partial';

      const cpuPct = Math.round(bucket.containers.reduce((sum, c) => sum + c.cpuPct, 0) * 10) / 10;
      const memoryMb = Math.round(bucket.containers.reduce((sum, c) => sum + c.memoryMb, 0) * 10) / 10;
      const webPort = pickBestWebPort(bucket.publishedPorts);
      const ports = Array.from(bucket.portsSet).sort((a, b) => a - b);
      const isProtected =
        protectedSet.has(bucket.slug) ||
        protectedSet.has(toStackSlug(bucket.composeProject)) ||
        protectedSet.has(bucket.entitySlug.replace(/_/g, '-'));

      stacks.push({
        slug: bucket.slug,
        entitySlug: bucket.entitySlug,
        name: bucket.name,
        composeProject: bucket.composeProject,
        composeFile: bucket.composeFile,
        category: classifyStackCategory(bucket.name, bucket.containers),
        state,
        runningCount,
        totalCount,
        unhealthyCount,
        healthy: unhealthyCount === 0 && (state === 'running' || state === 'stopped'),
        cpuPct,
        memoryMb,
        ports,
        webPort,
        webUrl: buildWebUrl(webPort, hostOrigin),
        protected: isProtected,
        source: bucket.source,
        containers: bucket.containers.sort((a, b) => a.name.localeCompare(b.name)),
      });
    }

    stacks.sort((a, b) => {
      const aUp = a.runningCount > 0 ? 0 : 1;
      const bUp = b.runningCount > 0 ? 0 : 1;
      if (aUp !== bUp) return aUp - bUp;
      return a.name.localeCompare(b.name);
    });

    const totalMem = Number(meta.info?.MemTotal) || os.totalmem();
    const hostRamPct = os.totalmem() > 0
      ? Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 1000) / 10
      : 0;
    const totalCpuSum = Math.min(100, Math.round(stacks.reduce((s, st) => s + st.cpuPct, 0) * 10) / 10);
    const load1 = os.loadavg()[0] || 0;
    const cores = Number(meta.info?.NCPU) || os.cpus().length || 1;
    const cpuPercent = totalCpuSum > 0 ? totalCpuSum : Math.min(100, Math.round((load1 / cores) * 1000) / 10);
    const diskPercent = readDiskPercent();

    const alerts = [];
    for (const st of stacks) {
      if (st.unhealthyCount > 0 || st.state === 'degraded') {
        const bad = st.containers.filter((c) => c.health === 'unhealthy').map((c) => c.name);
        alerts.push({
          key: `unhealthy:${st.slug}`,
          severity: 'critical',
          category: 'container_unhealthy',
          title: `${st.name} unhealthy`,
          message: bad.length ? `Unhealthy: ${bad.join(', ')}` : 'Failing healthcheck',
          target: st.slug,
        });
      } else if (st.state === 'partial') {
        alerts.push({
          key: `partial:${st.slug}`,
          severity: 'warning',
          category: 'stack_degraded',
          title: `${st.name} partially running`,
          message: `${st.runningCount}/${st.totalCount} containers running`,
          target: st.slug,
        });
      }
    }
    if (diskPercent >= diskAlertPct) {
      alerts.push({
        key: 'disk:high',
        severity: diskPercent >= 95 ? 'critical' : 'warning',
        category: 'storage_high',
        title: `Disk usage at ${Math.round(diskPercent)}%`,
        message: `Threshold is ${diskAlertPct}%`,
        target: 'disk',
      });
    }
    if (hostRamPct >= ramAlertPct) {
      alerts.push({
        key: 'ram:high',
        severity: 'warning',
        category: 'ram_high',
        title: `Memory usage at ${Math.round(hostRamPct)}%`,
        message: `Threshold is ${ramAlertPct}%`,
        target: 'memory',
      });
    }

    const runningStacks = stacks.filter((st) => st.runningCount > 0).length;
    const runningContainers = stacks.reduce((sum, st) => sum + st.runningCount, 0);
    const totalContainers = stacks.reduce((sum, st) => sum + st.totalCount, 0);

    return {
      ok: true,
      timestamp: Date.now(),
      mode: listRes.ok ? 'live' : 'offline',
      activeMode: bridgeState.activeMode || 'normal',
      modes: Object.values(POWER_MODES),
      host: {
        hostname,
        version: VERSION,
        dockerVersion: meta.info?.ServerVersion || '',
        dockerDiskGb: meta.dockerDiskGb || 0,
        memTotalGb: Math.round((totalMem / 1073741824) * 10) / 10,
        cpuPercent,
        cpuTempC: readCpuTempC(),
        memoryPercent: hostRamPct,
        diskPercent,
        uptimeSec: Math.floor(os.uptime()),
        arrayStatus: listRes.ok ? 'started' : 'stopped',
        safeMode: false,
        allowStackControl,
      },
      counts: {
        totalStacks: stacks.length,
        runningStacks,
        stoppedStacks: Math.max(0, stacks.length - runningStacks),
        unhealthyStacks: stacks.filter((st) => st.unhealthyCount > 0).length,
        runningContainers,
        totalContainers,
      },
      alerts: {
        status: alerts.some((a) => a.severity === 'critical') ? 'critical' : alerts.length ? 'warning' : 'healthy',
        healthy: alerts.length === 0,
        alertCount: alerts.length,
        alerts,
      },
      stacks,
    };
  }

  async function executeContainerAction(targetIdOrName, action) {
    if (!['start', 'stop', 'restart'].includes(action)) {
      return { ok: false, status: 400, error: 'Invalid container action.' };
    }
    const qs = action === 'start' ? '' : '?t=15';
    const res = await dockerSocketRequest(
      socketPath,
      `/containers/${encodeURIComponent(targetIdOrName)}/${action}${qs}`,
      { method: 'POST', timeoutMs: 25000 }
    );
    statsCache.at = 0;
    return res.ok
      ? { ok: true, target: targetIdOrName, action, statusCode: res.statusCode }
      : { ok: false, status: res.statusCode || 500, error: res.error || `Docker ${action} failed.` };
  }

  async function executeStackAction(slugRaw, action, { force = false } = {}) {
    if (!allowStackControl) {
      return { ok: false, status: 403, error: 'Stack control is disabled (ALLOW_STACK_CONTROL=0).' };
    }
    if (!['start', 'stop', 'restart', 'update'].includes(action)) {
      return { ok: false, status: 400, error: 'Action must be start, stop, restart, or update.' };
    }
    const summary = await getSummary();
    const targetSlug = toStackSlug(slugRaw);
    const stack = summary.stacks.find((st) => st.slug === targetSlug || st.entitySlug === toEntitySlug(slugRaw));
    if (!stack) {
      return { ok: false, status: 404, error: `Stack "${slugRaw}" not found.` };
    }
    if (stack.protected && action === 'stop' && !force) {
      return {
        ok: false,
        status: 403,
        protected: true,
        error: `Stack "${stack.name}" is protected from remote stop to prevent lockout.`,
      };
    }

    const activeContainers = stack.containers.filter((c) => c.fullId || c.id);
    if (!activeContainers.length) {
      return {
        ok: false,
        status: 409,
        error: `Stack "${stack.name}" has no created containers yet (${stack.composeFile || 'compose down'}). Deploy it once in Dockge to create containers.`,
      };
    }

    if (action === 'update') {
      const seenImages = new Set();
      const pulled = [];
      for (const c of activeContainers) {
        if (!c.image || seenImages.has(c.image)) continue;
        seenImages.add(c.image);
        const { repo, tag } = splitImageRef(c.image);
        if (!repo) continue;
        const q = `fromImage=${encodeURIComponent(repo)}${tag ? `&tag=${encodeURIComponent(tag)}` : ''}`;
        const pullRes = await dockerSocketRequest(socketPath, `/images/create?${q}`, {
          method: 'POST',
          timeoutMs: 120000,
          parseJson: false,
        });
        pulled.push({ image: c.image, ok: pullRes.ok, error: pullRes.error || null });
      }
      const restarted = [];
      for (const c of activeContainers) {
        restarted.push({ name: c.name, ...(await executeContainerAction(c.fullId || c.name, 'restart')) });
      }
      return {
        ok: restarted.every((r) => r.ok),
        slug: stack.slug,
        action: 'update',
        pulled,
        restarted,
      };
    }

    const results = [];
    for (const c of activeContainers) {
      results.push({ name: c.name, ...(await executeContainerAction(c.fullId || c.name, action)) });
    }
    const allOk = results.every((r) => r.ok);
    return {
      ok: allOk,
      status: allOk ? 200 : 500,
      slug: stack.slug,
      action,
      results,
      error: allOk ? null : results.filter((r) => !r.ok).map((r) => `${r.name}: ${r.error}`).join('; '),
    };
  }

  async function applyMode(modeIdRaw) {
    if (!allowStackControl) {
      return { ok: false, status: 403, error: 'Stack control is disabled (ALLOW_STACK_CONTROL=0).' };
    }
    const modeId = toEntitySlug(modeIdRaw);
    const mode = POWER_MODES[modeId];
    if (!mode) {
      return { ok: false, status: 400, error: `Unknown mode "${modeIdRaw}".` };
    }
    const summary = await getSummary();
    const pauseCats = new Set(mode.pauseCategories.map((c) => c.toLowerCase()));
    const ensureCats = new Set(mode.ensureCategories.map((c) => c.toLowerCase()));
    const started = [];
    const stopped = [];
    const skippedProtected = [];
    const failed = [];

    for (const st of summary.stacks) {
      const cat = st.category.toLowerCase();
      if (pauseCats.has(cat)) {
        if (st.protected) {
          if (st.runningCount > 0) skippedProtected.push(st.slug);
          continue;
        }
        if (st.runningCount > 0) {
          const r = await executeStackAction(st.slug, 'stop');
          if (r.ok) stopped.push(st.slug);
          else failed.push({ slug: st.slug, error: r.error });
        }
      } else if (ensureCats.has(cat) && st.runningCount < st.totalCount && st.containers.some((c) => c.fullId)) {
        const r = await executeStackAction(st.slug, 'start');
        if (r.ok) started.push(st.slug);
        else failed.push({ slug: st.slug, error: r.error });
      }
    }
    bridgeState.activeMode = mode.id;
    persistState();
    return { ok: true, activeMode: mode.id, mode, started, stopped, skippedProtected, failed };
  }

  async function evaluateWatchdog() {
    const summary = await getSummary();
    const now = Date.now();
    if (autoHealEnabled && allowStackControl) {
      for (const st of summary.stacks) {
        if (st.unhealthyCount <= 0 || st.protected) continue;
        const recent = (restartHistory.get(st.slug) || []).filter((ts) => now - ts < WINDOW_MS);
        if (recent.length >= 3) continue;
        const res = await executeStackAction(st.slug, 'restart');
        recent.push(now);
        restartHistory.set(st.slug, recent);
        if (res.ok) {
          await sendHaAlert({
            title: `Docker Auto-Heal: ${st.name}`,
            message: `Restarted unhealthy stack "${st.name}" (${recent.length}/3 in 15m).`,
            data: { stack: st.slug, event: 'healed' },
          });
        }
      }
    }
    for (const alert of summary.alerts.alerts) {
      const lastAt = alertCooldowns.get(alert.key) || 0;
      if (now - lastAt < WINDOW_MS) continue;
      alertCooldowns.set(alert.key, now);
      await sendHaAlert({
        title: `Docker ${alert.severity === 'critical' ? 'Critical' : 'Warning'}: ${alert.title}`,
        message: alert.message,
        data: { category: alert.category, target: alert.target, severity: alert.severity },
      });
    }
  }

  let watchdogTimer = null;
  if (options.enableWatchdog !== false) {
    watchdogTimer = setInterval(() => {
      evaluateWatchdog().catch(() => {});
    }, 30000);
    watchdogTimer.unref?.();
  }

  const server = http.createServer(async (req, res) => {
    try {
      const hostHdr = String(req.headers.host || `${host}:${port}`);
      const origin = `http://${hostHdr}`;
      const reqUrl = new URL(req.url || '/', origin);
      const pathname = decodeURIComponent(reqUrl.pathname);

      if (req.method === 'GET' && pathname === '/health') {
        return sendJson(res, 200, { status: 'ok', version: VERSION, mode: 'standalone-dockge' });
      }

      if (req.method === 'GET' && pathname === '/') {
        const html = renderHelperPage();
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        });
        return res.end(html);
      }

      if (!pathname.startsWith('/api/ha/bridge/')) {
        return sendJson(res, 404, { error: 'Not found.' });
      }

      if (!timingSafeBearerMatch(req.headers.authorization, bridgeToken)) {
        return sendJson(res, 401, { error: 'Unauthorized: invalid or missing Bearer token.' });
      }

      if (req.method === 'GET' && pathname === '/api/ha/bridge/summary') {
        return sendJson(res, 200, await getSummary(origin));
      }

      if (req.method === 'GET' && pathname === '/api/ha/bridge/stacks') {
        const summary = await getSummary(origin);
        return sendJson(res, 200, { stacks: summary.stacks, counts: summary.counts, mode: summary.mode });
      }

      const stackMatch = pathname.match(/^\/api\/ha\/bridge\/stacks\/([^/]+)\/action$/);
      if (req.method === 'POST' && stackMatch) {
        const body = await readJsonBody(req);
        const result = await executeStackAction(decodeURIComponent(stackMatch[1]), String(body.action || '').toLowerCase(), {
          force: Boolean(body.force),
        });
        return sendJson(res, result.status || (result.ok ? 200 : 400), result);
      }

      const ctMatch = pathname.match(/^\/api\/ha\/bridge\/containers\/([^/]+)\/action$/);
      if (req.method === 'POST' && ctMatch) {
        if (!allowStackControl) {
          return sendJson(res, 403, { error: 'Container control is disabled (ALLOW_STACK_CONTROL=0).' });
        }
        const body = await readJsonBody(req);
        const name = decodeURIComponent(ctMatch[1]);
        const action = String(body.action || '').toLowerCase();
        if (protectedSet.has(toStackSlug(name)) && action === 'stop' && !body.force) {
          return sendJson(res, 403, { error: `Container "${name}" is protected from remote stop.` });
        }
        const result = await executeContainerAction(name, action);
        return sendJson(res, result.status || (result.ok ? 200 : 400), result);
      }

      if (req.method === 'POST' && pathname === '/api/ha/bridge/mode') {
        const body = await readJsonBody(req);
        const result = await applyMode(body.mode);
        return sendJson(res, result.status || (result.ok ? 200 : 400), result);
      }

      if (req.method === 'POST' && pathname === '/api/ha/bridge/snapshot') {
        const body = await readJsonBody(req);
        const summary = await getSummary(origin);
        const snapId = `snap_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const snapDir = path.join(dataDir, 'snapshots');
        const snap = {
          id: snapId,
          label: String(body.label || 'Home Assistant Snapshot').slice(0, 80),
          createdAt: Date.now(),
          activeMode: summary.activeMode,
          counts: summary.counts,
          stacks: summary.stacks.map((s) => ({
            slug: s.slug,
            state: s.state,
            runningCount: s.runningCount,
            totalCount: s.totalCount,
          })),
        };
        writeJson0600(path.join(snapDir, `${snapId}.json`), snap);
        return sendJson(res, 201, { ok: true, snapshot: snap });
      }

      const genMatch = pathname.match(/^\/api\/ha\/bridge\/generate\/(lovelace|automations|package)$/);
      if (req.method === 'GET' && genMatch) {
        const kind = genMatch[1];
        const summary = await getSummary(origin);
        const args = {
          origin,
          hostname: summary.host.hostname,
          stacks: summary.stacks,
          modes: summary.modes,
          notifyService: haNotifyService,
        };
        const yaml =
          kind === 'lovelace'
            ? generateLovelaceYaml(args)
            : kind === 'automations'
              ? generateAutomationsYaml(args)
              : generatePackageYaml(args);
        res.writeHead(200, {
          'Content-Type': 'text/yaml; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        return res.end(yaml);
      }

      return sendJson(res, 404, { error: 'Unknown bridge endpoint.' });
    } catch (err) {
      return sendJson(res, 500, { error: err?.message || 'Bridge error.' });
    }
  });

  server.on('close', () => {
    if (watchdogTimer) {
      clearInterval(watchdogTimer);
      watchdogTimer = null;
    }
  });

  return { server, token: bridgeToken, getSummary, executeStackAction, applyMode, evaluateWatchdog };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT || 8129);
  const host = process.env.HOST || '0.0.0.0';
  const { server } = createStandaloneBridgeServer({ port, host });
  server.listen(port, host, () => {
    console.log(`HA Docker Stacks Bridge v${VERSION} listening on http://${host}:${port}`);
    console.log(`Stacks dir   : ${process.env.STACKS_DIR || '/stacks'}`);
    console.log(`Docker sock  : ${process.env.DOCKER_SOCKET_PATH || '/var/run/docker.sock'}`);
  });
}
