import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { getSessionFromRequest, isAuthEnabled } from '../lib/auth.js';
import { validateSafeComposeYaml } from '../lib/dockerBridge.js';
import { DEFAULT_POWER_MODES } from '../lib/dockerStacks.js';
import {
  callHaService,
  detectLocalHaConfigDir,
  fetchHaEntities,
  generateAutomationsYaml,
  generateHaYamlPackage,
  generateLovelaceDashboard,
  generatePrewiredHaCompose,
  getDemoHaEntities,
  installCustomComponentLocally,
  loadHaSecrets,
  loadOrCreateHaBridgeToken,
  maskToken,
  normalizeHaConfig,
  rotateHaBridgeToken,
  saveHaSecrets,
  sendHaNotification,
  testHaConnection,
  timingSafeBearerMatch,
  validateHaUrl,
  validateMqttHost,
} from '../lib/haBridge.js';
import {
  addLog,
  createSnapshot,
  DATA_DIR,
  loadState,
  makeId,
  saveState,
  STORAGE_ROOT,
} from '../lib/store.js';

const execFileAsync = promisify(execFile);

function getAllModes(haConfig) {
  const map = { ...DEFAULT_POWER_MODES };
  for (const m of Array.isArray(haConfig?.customModes) ? haConfig.customModes : []) {
    if (m && m.id) map[m.id] = m;
  }
  return Object.values(map);
}

function authorizeBridgeRequest(req, dataDir) {
  const expected = loadOrCreateHaBridgeToken(dataDir);
  if (timingSafeBearerMatch(req.headers.authorization, expected)) {
    return { ok: true, via: 'bearer' };
  }
  if (!isAuthEnabled()) {
    return { ok: true, via: 'preview' };
  }
  const session = getSessionFromRequest(req);
  if (session) {
    return { ok: true, via: 'session', username: session.username };
  }
  return { ok: false };
}

export async function handleHaBridgeRoutes({
  req,
  res,
  pathname,
  sendJson,
  readJsonBody,
  requestOrigin,
  getHaSummary,
  executeHaStackAction,
  executeHaContainerAction,
  applyHaPowerMode,
}) {
  if (!pathname.startsWith('/api/ha/bridge/')) return false;

  const s = loadState();
  const haConfig = normalizeHaConfig(s.haIntegration);
  if (!haConfig.bridgeEnabled) {
    sendJson(res, 503, { error: 'Home Assistant Bridge is disabled in HomeLab settings.' });
    return true;
  }

  const auth = authorizeBridgeRequest(req, DATA_DIR);
  if (!auth.ok) {
    sendJson(res, 401, { error: 'Unauthorized: provide a valid Home Assistant Bridge Bearer token.' });
    return true;
  }

  const origin = requestOrigin(req);

  if (req.method === 'GET' && pathname === '/api/ha/bridge/summary') {
    const summary = await getHaSummary(origin);
    sendJson(res, 200, summary);
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/ha/bridge/stacks') {
    const summary = await getHaSummary(origin);
    sendJson(res, 200, { stacks: summary.stacks, counts: summary.counts, mode: summary.mode });
    return true;
  }

  const stackActMatch = pathname.match(/^\/api\/ha\/bridge\/stacks\/([^/]+)\/action$/);
  if (req.method === 'POST' && stackActMatch) {
    const slug = decodeURIComponent(stackActMatch[1]);
    const body = await readJsonBody(req);
    const action = String(body.action || '').trim().toLowerCase();
    const force = Boolean(body.force);
    const result = await executeHaStackAction(slug, action, { source: `ha-bridge:${auth.via}`, force, fromBridge: true });
    sendJson(res, result.status || (result.ok ? 200 : 403), result);
    return true;
  }

  const ctActMatch = pathname.match(/^\/api\/ha\/bridge\/containers\/([^/]+)\/action$/);
  if (req.method === 'POST' && ctActMatch) {
    const name = decodeURIComponent(ctActMatch[1]);
    const body = await readJsonBody(req);
    const action = String(body.action || '').trim().toLowerCase();
    const result = await executeHaContainerAction(name, action, { source: `ha-bridge:${auth.via}`, fromBridge: true });
    sendJson(res, result.status || (result.ok ? 200 : 403), result);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ha/bridge/mode') {
    const body = await readJsonBody(req);
    const mode = String(body.mode || '').trim().toLowerCase();
    const result = await applyHaPowerMode(mode, { source: `ha-bridge:${auth.via}`, fromBridge: true });
    sendJson(res, result.status || (result.ok ? 200 : 403), result);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ha/bridge/snapshot') {
    const body = await readJsonBody(req);
    if (!haConfig.allowStackControl) {
      sendJson(res, 403, { error: 'Home Assistant stack control is disabled. Enable "Allow HA Stack Control" in HomeLab → Home Assistant → Bridge Setup.' });
      return true;
    }
    const label = String(body.label || 'Home Assistant Snapshot').trim().slice(0, 80);
    const snap = createSnapshot(label);
    addLog('success', 'ha-bridge', `Created recovery point "${snap.label}" via Home Assistant.`);
    saveState(loadState());
    sendJson(res, 201, { ok: true, snapshot: snap });
    return true;
  }

  return false;
}

export async function handleHaAdminRoutes({
  req,
  res,
  pathname,
  reqUrl,
  sendJson,
  readJsonBody,
  requestOrigin,
  appRoot,
  getHaSummary,
  computeDockerDiscovery,
  executeHaStackAction,
  applyHaPowerMode,
  haMqttController,
  haWatchdog,
  deployComposeStack,
  isDockerCliAvailable,
  isComposeAvailable,
}) {
  if (!pathname.startsWith('/api/ha/') || pathname.startsWith('/api/ha/bridge/')) return false;

  const origin = requestOrigin(req);

  if (req.method === 'GET' && pathname === '/api/ha/overview') {
    const s = loadState();
    const summary = await getHaSummary(origin);
    const discovery = await computeDockerDiscovery(s);
    const secrets = loadHaSecrets(DATA_DIR);
    const bridgeToken = loadOrCreateHaBridgeToken(DATA_DIR);
    const detectedConfigDir = detectLocalHaConfigDir(STORAGE_ROOT, discovery);
    sendJson(res, 200, {
      ...summary,
      bridgeUrl: `${origin}/api/ha/bridge`,
      tokenMasked: maskToken(bridgeToken),
      hasHaToken: Boolean(secrets.haToken),
      hasMqttPassword: Boolean(secrets.mqttPassword),
      mqttStatus: haMqttController ? haMqttController.getStatus() : { status: 'disabled', connected: false },
      watchdogEvents: haWatchdog ? haWatchdog.getEvents() : [],
      detectedConfigDir,
      hostInfo: {
        ...summary.host,
        dockerAvailable: discovery.mode === 'live',
        composeAvailable: isComposeAvailable(),
        safeMode: s.settings?.safeMode !== false,
        storageRoot: STORAGE_ROOT,
      },
    });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/ha/token') {
    const token = loadOrCreateHaBridgeToken(DATA_DIR);
    sendJson(res, 200, {
      ok: true,
      token,
      tokenMasked: maskToken(token),
      bridgeUrl: `${origin}/api/ha/bridge`,
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ha/token/rotate') {
    const token = rotateHaBridgeToken(DATA_DIR);
    addLog('warning', 'ha-bridge', 'Rotated Home Assistant Bridge Bearer token.');
    saveState(loadState());
    sendJson(res, 200, {
      ok: true,
      token,
      tokenMasked: maskToken(token),
      bridgeUrl: `${origin}/api/ha/bridge`,
    });
    return true;
  }

  if (req.method === 'PATCH' && pathname === '/api/ha/config') {
    const body = await readJsonBody(req);
    const s = loadState();
    const cur = normalizeHaConfig(s.haIntegration);

    if (body.haUrl !== undefined && String(body.haUrl).trim() !== '') {
      const check = validateHaUrl(body.haUrl);
      if (!check.ok) {
        sendJson(res, 400, { error: check.error });
        return true;
      }
      body.haUrl = check.origin;
    }
    if (body.mqtt?.host !== undefined && body.mqtt?.enabled) {
      const hostCheck = validateMqttHost(body.mqtt.host);
      if (!hostCheck.ok) {
        sendJson(res, 400, { error: hostCheck.error });
        return true;
      }
    }

    const secretPatch = {};
    if (body.haToken !== undefined) secretPatch.haToken = String(body.haToken || '').trim();
    if (body.mqttPassword !== undefined) secretPatch.mqttPassword = String(body.mqttPassword || '');
    if (body.clearHaToken) secretPatch.haToken = '';
    if (body.clearMqttPassword) secretPatch.mqttPassword = '';
    if (Object.keys(secretPatch).length > 0) {
      saveHaSecrets(DATA_DIR, secretPatch);
    }

    const merged = {
      ...cur,
      ...body,
      autoHeal: body.autoHeal ? { ...cur.autoHeal, ...body.autoHeal } : cur.autoHeal,
      alertThresholds: body.alertThresholds ? { ...cur.alertThresholds, ...body.alertThresholds } : cur.alertThresholds,
      mqtt: body.mqtt ? { ...cur.mqtt, ...body.mqtt } : cur.mqtt,
    };
    delete merged.haToken;
    delete merged.mqttPassword;
    delete merged.clearHaToken;
    delete merged.clearMqttPassword;

    s.haIntegration = normalizeHaConfig(merged);
    addLog('info', 'ha-bridge', 'Updated Home Assistant integration settings.');
    saveState(s);

    const secrets = loadHaSecrets(DATA_DIR);
    if (haMqttController && (body.mqtt !== undefined || body.mqttPassword !== undefined || body.clearMqttPassword)) {
      haMqttController.syncConfig(s.haIntegration, secrets);
    }

    sendJson(res, 200, {
      ok: true,
      config: s.haIntegration,
      hasHaToken: Boolean(secrets.haToken),
      hasMqttPassword: Boolean(secrets.mqttPassword),
      mqttStatus: haMqttController ? haMqttController.getStatus() : { status: 'disabled', connected: false },
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ha/test') {
    const body = await readJsonBody(req);
    const s = loadState();
    const cur = normalizeHaConfig(s.haIntegration);
    const secrets = loadHaSecrets(DATA_DIR);
    const haUrl = body.haUrl !== undefined ? String(body.haUrl).trim() : cur.haUrl;
    const haToken = body.haToken !== undefined && String(body.haToken).trim() ? String(body.haToken).trim() : secrets.haToken;
    const result = await testHaConnection({ haUrl, haToken });
    sendJson(res, result.ok ? 200 : 400, result);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ha/mqtt/sync') {
    if (!haMqttController) {
      sendJson(res, 503, { error: 'MQTT controller unavailable in this mode.' });
      return true;
    }
    const s = loadState();
    const haConfig = normalizeHaConfig(s.haIntegration);
    if (!haConfig.mqtt?.enabled) {
      sendJson(res, 400, { error: 'Enable MQTT Auto-Discovery and save settings first.' });
      return true;
    }
    const st = haMqttController.getStatus();
    if (!st.connected) {
      haMqttController.syncConfig(haConfig, loadHaSecrets(DATA_DIR));
      sendJson(res, 200, { ok: true, reconnecting: true, status: haMqttController.getStatus() });
      return true;
    }
    const result = await haMqttController.publishNow();
    sendJson(res, result.ok ? 200 : 502, result);
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/ha/entities') {
    const s = loadState();
    const haConfig = normalizeHaConfig(s.haIntegration);
    const secrets = loadHaSecrets(DATA_DIR);
    if (!haConfig.haUrl || !secrets.haToken) {
      const pinSet = new Set(haConfig.pinnedEntities || []);
      const demo = getDemoHaEntities().map((e) => ({
        ...e,
        pinned: pinSet.size ? pinSet.has(e.entity_id) : e.pinned,
      }));
      sendJson(res, 200, { ok: true, live: false, demo: true, entities: demo });
      return true;
    }
    const result = await fetchHaEntities({
      haUrl: haConfig.haUrl,
      haToken: secrets.haToken,
      pinnedEntities: haConfig.pinnedEntities,
    });
    sendJson(res, result.ok ? 200 : 502, result);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ha/service') {
    const body = await readJsonBody(req);
    const s = loadState();
    const haConfig = normalizeHaConfig(s.haIntegration);
    const secrets = loadHaSecrets(DATA_DIR);
    const domain = String(body.domain || '').trim().toLowerCase();
    const service = String(body.service || '').trim().toLowerCase();
    const serviceData = body.serviceData && typeof body.serviceData === 'object' ? body.serviceData : {};
    if (!haConfig.haUrl || !secrets.haToken) {
      sendJson(res, 200, {
        ok: true,
        simulated: true,
        message: `Preview simulated ${domain}.${service} (connect your Home Assistant URL & Token to control real devices).`,
      });
      return true;
    }
    const result = await callHaService({
      haUrl: haConfig.haUrl,
      haToken: secrets.haToken,
      domain,
      service,
      serviceData,
    });
    if (result.ok) {
      addLog('info', 'ha-bridge', `Called Home Assistant service ${domain}.${service}.`);
      saveState(s);
    }
    sendJson(res, result.ok ? 200 : 400, result);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ha/notify/test') {
    const s = loadState();
    const haConfig = normalizeHaConfig(s.haIntegration);
    const secrets = loadHaSecrets(DATA_DIR);
    if (!haConfig.haUrl || !secrets.haToken) {
      sendJson(res, 400, { error: 'Connect your Home Assistant URL and Long-Lived Access Token first (Smart Home Control tab).' });
      return true;
    }
    const result = await sendHaNotification({
      haUrl: haConfig.haUrl,
      haToken: secrets.haToken,
      notifyService: haConfig.notifyService,
      title: `HomeLab Test Alert (${os.hostname()})`,
      message: 'HomeLab notifications and alerts are connected to Home Assistant.',
      data: { severity: 'info', event: 'test' },
    });
    sendJson(res, result.ok ? 200 : 400, result);
    return true;
  }

  const genMatch = pathname.match(/^\/api\/ha\/generate\/(package|lovelace|automations|compose)$/);
  if (req.method === 'GET' && genMatch) {
    const kind = genMatch[1];
    const s = loadState();
    const haConfig = normalizeHaConfig(s.haIntegration);
    const summary = await getHaSummary(origin);
    const hostname = s.settings?.hostname || os.hostname();
    const modes = getAllModes(haConfig);
    let yaml = '';
    let filename = 'homelab.yaml';
    if (kind === 'package') {
      yaml = generateHaYamlPackage({ origin, hostname, stacks: summary.stacks, modes });
      filename = 'homelab_docker_stacks.yaml';
    } else if (kind === 'lovelace') {
      yaml = generateLovelaceDashboard({ origin, hostname, stacks: summary.stacks, modes });
      filename = 'homelab-lovelace-dashboard.yaml';
    } else if (kind === 'automations') {
      yaml = generateAutomationsYaml({ hostname, stacks: summary.stacks, notifyService: haConfig.notifyService });
      filename = 'homelab-automations.yaml';
    } else {
      yaml = generatePrewiredHaCompose({ storageRoot: STORAGE_ROOT });
      filename = 'home-assistant-compose.yml';
    }
    if (reqUrl.searchParams.get('download') === '1') {
      res.writeHead(200, {
        'Content-Type': 'text/yaml; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      });
      res.end(yaml);
      return true;
    }
    sendJson(res, 200, { ok: true, kind, filename, yaml });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/ha/custom-component.tar.gz') {
    const baseDir = path.resolve(appRoot, 'home-assistant');
    const compDir = path.join(baseDir, 'custom_components', 'homelab_docker');
    if (!fs.existsSync(compDir)) {
      sendJson(res, 404, { error: 'Home Assistant custom component directory not found.' });
      return true;
    }
    try {
      const { stdout } = await execFileAsync(
        'tar',
        ['-czf', '-', '-C', baseDir, 'custom_components/homelab_docker'],
        { encoding: 'buffer', maxBuffer: 5 * 1024 * 1024, timeout: 10000 }
      );
      res.writeHead(200, {
        'Content-Type': 'application/gzip',
        'Content-Length': stdout.length,
        'Content-Disposition': 'attachment; filename="homelab-docker-ha-component.tar.gz"',
        'Cache-Control': 'no-store',
      });
      res.end(stdout);
    } catch (err) {
      sendJson(res, 500, { error: `Failed to package custom component: ${err.message}` });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ha/install-custom-component') {
    const body = await readJsonBody(req);
    const s = loadState();
    const discovery = await computeDockerDiscovery(s);
    const targetConfigDir = String(body.targetConfigDir || detectLocalHaConfigDir(STORAGE_ROOT, discovery)).trim();
    const result = installCustomComponentLocally({
      appRoot,
      targetConfigDir,
      storageRoot: STORAGE_ROOT,
      safeMode: s.settings?.safeMode !== false,
    });
    if (result.ok) {
      addLog('success', 'ha-bridge', `Installed homelab_docker custom integration into ${result.installedPath} (${result.filesCopied} files).`);
      saveState(s);
    }
    sendJson(res, result.ok ? 200 : 400, result);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ha/deploy-stack') {
    const s = loadState();
    const composeYaml = generatePrewiredHaCompose({ storageRoot: STORAGE_ROOT });
    if (s.settings?.safeMode !== false) {
      const check = validateSafeComposeYaml(composeYaml);
      if (!check.ok) {
        sendJson(res, 403, { error: check.error });
        return true;
      }
    }
    const existing = s.installedApps.find((a) => a.catalogId === 'home-assistant' || a.stackSlug === 'home-assistant');
    if (isDockerCliAvailable() && isComposeAvailable() && !process.env.K_SERVICE) {
      installCustomComponentLocally({
        appRoot,
        targetConfigDir: path.join(STORAGE_ROOT, 'appdata', 'home-assistant'),
        storageRoot: STORAGE_ROOT,
        safeMode: s.settings?.safeMode !== false,
      });
      const deployRes = await deployComposeStack('home-assistant', composeYaml, STORAGE_ROOT);
      if (!deployRes.ok) {
        sendJson(res, 500, { ok: false, error: deployRes.error });
        return true;
      }
      if (!existing) {
        s.installedApps.push({
          id: makeId('app'),
          catalogId: 'home-assistant',
          nodeId: (s.nodes || []).find((n) => n.isLocal)?.id || 'primary',
          name: 'Home Assistant',
          url: '',
          description: 'Pre-wired Home Assistant + Mosquitto MQTT smart home hub',
          containerName: 'home-assistant',
          stackSlug: 'home-assistant',
          image: 'ghcr.io/home-assistant/home-assistant',
          tag: 'stable',
          iconKey: 'home-assistant',
          accentColor: '#18BCF2',
          category: 'Smart Home',
          status: 'running',
          hostPort: 8123,
          containerPort: 8123,
          webUiPath: '/',
          networkMode: 'bridge',
          restartPolicy: 'unless-stopped',
          memoryLimitMb: 1024,
          volumes: [`${STORAGE_ROOT}/appdata/home-assistant:/config`],
          envVars: ['TZ=Etc/UTC'],
          composeYaml,
          dockerManaged: true,
          dockerDeployed: true,
          installedAt: Date.now(),
          updatedAt: Date.now(),
        });
      }
      addLog('success', 'ha-bridge', 'Deployed pre-wired Home Assistant + Mosquitto stack via Docker Compose.');
      saveState(s);
      sendJson(res, 200, { ok: true, deployed: true, composeYaml, output: deployRes.output });
      return true;
    }

    if (!existing) {
      s.installedApps.push({
        id: makeId('app'),
        catalogId: 'home-assistant',
        nodeId: (s.nodes || []).find((n) => n.isLocal)?.id || 'primary',
        name: 'Home Assistant',
        url: '',
        description: 'Pre-wired Home Assistant + Mosquitto MQTT smart home hub',
        containerName: 'home-assistant',
        stackSlug: 'home-assistant',
        image: 'ghcr.io/home-assistant/home-assistant',
        tag: 'stable',
        iconKey: 'home-assistant',
        accentColor: '#18BCF2',
        category: 'Smart Home',
        status: 'running',
        hostPort: 8123,
        containerPort: 8123,
        webUiPath: '/',
        networkMode: 'bridge',
        restartPolicy: 'unless-stopped',
        memoryLimitMb: 1024,
        volumes: ['/mnt/user/appdata/home-assistant:/config'],
        envVars: ['TZ=Etc/UTC'],
        composeYaml,
        dockerManaged: false,
        dockerDeployed: false,
        installedAt: Date.now(),
        updatedAt: Date.now(),
      });
      addLog('success', 'ha-bridge', 'Registered pre-wired Home Assistant + Mosquitto stack (preview/no-Docker mode).');
      saveState(s);
    }
    sendJson(res, 200, {
      ok: true,
      deployed: false,
      simulated: true,
      composeYaml,
      message: 'Home Assistant stack added to HomeLab (Docker Compose not active in this environment).',
    });
    return true;
  }

  const adminStackAct = pathname.match(/^\/api\/ha\/stacks\/([^/]+)\/action$/);
  if (req.method === 'POST' && adminStackAct) {
    const slug = decodeURIComponent(adminStackAct[1]);
    const body = await readJsonBody(req);
    const action = String(body.action || '').trim().toLowerCase();
    const force = Boolean(body.force);
    const result = await executeHaStackAction(slug, action, { source: 'ui', force, fromBridge: false });
    sendJson(res, result.status || (result.ok ? 200 : 400), result);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ha/mode') {
    const body = await readJsonBody(req);
    const mode = String(body.mode || '').trim().toLowerCase();
    const result = await applyHaPowerMode(mode, { source: 'ui', fromBridge: false });
    sendJson(res, result.status || (result.ok ? 200 : 400), result);
    return true;
  }

  return false;
}
