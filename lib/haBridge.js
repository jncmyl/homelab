import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_POWER_MODES, toHaEntitySlug } from './dockerStacks.js';
import { SimpleMqttClient } from './mqttClient.js';

export const DEFAULT_HA_CONFIG = {
  bridgeEnabled: true,
  allowStackControl: false, // Safe read-only default until user enables
  haUrl: '',
  notifyService: 'notify.persistent_notification',
  activeMode: 'normal',
  protectedStacks: ['homelab', 'home-assistant', 'mosquitto'],
  pinnedEntities: [],
  autoHeal: {
    enabled: false,
    maxRestartsPer15m: 3,
    notifyOnHeal: true,
    excludedStacks: ['homelab', 'home-assistant'],
  },
  alertThresholds: {
    diskPercent: 85,
    cpuTempC: 78,
    driveTempC: 50,
    ramPercent: 90,
    notifyOnAlerts: true,
  },
  mqtt: {
    enabled: false,
    host: '127.0.0.1',
    port: 1883,
    username: '',
    discoveryPrefix: 'homeassistant',
    topicPrefix: 'homelab',
  },
  customModes: [],
};

const INTERACTIVE_HA_DOMAINS = new Set([
  'light',
  'switch',
  'scene',
  'script',
  'climate',
  'media_player',
  'fan',
  'lock',
  'cover',
  'automation',
  'input_boolean',
  'sensor',
  'binary_sensor',
]);

function clampInt(val, min, max, fallback) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanSlugList(raw, fallback = []) {
  if (!Array.isArray(raw)) return [...fallback];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const clean = String(item || '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 64) break;
  }
  return out;
}

function cleanEntityList(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const clean = String(item || '').trim().toLowerCase().slice(0, 128);
    if (!/^[a-z0-9_]+\.[a-z0-9_]+$/.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 48) break;
  }
  return out;
}

function cleanTopicPrefix(raw, fallback) {
  const clean = String(raw || fallback || '')
    .trim()
    .replace(/[^a-zA-Z0-9_/-]/g, '')
    .replace(/^\/+|\/+$/g, '')
    .slice(0, 64);
  return clean || fallback;
}

export function normalizeHaConfig(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const heal = src.autoHeal && typeof src.autoHeal === 'object' ? src.autoHeal : {};
  const thresh = src.alertThresholds && typeof src.alertThresholds === 'object' ? src.alertThresholds : {};
  const mqtt = src.mqtt && typeof src.mqtt === 'object' ? src.mqtt : {};

  let haUrl = String(src.haUrl ?? '').trim().slice(0, 260);
  if (haUrl) {
    const check = validateHaUrl(haUrl);
    haUrl = check.ok ? check.origin : '';
  }

  let notifyService = String(src.notifyService || DEFAULT_HA_CONFIG.notifyService).trim().slice(0, 80);
  if (!/^(notify|persistent_notification)\.[a-z0-9_]+$/i.test(notifyService)) {
    notifyService = DEFAULT_HA_CONFIG.notifyService;
  }

  const customModes = Array.isArray(src.customModes)
    ? src.customModes
        .filter((m) => m && typeof m === 'object' && m.id && m.name)
        .slice(0, 12)
        .map((m) => ({
          id: toHaEntitySlug(m.id),
          name: String(m.name).trim().slice(0, 48),
          icon: String(m.icon || 'play').slice(0, 24),
          description: String(m.description || '').trim().slice(0, 180),
          pauseCategories: Array.isArray(m.pauseCategories) ? m.pauseCategories.map((c) => String(c).slice(0, 48)).slice(0, 20) : [],
          ensureCategories: Array.isArray(m.ensureCategories) ? m.ensureCategories.map((c) => String(c).slice(0, 48)).slice(0, 20) : [],
          pauseStacks: cleanSlugList(m.pauseStacks),
          ensureStacks: cleanSlugList(m.ensureStacks),
        }))
    : [];

  return {
    bridgeEnabled: src.bridgeEnabled !== false,
    allowStackControl: Boolean(src.allowStackControl),
    haUrl,
    notifyService: notifyService.toLowerCase(),
    activeMode: toHaEntitySlug(src.activeMode || 'normal'),
    protectedStacks: cleanSlugList(src.protectedStacks, DEFAULT_HA_CONFIG.protectedStacks),
    pinnedEntities: cleanEntityList(src.pinnedEntities),
    autoHeal: {
      enabled: Boolean(heal.enabled),
      maxRestartsPer15m: clampInt(heal.maxRestartsPer15m, 1, 10, DEFAULT_HA_CONFIG.autoHeal.maxRestartsPer15m),
      notifyOnHeal: heal.notifyOnHeal !== false,
      excludedStacks: cleanSlugList(heal.excludedStacks, DEFAULT_HA_CONFIG.autoHeal.excludedStacks),
    },
    alertThresholds: {
      diskPercent: clampInt(thresh.diskPercent, 50, 99, DEFAULT_HA_CONFIG.alertThresholds.diskPercent),
      cpuTempC: clampInt(thresh.cpuTempC, 45, 105, DEFAULT_HA_CONFIG.alertThresholds.cpuTempC),
      driveTempC: clampInt(thresh.driveTempC, 30, 80, DEFAULT_HA_CONFIG.alertThresholds.driveTempC),
      ramPercent: clampInt(thresh.ramPercent, 50, 99, DEFAULT_HA_CONFIG.alertThresholds.ramPercent),
      notifyOnAlerts: thresh.notifyOnAlerts !== false,
    },
    mqtt: {
      enabled: Boolean(mqtt.enabled),
      host: String(mqtt.host || DEFAULT_HA_CONFIG.mqtt.host).trim().slice(0, 128),
      port: clampInt(mqtt.port, 1, 65535, DEFAULT_HA_CONFIG.mqtt.port),
      username: String(mqtt.username || '').trim().slice(0, 128),
      discoveryPrefix: cleanTopicPrefix(mqtt.discoveryPrefix, 'homeassistant'),
      topicPrefix: cleanTopicPrefix(mqtt.topicPrefix, 'homelab'),
    },
    customModes,
  };
}

function writeJson0600(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, filePath);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Ignore on platforms without chmod semantics
  }
}

export function loadOrCreateHaBridgeToken(dataDir) {
  if (process.env.HOMELAB_HA_TOKEN && process.env.HOMELAB_HA_TOKEN.trim().length >= 20) {
    return process.env.HOMELAB_HA_TOKEN.trim();
  }
  const tokenPath = path.join(dataDir, 'ha-bridge-token.json');
  try {
    if (fs.existsSync(tokenPath)) {
      const parsed = JSON.parse(fs.readFileSync(tokenPath, 'utf8'));
      if (parsed?.token && String(parsed.token).length >= 24) {
        return String(parsed.token);
      }
    }
  } catch {
    // Regenerate below
  }
  const token = `hlha_${crypto.randomBytes(24).toString('hex')}`;
  writeJson0600(tokenPath, { token, createdAt: Date.now() });
  return token;
}

export function rotateHaBridgeToken(dataDir) {
  const tokenPath = path.join(dataDir, 'ha-bridge-token.json');
  const token = `hlha_${crypto.randomBytes(24).toString('hex')}`;
  writeJson0600(tokenPath, { token, createdAt: Date.now(), rotatedAt: Date.now() });
  return token;
}

export function timingSafeBearerMatch(authHeader, expectedToken) {
  const raw = String(authHeader || '');
  if (!raw.toLowerCase().startsWith('bearer ')) return false;
  const supplied = raw.slice(7).trim();
  if (!supplied || !expectedToken) return false;
  const a = Buffer.from(supplied, 'utf8');
  const b = Buffer.from(expectedToken, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function loadHaSecrets(dataDir) {
  const secretsPath = path.join(dataDir, 'ha-secrets.json');
  try {
    if (fs.existsSync(secretsPath)) {
      const parsed = JSON.parse(fs.readFileSync(secretsPath, 'utf8'));
      return {
        haToken: String(parsed?.haToken || ''),
        mqttPassword: String(parsed?.mqttPassword || ''),
      };
    }
  } catch {
    // Return empty secrets
  }
  return { haToken: '', mqttPassword: '' };
}

export function saveHaSecrets(dataDir, patch = {}) {
  const current = loadHaSecrets(dataDir);
  const next = {
    haToken: patch.haToken !== undefined ? String(patch.haToken || '').trim() : current.haToken,
    mqttPassword: patch.mqttPassword !== undefined ? String(patch.mqttPassword || '') : current.mqttPassword,
    updatedAt: Date.now(),
  };
  writeJson0600(path.join(dataDir, 'ha-secrets.json'), next);
  return next;
}

export function maskToken(tok) {
  const clean = String(tok || '');
  if (!clean) return '';
  if (clean.length <= 8) return '••••••••';
  const prefix = clean.startsWith('hlha_') ? 'hlha_' : '';
  return `${prefix}••••${clean.slice(-4)}`;
}

function isBlockedMetadataHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'metadata.google.internal' ||
    h === 'metadata.goog' ||
    h === '0.0.0.0' ||
    h === '::' ||
    h.startsWith('169.254.') ||
    h.startsWith('fd00:ec2:') ||
    h.includes('::ffff:169.254.') ||
    h.includes('::ffff:0.0.0.0')
  ) {
    return true;
  }
  return false;
}

export function validateHaUrl(raw) {
  const text = String(raw || '').trim();
  if (!text) return { ok: false, error: 'Home Assistant URL is required.' };
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    return { ok: false, error: 'Invalid Home Assistant URL.' };
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, error: 'Home Assistant URL must use http:// or https://.' };
  }
  if (isBlockedMetadataHost(parsed.hostname)) {
    return { ok: false, error: 'Blocked metadata or unspecified host address.' };
  }
  return { ok: true, origin: parsed.origin, url: parsed };
}

export function validateMqttHost(raw) {
  const host = String(raw || '').trim().replace(/^\[|\]$/g, '');
  if (!host) return { ok: false, error: 'MQTT broker host is required.' };
  if (isBlockedMetadataHost(host)) {
    return { ok: false, error: 'MQTT broker host is blocked.' };
  }
  if (!/^[a-zA-Z0-9.:_-]{1,128}$/.test(host)) {
    return { ok: false, error: 'Invalid MQTT broker hostname or IP.' };
  }
  return { ok: true, host };
}

export async function testHaConnection({ haUrl, haToken, fetchFn = globalThis.fetch } = {}) {
  const checked = validateHaUrl(haUrl);
  if (!checked.ok) return { ok: false, error: checked.error };
  const token = String(haToken || '').trim();
  if (!token) return { ok: false, error: 'Home Assistant Long-Lived Access Token is required.' };

  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
  try {
    const apiRes = await fetchFn(`${checked.origin}/api/`, {
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(4000),
    });
    if (apiRes.status === 401 || apiRes.status === 403) {
      return { ok: false, status: apiRes.status, error: 'Home Assistant rejected the access token (401/403).' };
    }
    if (!apiRes.ok) {
      return { ok: false, status: apiRes.status, error: `Home Assistant returned HTTP ${apiRes.status}.` };
    }
    const apiJson = await apiRes.json().catch(() => ({}));
    let config = {};
    try {
      const cfgRes = await fetchFn(`${checked.origin}/api/config`, {
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(4000),
      });
      if (cfgRes.ok) config = await cfgRes.json().catch(() => ({}));
    } catch {
      // Optional config info
    }
    return {
      ok: true,
      message: apiJson.message || 'API running.',
      version: config.version || '',
      locationName: config.location_name || '',
      state: config.state || 'RUNNING',
      origin: checked.origin,
    };
  } catch (err) {
    return { ok: false, error: `Could not reach Home Assistant: ${err.message}` };
  }
}

export function getDemoHaEntities() {
  return [
    { entity_id: 'light.living_room', domain: 'light', name: 'Living Room Lights', state: 'on', icon: 'mdi:lightbulb', pinned: true, demo: true, attributes: { brightness: 190 } },
    { entity_id: 'light.office_desk', domain: 'light', name: 'Office Desk Lamp', state: 'off', icon: 'mdi:desk-lamp', pinned: true, demo: true, attributes: {} },
    { entity_id: 'switch.server_rack_fan', domain: 'switch', name: 'Server Rack Cooling Fan', state: 'on', icon: 'mdi:fan', pinned: true, demo: true, attributes: {} },
    { entity_id: 'scene.movie_night', domain: 'scene', name: 'Movie Night Scene', state: 'scening', icon: 'mdi:movie-open', pinned: true, demo: true, attributes: {} },
    { entity_id: 'scene.goodnight', domain: 'scene', name: 'Goodnight Shutdown', state: 'scening', icon: 'mdi:weather-night', pinned: false, demo: true, attributes: {} },
    { entity_id: 'climate.home_thermostat', domain: 'climate', name: 'Home Thermostat', state: 'heat_cool', icon: 'mdi:thermostat', pinned: false, demo: true, attributes: { current_temperature: 71, temperature: 70 } },
    { entity_id: 'script.backup_reminder', domain: 'script', name: 'Announce Backup Complete', state: 'off', icon: 'mdi:bullhorn', pinned: false, demo: true, attributes: {} },
  ];
}

export async function fetchHaEntities({ haUrl, haToken, pinnedEntities = [], fetchFn = globalThis.fetch } = {}) {
  const checked = validateHaUrl(haUrl);
  if (!checked.ok) return { ok: false, live: false, error: checked.error, entities: [] };
  const token = String(haToken || '').trim();
  if (!token) return { ok: false, live: false, error: 'Missing Home Assistant access token.', entities: [] };

  const pinSet = new Set(cleanEntityList(pinnedEntities));
  try {
    const resp = await fetchFn(`${checked.origin}/api/states`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    });
    if (!resp.ok) {
      return { ok: false, live: false, error: `Home Assistant returned HTTP ${resp.status}.`, entities: [] };
    }
    const states = await resp.json();
    const list = (Array.isArray(states) ? states : [])
      .map((item) => {
        const entityId = String(item?.entity_id || '').trim().toLowerCase();
        const domain = entityId.split('.')[0] || '';
        if (!entityId || !INTERACTIVE_HA_DOMAINS.has(domain)) return null;
        return {
          entity_id: entityId,
          domain,
          name: String(item?.attributes?.friendly_name || entityId),
          state: String(item?.state ?? 'unknown'),
          icon: String(item?.attributes?.icon || ''),
          pinned: pinSet.has(entityId),
          unit: String(item?.attributes?.unit_of_measurement || ''),
          demo: false,
          attributes: item?.attributes || {},
        };
      })
      .filter(Boolean)
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        if (a.domain !== b.domain) return a.domain.localeCompare(b.domain);
        return a.name.localeCompare(b.name);
      })
      .slice(0, 160);

    return { ok: true, live: true, entities: list };
  } catch (err) {
    return { ok: false, live: false, error: `Failed to fetch HA entities: ${err.message}`, entities: [] };
  }
}

export async function callHaService({
  haUrl,
  haToken,
  domain,
  service,
  serviceData = {},
  fetchFn = globalThis.fetch,
} = {}) {
  const checked = validateHaUrl(haUrl);
  if (!checked.ok) return { ok: false, error: checked.error };
  const token = String(haToken || '').trim();
  if (!token) return { ok: false, error: 'Missing Home Assistant access token.' };
  const cleanDomain = String(domain || '').trim().toLowerCase();
  const cleanService = String(service || '').trim().toLowerCase();
  if (!/^[a-z0-9_]{1,48}$/.test(cleanDomain) || !/^[a-z0-9_]{1,48}$/.test(cleanService)) {
    return { ok: false, error: 'Invalid Home Assistant domain or service name.' };
  }

  try {
    const resp = await fetchFn(`${checked.origin}/api/services/${cleanDomain}/${cleanService}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(serviceData && typeof serviceData === 'object' ? serviceData : {}),
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    });
    if (!resp.ok) {
      return { ok: false, status: resp.status, error: `Home Assistant service call failed (HTTP ${resp.status}).` };
    }
    const result = await resp.json().catch(() => []);
    return { ok: true, domain: cleanDomain, service: cleanService, result };
  } catch (err) {
    return { ok: false, error: `Home Assistant service error: ${err.message}` };
  }
}

export async function sendHaNotification({
  haUrl,
  haToken,
  notifyService = 'notify.persistent_notification',
  title = 'HomeLab Alert',
  message = '',
  data = null,
  fireEvent = true,
  fetchFn = globalThis.fetch,
} = {}) {
  const rawSvc = String(notifyService || 'notify.persistent_notification').trim().toLowerCase();
  let domain = 'persistent_notification';
  let service = 'create';
  if (rawSvc.startsWith('notify.') && rawSvc !== 'notify.persistent_notification') {
    domain = 'notify';
    service = rawSvc.slice('notify.'.length);
  }
  const payload = { title: String(title || 'HomeLab Alert'), message: String(message || '') };
  if (domain === 'notify' && data && typeof data === 'object') {
    payload.data = data;
  }
  const res = await callHaService({ haUrl, haToken, domain, service, serviceData: payload, fetchFn });

  if (fireEvent && res.ok) {
    const checked = validateHaUrl(haUrl);
    if (checked.ok && haToken) {
      try {
        await fetchFn(`${checked.origin}/api/events/homelab_alert`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${String(haToken).trim()}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ title: payload.title, message: payload.message, ...(data || {}) }),
          redirect: 'manual',
          signal: AbortSignal.timeout(3000),
        });
      } catch {
        // Non-fatal event emit
      }
    }
  }
  return res;
}

export function createHaMqttController({
  dataDir,
  getSummary,
  onStackAction,
  onContainerAction,
  onModeChange,
  addLog = () => {},
}) {
  let client = null;
  let currentConfig = null;
  let status = 'disabled';
  let lastError = '';
  let lastPublishedAt = null;
  let publishedEntities = 0;

  function topicBase(cfg, hostname) {
    const prefix = cleanTopicPrefix(cfg?.topicPrefix, 'homelab');
    const hostSlug = toHaEntitySlug(hostname || os.hostname());
    return `${prefix}/${hostSlug}`;
  }

  function publishDiscoveryAndState(summary) {
    if (!client || !client.connected || !currentConfig || !summary) return false;
    const discPrefix = cleanTopicPrefix(currentConfig.discoveryPrefix, 'homeassistant');
    const hostname = summary.host?.hostname || os.hostname();
    const base = topicBase(currentConfig, hostname);
    const hostSlug = toHaEntitySlug(hostname);
    const availTopic = `${base}/availability`;
    const stateTopic = `${base}/state`;
    const modeStateTopic = `${base}/mode/state`;
    const modeCmdTopic = `${base}/mode/set`;

    const hostDevice = {
      identifiers: [`homelab_${hostSlug}`],
      name: `HomeLab (${hostname})`,
      manufacturer: 'HomeLab',
      model: 'Personal Cloud & Docker Host',
      sw_version: summary.host?.version || '1.7.0',
    };

    let count = 0;
    const pubDisc = (component, objectId, configObj) => {
      client.publish(`${discPrefix}/${component}/homelab_${hostSlug}/${objectId}/config`, configObj, { retain: true });
      count += 1;
    };

    client.publish(availTopic, 'online', { retain: true });

    const hostSensors = [
      ['cpu_percent', 'CPU Usage', '%', 'measurement', '{{ value_json.cpu_percent }}', 'mdi:cpu-64-bit'],
      ['cpu_temp', 'CPU Temperature', '°C', 'measurement', '{{ value_json.cpu_temp_c }}', 'mdi:thermometer', 'temperature'],
      ['ram_percent', 'Memory Usage', '%', 'measurement', '{{ value_json.memory_percent }}', 'mdi:memory'],
      ['disk_percent', 'Disk Usage', '%', 'measurement', '{{ value_json.disk_percent }}', 'mdi:harddisk'],
      ['running_stacks', 'Running Stacks', 'stacks', 'measurement', '{{ value_json.running_stacks }}', 'mdi:layers'],
      ['running_containers', 'Running Containers', 'containers', 'measurement', '{{ value_json.running_containers }}', 'mdi:docker'],
      ['active_alerts', 'Active Alerts', 'alerts', 'measurement', '{{ value_json.alert_count }}', 'mdi:alert-circle-outline'],
    ];
    for (const [id, name, unit, stateClass, tpl, icon, devClass] of hostSensors) {
      const cfg = {
        name,
        unique_id: `homelab_${hostSlug}_${id}`,
        state_topic: stateTopic,
        availability_topic: availTopic,
        value_template: tpl,
        unit_of_measurement: unit,
        state_class: stateClass,
        icon,
        device: hostDevice,
      };
      if (devClass) cfg.device_class = devClass;
      pubDisc('sensor', id, cfg);
    }

    pubDisc('binary_sensor', 'problem', {
      name: 'System Health Problem',
      unique_id: `homelab_${hostSlug}_problem`,
      state_topic: stateTopic,
      availability_topic: availTopic,
      value_template: "{{ 'ON' if value_json.alert_count > 0 else 'OFF' }}",
      device_class: 'problem',
      device: hostDevice,
    });

    const modeOptions = (Array.isArray(summary.modes) ? summary.modes : Object.values(DEFAULT_POWER_MODES)).map((m) => m.id);
    pubDisc('select', 'power_mode', {
      name: 'Power Mode',
      unique_id: `homelab_${hostSlug}_power_mode`,
      state_topic: modeStateTopic,
      command_topic: modeCmdTopic,
      availability_topic: availTopic,
      options: modeOptions.length ? modeOptions : ['normal', 'eco', 'away', 'movie', 'ai_boost'],
      icon: 'mdi:tune-variant',
      device: hostDevice,
    });

    client.publish(
      stateTopic,
      {
        cpu_percent: Math.round(Number(summary.host?.cpuPercent) || 0),
        cpu_temp_c: Math.round(Number(summary.host?.cpuTempC) || 0),
        memory_percent: Math.round(Number(summary.host?.memoryPercent) || 0),
        disk_percent: Math.round(Number(summary.host?.diskPercent) || 0),
        running_stacks: Number(summary.counts?.runningStacks) || 0,
        total_stacks: Number(summary.counts?.totalStacks) || 0,
        running_containers: Number(summary.counts?.runningContainers) || 0,
        alert_count: Number(summary.alerts?.alertCount) || 0,
        array_status: summary.host?.arrayStatus || 'started',
      },
      { retain: true }
    );
    client.publish(modeStateTopic, summary.activeMode || 'normal', { retain: true });

    for (const stack of Array.isArray(summary.stacks) ? summary.stacks : []) {
      const sSlug = stack.entitySlug || toHaEntitySlug(stack.slug);
      const stackBase = `${base}/stack/${stack.slug}`;
      const stackDevice = {
        identifiers: [`homelab_${hostSlug}_stack_${sSlug}`],
        name: `${stack.name} Stack`,
        manufacturer: 'HomeLab Docker',
        model: stack.category || 'Docker Stack',
        via_device: `homelab_${hostSlug}`,
      };

      pubDisc('switch', `stack_${sSlug}`, {
        name: stack.name,
        unique_id: `homelab_${hostSlug}_stack_${sSlug}_switch`,
        state_topic: `${stackBase}/state`,
        command_topic: `${stackBase}/set`,
        payload_on: 'ON',
        payload_off: 'OFF',
        availability_topic: availTopic,
        json_attributes_topic: `${stackBase}/attrs`,
        icon: 'mdi:docker',
        device: stackDevice,
      });
      pubDisc('binary_sensor', `stack_${sSlug}_running`, {
        name: 'Running',
        unique_id: `homelab_${hostSlug}_stack_${sSlug}_running`,
        state_topic: `${stackBase}/state`,
        payload_on: 'ON',
        payload_off: 'OFF',
        availability_topic: availTopic,
        device_class: 'running',
        device: stackDevice,
      });
      pubDisc('binary_sensor', `stack_${sSlug}_problem`, {
        name: 'Problem',
        unique_id: `homelab_${hostSlug}_stack_${sSlug}_problem`,
        state_topic: `${stackBase}/attrs`,
        value_template: "{{ 'ON' if value_json.unhealthy_count > 0 else 'OFF' }}",
        availability_topic: availTopic,
        device_class: 'problem',
        device: stackDevice,
      });
      pubDisc('sensor', `stack_${sSlug}_cpu`, {
        name: 'CPU',
        unique_id: `homelab_${hostSlug}_stack_${sSlug}_cpu`,
        state_topic: `${stackBase}/attrs`,
        value_template: '{{ value_json.cpu_pct }}',
        unit_of_measurement: '%',
        state_class: 'measurement',
        availability_topic: availTopic,
        icon: 'mdi:cpu-64-bit',
        device: stackDevice,
      });
      pubDisc('sensor', `stack_${sSlug}_memory`, {
        name: 'Memory',
        unique_id: `homelab_${hostSlug}_stack_${sSlug}_memory`,
        state_topic: `${stackBase}/attrs`,
        value_template: '{{ value_json.memory_mb }}',
        unit_of_measurement: 'MB',
        state_class: 'measurement',
        availability_topic: availTopic,
        icon: 'mdi:memory',
        device: stackDevice,
      });
      pubDisc('button', `stack_${sSlug}_restart`, {
        name: 'Restart',
        unique_id: `homelab_${hostSlug}_stack_${sSlug}_restart`,
        command_topic: `${stackBase}/restart`,
        payload_press: 'PRESS',
        availability_topic: availTopic,
        device_class: 'restart',
        device: stackDevice,
      });
      pubDisc('button', `stack_${sSlug}_update`, {
        name: 'Pull & Update',
        unique_id: `homelab_${hostSlug}_stack_${sSlug}_update`,
        command_topic: `${stackBase}/update`,
        payload_press: 'PRESS',
        availability_topic: availTopic,
        device_class: 'update',
        device: stackDevice,
      });

      client.publish(`${stackBase}/state`, stack.runningCount > 0 ? 'ON' : 'OFF', { retain: true });
      client.publish(
        `${stackBase}/attrs`,
        {
          slug: stack.slug,
          state: stack.state,
          category: stack.category,
          running_count: stack.runningCount,
          total_count: stack.totalCount,
          unhealthy_count: stack.unhealthyCount,
          cpu_pct: stack.cpuPct,
          memory_mb: stack.memoryMb,
          ports: stack.ports,
          web_url: stack.webUrl,
          protected: stack.protected,
        },
        { retain: true }
      );
    }

    lastPublishedAt = Date.now();
    publishedEntities = count;
    return true;
  }

  async function handleMqttMessage(topic, payloadStr) {
    if (!currentConfig) return;
    const summary = await getSummary();
    const base = topicBase(currentConfig, summary?.host?.hostname || os.hostname());
    const payload = String(payloadStr || '').trim();
    const lowerPayload = payload.toLowerCase();

    if (topic === `${base}/mode/set`) {
      if (typeof onModeChange === 'function' && payload) {
        const res = await onModeChange(lowerPayload, { source: 'mqtt' });
        if (!res?.ok) addLog('warning', 'ha-mqtt', `MQTT mode change rejected: ${res?.error || 'blocked'}`);
      }
      return;
    }

    const stackMatch = topic.match(new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/stack/([^/]+)/(set|restart|update)$`));
    if (stackMatch && typeof onStackAction === 'function') {
      const slug = stackMatch[1];
      const cmd = stackMatch[2];
      const action =
        cmd === 'set'
          ? (lowerPayload === 'on' || lowerPayload === 'start' ? 'start' : 'stop')
          : cmd;
      const res = await onStackAction(slug, action, { source: 'mqtt' });
      if (!res?.ok) addLog('warning', 'ha-mqtt', `MQTT stack action "${slug}:${action}" rejected: ${res?.error || 'blocked'}`);
      return;
    }

    const ctMatch = topic.match(new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/container/([^/]+)/set$`));
    if (ctMatch && typeof onContainerAction === 'function') {
      const name = ctMatch[1];
      const action = lowerPayload === 'on' || lowerPayload === 'start' ? 'start' : lowerPayload === 'restart' ? 'restart' : 'stop';
      await onContainerAction(name, action, { source: 'mqtt' });
    }
  }

  function stop() {
    if (client) {
      client.disconnect();
      client = null;
    }
    status = 'disabled';
  }

  function syncConfig(haConfig, secrets = null) {
    const mqtt = haConfig?.mqtt || {};
    if (!mqtt.enabled || process.env.K_SERVICE) {
      stop();
      currentConfig = mqtt;
      return getStatus();
    }
    const hostCheck = validateMqttHost(mqtt.host);
    if (!hostCheck.ok) {
      stop();
      status = 'error';
      lastError = hostCheck.error;
      return getStatus();
    }
    const sec = secrets || loadHaSecrets(dataDir);
    stop();
    currentConfig = { ...mqtt, host: hostCheck.host };
    const hostname = os.hostname();
    const base = topicBase(currentConfig, hostname);
    client = new SimpleMqttClient({
      host: hostCheck.host,
      port: mqtt.port || 1883,
      clientId: `homelab-${toHaEntitySlug(hostname)}-${crypto.randomBytes(3).toString('hex')}`,
      username: mqtt.username || '',
      password: sec.mqttPassword || '',
      will: { topic: `${base}/availability`, payload: 'offline', retain: true },
      onStatusChange: (st, err) => {
        status = st;
        lastError = err || '';
      },
      onMessage: (t, p) => {
        handleMqttMessage(t, p).catch(() => {});
      },
      onConnect: () => {
        client.subscribe(`${base}/mode/set`);
        client.subscribe(`${base}/stack/+/set`);
        client.subscribe(`${base}/stack/+/restart`);
        client.subscribe(`${base}/stack/+/update`);
        client.subscribe(`${base}/container/+/set`);
        publishNow().catch(() => {});
      },
    });
    client.connect();
    return getStatus();
  }

  async function publishNow() {
    if (!client || !client.connected) {
      return { ok: false, error: 'MQTT client is not connected.', status: getStatus() };
    }
    const summary = await getSummary();
    const ok = publishDiscoveryAndState(summary);
    return { ok, publishedEntities, lastPublishedAt, status: getStatus() };
  }

  function getStatus() {
    return {
      status,
      connected: Boolean(client?.connected),
      enabled: Boolean(currentConfig?.enabled),
      host: currentConfig?.host || '',
      port: currentConfig?.port || 1883,
      lastError,
      lastPublishedAt,
      publishedEntities,
    };
  }

  return { syncConfig, publishNow, publishDiscoveryAndState, getStatus, stop };
}

export function createHaWatchdog({
  getSummary,
  executeStackAction,
  sendAlert,
  addLog = () => {},
}) {
  let timer = null;
  const restartHistory = new Map(); // slug -> [timestamps]
  const alertCooldowns = new Map(); // key -> timestamp
  const events = []; // newest first, max 25
  const WINDOW_MS = 15 * 60 * 1000;

  function pushEvent(evt) {
    events.unshift({
      id: `hevt_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: Date.now(),
      ...evt,
    });
    if (events.length > 25) events.length = 25;
  }

  async function evaluateTick() {
    let summary;
    try {
      summary = await getSummary();
    } catch {
      return { checked: false };
    }
    if (!summary) return { checked: false };
    const cfg = summary.config || DEFAULT_HA_CONFIG;
    const now = Date.now();
    const healed = [];
    const notified = [];

    // 1. Self-healing for unhealthy stacks
    if (cfg.autoHeal?.enabled) {
      const excluded = new Set((cfg.autoHeal.excludedStacks || []).map((x) => String(x).toLowerCase()));
      const maxRestarts = Number(cfg.autoHeal.maxRestartsPer15m) || 3;

      for (const stack of summary.stacks || []) {
        if (stack.unhealthyCount <= 0 && stack.state !== 'degraded') continue;
        if (stack.protected || excluded.has(String(stack.slug).toLowerCase())) continue;
        const recent = (restartHistory.get(stack.slug) || []).filter((ts) => now - ts < WINDOW_MS);
        if (recent.length >= maxRestarts) {
          restartHistory.set(stack.slug, recent);
          continue;
        }
        const res = await executeStackAction(stack.slug, 'restart', { source: 'watchdog' });
        recent.push(now);
        restartHistory.set(stack.slug, recent);
        if (res?.ok) {
          const msg = `Auto-healed unhealthy stack "${stack.name}" (restart ${recent.length}/${maxRestarts} in 15m).`;
          addLog('success', 'ha-heal', msg);
          pushEvent({ type: 'heal', severity: 'success', stack: stack.slug, message: msg });
          healed.push(stack.slug);
          if (cfg.autoHeal.notifyOnHeal && typeof sendAlert === 'function') {
            await sendAlert({ title: `HomeLab Auto-Heal: ${stack.name}`, message: msg, data: { stack: stack.slug, event: 'healed' } }).catch(() => {});
          }
        } else {
          const msg = `Auto-heal skipped/failed for "${stack.name}": ${res?.error || 'blocked'}`;
          pushEvent({ type: 'heal-failed', severity: 'warning', stack: stack.slug, message: msg });
        }
      }
    }

    // 2. Push notifications for active alerts (15-min cooldown per alert key)
    if (cfg.alertThresholds?.notifyOnAlerts && typeof sendAlert === 'function') {
      for (const alert of summary.alerts?.alerts || []) {
        const lastAt = alertCooldowns.get(alert.key) || 0;
        if (now - lastAt < WINDOW_MS) continue;
        alertCooldowns.set(alert.key, now);
        pushEvent({ type: 'alert', severity: alert.severity, stack: alert.target, message: `${alert.title}: ${alert.message}` });
        notified.push(alert.key);
        await sendAlert({
          title: `HomeLab ${alert.severity === 'critical' ? 'Critical' : 'Warning'}: ${alert.title}`,
          message: alert.message,
          data: { category: alert.category, target: alert.target, severity: alert.severity },
        }).catch(() => {});
      }
    }

    return { checked: true, healed, notified };
  }

  function start(intervalMs = 30000) {
    if (timer) return;
    timer = setInterval(() => {
      evaluateTick().catch(() => {});
    }, Math.max(5000, intervalMs));
    timer.unref?.();
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function getEvents() {
    return [...events];
  }

  return { start, stop, evaluateTick, getEvents };
}

function yamlStr(val) {
  return JSON.stringify(String(val ?? ''));
}

export function generateHaYamlPackage({
  origin = 'http://192.168.1.10:8080',
  hostname = 'homelab',
  stacks = [],
  modes = Object.values(DEFAULT_POWER_MODES),
  bridgeTokenPlaceholder = '!secret homelab_bridge_token',
} = {}) {
  const baseUrl = String(origin || 'http://192.168.1.10:8080').replace(/\/+$/, '');
  const modeIds = (Array.isArray(modes) ? modes : Object.values(DEFAULT_POWER_MODES)).map((m) => m.id || 'normal');
  const lines = [
    `# HomeLab Docker Stacks Package for Home Assistant (${hostname})`,
    `# Save as: /config/packages/homelab_docker_stacks.yaml`,
    `# Add to /config/secrets.yaml: homelab_bridge_token: "Bearer <YOUR_BRIDGE_TOKEN>"`,
    `# Ensure configuration.yaml includes: homeassistant: { packages: !include_dir_named packages }`,
    '',
    'input_select:',
    '  homelab_power_mode:',
    `    name: ${yamlStr(`HomeLab Power Mode (${hostname})`)}`,
    '    icon: mdi:tune-variant',
    '    options:',
    ...modeIds.map((id) => `      - ${yamlStr(id)}`),
    '',
    'rest:',
    `  - resource: ${yamlStr(`${baseUrl}/api/ha/bridge/summary`)}`,
    '    scan_interval: 15',
    '    headers:',
    `      Authorization: ${bridgeTokenPlaceholder}`,
    '    sensor:',
    '      - name: "HomeLab CPU Usage"',
    '        unique_id: homelab_rest_cpu_usage',
    '        value_template: "{{ value_json.host.cpuPercent }}"',
    '        unit_of_measurement: "%"',
    '        state_class: measurement',
    '      - name: "HomeLab CPU Temp"',
    '        unique_id: homelab_rest_cpu_temp',
    '        value_template: "{{ value_json.host.cpuTempC }}"',
    '        unit_of_measurement: "°C"',
    '        device_class: temperature',
    '      - name: "HomeLab Memory Usage"',
    '        unique_id: homelab_rest_ram_usage',
    '        value_template: "{{ value_json.host.memoryPercent }}"',
    '        unit_of_measurement: "%"',
    '        state_class: measurement',
    '      - name: "HomeLab Disk Usage"',
    '        unique_id: homelab_rest_disk_usage',
    '        value_template: "{{ value_json.host.diskPercent }}"',
    '        unit_of_measurement: "%"',
    '        state_class: measurement',
    '      - name: "HomeLab Running Stacks"',
    '        unique_id: homelab_rest_running_stacks',
    '        value_template: "{{ value_json.counts.runningStacks }}"',
    '        json_attributes:',
    '          - stacks',
    '          - alerts',
    '          - activeMode',
    '    binary_sensor:',
    '      - name: "HomeLab Health Problem"',
    '        unique_id: homelab_rest_problem',
    '        device_class: problem',
    '        value_template: "{{ value_json.alerts.alertCount > 0 }}"',
    '',
    'rest_command:',
    '  homelab_stack_action:',
    `    url: ${yamlStr(`${baseUrl}/api/ha/bridge/stacks/{{ slug }}/action`)}`,
    '    method: POST',
    '    headers:',
    `      Authorization: ${bridgeTokenPlaceholder}`,
    '      Content-Type: "application/json"',
    '    payload: \'{"action": "{{ action }}"}\'',
    '  homelab_set_mode:',
    `    url: ${yamlStr(`${baseUrl}/api/ha/bridge/mode`)}`,
    '    method: POST',
    '    headers:',
    `      Authorization: ${bridgeTokenPlaceholder}`,
    '      Content-Type: "application/json"',
    '    payload: \'{"mode": "{{ mode }}"}\'',
    '  homelab_create_snapshot:',
    `    url: ${yamlStr(`${baseUrl}/api/ha/bridge/snapshot`)}`,
    '    method: POST',
    '    headers:',
    `      Authorization: ${bridgeTokenPlaceholder}`,
    '      Content-Type: "application/json"',
    '    payload: \'{"label": "{{ label | default(\'HA Pre-Update Snapshot\') }}"}\'',
  ];

  if (Array.isArray(stacks) && stacks.length > 0) {
    lines.push('', 'template:', '  - switch:');
    for (const s of stacks) {
      const es = s.entitySlug || toHaEntitySlug(s.slug);
      lines.push(
        `      - name: ${yamlStr(`${s.name} Stack`)}`,
        `        unique_id: ${yamlStr(`homelab_tpl_stack_${es}`)}`,
        `        state: "{{ (state_attr('sensor.homelab_running_stacks', 'stacks') or []) | selectattr('slug', 'eq', ${yamlStr(s.slug)}) | map(attribute='runningCount') | sum > 0 }}"`,
        '        turn_on:',
        '          action: rest_command.homelab_stack_action',
        '          data:',
        `            slug: ${yamlStr(s.slug)}`,
        '            action: "start"',
        '        turn_off:',
        '          action: rest_command.homelab_stack_action',
        '          data:',
        `            slug: ${yamlStr(s.slug)}`,
        '            action: "stop"'
      );
    }
  }
  return `${lines.join('\n')}\n`;
}

export function generateLovelaceDashboard({
  origin = 'http://192.168.1.10:8080',
  hostname = 'homelab',
  stacks = [],
  modes = Object.values(DEFAULT_POWER_MODES),
} = {}) {
  const hostSlug = toHaEntitySlug(hostname);
  const modeList = Array.isArray(modes) ? modes : Object.values(DEFAULT_POWER_MODES);
  const lines = [
    `# HomeLab Command Center Dashboard for Home Assistant (${hostname})`,
    `# Paste into: Settings -> Dashboards -> Add Dashboard -> Edit -> Raw configuration editor`,
    `title: ${yamlStr(`HomeLab (${hostname})`)}`,
    'views:',
    '  - title: Overview',
    '    path: homelab',
    '    icon: mdi:server',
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
    '        title: Health & Active Alerts',
    '        content: |',
    `          **Host:** ${hostname} (\`${origin}\`)`,
    '          **Problem Active:** {{ states("binary_sensor.homelab_health_problem") }}',
    '          **Running Stacks:** {{ states("sensor.homelab_running_stacks") }}',
    '      - type: grid',
    '        title: Power & Scene Modes',
    '        columns: 3',
    '        square: false',
    '        cards:',
    ...modeList.map((m) =>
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
    '        title: Docker Stacks Control',
    '        show_header_toggle: false',
    '        entities:',
  ];

  if (Array.isArray(stacks) && stacks.length > 0) {
    for (const s of stacks) {
      const es = s.entitySlug || toHaEntitySlug(s.slug);
      lines.push(
        `          - entity: switch.homelab_${es}`,
        `            name: ${yamlStr(`${s.name}${s.protected ? ' (Protected)' : ''}`)}`,
        '            secondary_info: last-changed'
      );
    }
    lines.push('      - type: grid', '        title: Quick Actions & Launch', '        columns: 2', '        square: false', '        cards:');
    for (const s of stacks.slice(0, 12)) {
      const es = s.entitySlug || toHaEntitySlug(s.slug);
      lines.push(
        '          - type: tile',
        `            entity: switch.homelab_${es}`,
        `            name: ${yamlStr(s.name)}`,
        '            icon: mdi:docker',
        `            features_position: bottom`,
        '            tap_action:',
        s.webUrl
          ? `              action: url\n              url_path: ${yamlStr(s.webUrl)}`
          : '              action: more-info'
      );
    }
  } else {
    lines.push(`          - entity: sensor.homelab_${hostSlug}_running_stacks`);
  }
  return `${lines.join('\n')}\n`;
}

export function generateAutomationsYaml({
  hostname = 'homelab',
  stacks = [],
  notifyService = 'notify.persistent_notification',
} = {}) {
  const svc = /^notify\.[a-z0-9_]+$/i.test(notifyService) ? notifyService : 'persistent_notification.create';
  const sampleStack = (Array.isArray(stacks) && stacks[0]?.slug) || 'jellyfin';
  return [
    `# HomeLab Smart Automations for Home Assistant (${hostname})`,
    `# Add to /config/automations.yaml (or paste via Settings -> Automations -> Edit in YAML)`,
    '',
    '- id: homelab_stack_unhealthy_alert',
    `  alias: "HomeLab: Unhealthy Docker Stack Alert"`,
    '  mode: queued',
    '  trigger:',
    '    - platform: state',
    '      entity_id: binary_sensor.homelab_health_problem',
    '      to: "on"',
    '      for: "00:01:00"',
    '  action:',
    `    - action: ${svc}`,
    '      data:',
    '        title: "HomeLab Health Warning"',
    `        message: "A Docker stack or drive on ${hostname} needs attention."`,
    '',
    '- id: homelab_disk_or_temp_alert',
    `  alias: "HomeLab: High Disk or CPU Temperature Alert"`,
    '  trigger:',
    '    - platform: numeric_state',
    '      entity_id: sensor.homelab_disk_usage',
    '      above: 85',
    '      for: "00:10:00"',
    '    - platform: numeric_state',
    '      entity_id: sensor.homelab_cpu_temp',
    '      above: 78',
    '      for: "00:05:00"',
    '  action:',
    `    - action: ${svc}`,
    '      data:',
    `        title: "HomeLab Capacity / Thermal Alert (${hostname})"`,
    '        message: "Check {{ trigger.entity_id }} (value: {{ trigger.to_state.state }})."',
    '',
    '- id: homelab_eco_mode_sleep',
    `  alias: "HomeLab: Eco Mode at Night or When Away"`,
    '  trigger:',
    '    - platform: time',
    '      at: "01:30:00"',
    '  action:',
    '    - action: homelab_docker.set_power_mode',
    '      data:',
    '        mode: eco',
    '',
    '- id: homelab_movie_night_boost',
    `  alias: "HomeLab: Movie Night Stack Mode"`,
    '  trigger:',
    '    - platform: state',
    '      entity_id: scene.movie_night',
    '  action:',
    '    - action: homelab_docker.set_power_mode',
    '      data:',
    '        mode: movie',
    '',
    '- id: homelab_weekly_recovery_snapshot',
    `  alias: "HomeLab: Weekly Pre-Update Snapshot & Stack Restart"`,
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
    `        slug: ${yamlStr(sampleStack)}`,
    '        action: restart',
    '',
  ].join('\n');
}

export function generatePrewiredHaCompose({
  storageRoot = '/mnt/user',
  timezone = 'Etc/UTC',
} = {}) {
  const root = String(storageRoot || '/mnt/user').replace(/\/+$/, '');
  const tz = String(timezone || 'Etc/UTC').trim() || 'Etc/UTC';
  return [
    '# HomeLab Pre-Wired Home Assistant + Mosquitto Stack',
    '# Copy HomeLab custom integration into:',
    `#   ${root}/appdata/home-assistant/custom_components/homelab_docker`,
    '# (or use the 1-Click "Install Component Locally" button inside HomeLab).',
    'services:',
    '  home-assistant:',
    '    image: ghcr.io/home-assistant/home-assistant:stable',
    '    container_name: home-assistant',
    '    restart: unless-stopped',
    '    ports:',
    '      - "8123:8123"',
    '    environment:',
    `      - TZ=${tz}`,
    '    volumes:',
    `      - ${root}/appdata/home-assistant:/config`,
    '      - /etc/localtime:/etc/localtime:ro',
    '    depends_on:',
    '      - mosquitto',
    '',
    '  mosquitto:',
    '    image: eclipse-mosquitto:2',
    '    container_name: mosquitto',
    '    restart: unless-stopped',
    '    ports:',
    '      - "1883:1883"',
    '    volumes:',
    `      - ${root}/appdata/mosquitto/config:/mosquitto/config`,
    `      - ${root}/appdata/mosquitto/data:/mosquitto/data`,
    `      - ${root}/appdata/mosquitto/log:/mosquitto/log`,
    '',
  ].join('\n');
}

export function detectLocalHaConfigDir(storageRoot, discovery = {}) {
  const root = path.resolve(storageRoot || '.');
  const candidates = [
    path.join(root, 'appdata', 'home-assistant'),
    path.join(root, 'appdata', 'homeassistant'),
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isDirectory()) return c;
    } catch {
      // Continue
    }
  }
  const containers = Array.isArray(discovery?.containers) ? discovery.containers : [];
  const found = containers.find((c) => /home[-_]?assistant/i.test(c.name || '') || /home-assistant/i.test(c.image || ''));
  if (found?.composeWorkingDir) {
    const guess = path.join(found.composeWorkingDir, 'config');
    if (fs.existsSync(guess)) return guess;
  }
  return candidates[0];
}

function copyDirRecursive(srcDir, dstDir) {
  let count = 0;
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      count += copyDirRecursive(srcPath, dstPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
      count += 1;
    }
  }
  return count;
}

export function installCustomComponentLocally({
  appRoot,
  targetConfigDir,
  storageRoot,
  safeMode = true,
} = {}) {
  const srcDir = path.resolve(appRoot, 'home-assistant', 'custom_components', 'homelab_docker');
  if (!fs.existsSync(srcDir)) {
    return { ok: false, error: 'Custom component source files are missing from this HomeLab build.' };
  }
  const cleanRoot = path.resolve(storageRoot);
  const resolvedTarget = path.resolve(targetConfigDir || path.join(cleanRoot, 'appdata', 'home-assistant'));
  const deniedPrefixes = ['/etc', '/boot', '/proc', '/sys', '/root', '/dev'];
  if (deniedPrefixes.some((p) => resolvedTarget === p || resolvedTarget.startsWith(`${p}/`))) {
    return { ok: false, error: `Refusing to write inside protected system path "${resolvedTarget}".` };
  }
  if (safeMode !== false && resolvedTarget !== cleanRoot && !resolvedTarget.startsWith(`${cleanRoot}${path.sep}`)) {
    return {
      ok: false,
      error: `Safe Mode requires target config directory to stay inside your Vault (${cleanRoot}/appdata/...). Turn off Safe Mode in Settings to write elsewhere.`,
    };
  }
  const dstDir = path.join(resolvedTarget, 'custom_components', 'homelab_docker');
  try {
    const filesCopied = copyDirRecursive(srcDir, dstDir);
    return { ok: true, installedPath: dstDir, filesCopied };
  } catch (err) {
    return { ok: false, error: `Failed to copy custom component: ${err.message}` };
  }
}
