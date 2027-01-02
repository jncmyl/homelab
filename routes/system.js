import os from 'node:os';
import path from 'node:path';
import { APP_CATALOG } from '../data/catalog.js';
import { sanitizeNodeForClient } from '../lib/agent.js';
import { getSessionFromRequest, isAuthEnabled, verifyUserPassword } from '../lib/auth.js';
import { inspectHostDisks, isComposeAvailable } from '../lib/dockerBridge.js';
import { normalizeHaConfig } from '../lib/haBridge.js';
import {
  addLog,
  clearDemoDataFromState,
  createSnapshot,
  DATA_DIR,
  getRootAccessStatus,
  hasDemoData,
  listSnapshots,
  loadState,
  resolveConfigFilePath,
  restoreSnapshot,
  saveState,
  STORAGE_ROOT,
  syncExternalConfigIfChanged,
} from '../lib/store.js';

export async function handleSystemAndSettingsRoutes({
  req,
  res,
  pathname,
  reqUrl,
  sendJson,
  readJsonBody,
  requestOrigin,
  appVersion,
  sampleMetrics,
  getResourcesBreakdown,
  checkForUpdates,
  computeDockerDiscovery,
  probeTerminalAvailable,
}) {
  if (req.method === 'GET' && pathname === '/api/system/metrics') {
    sendJson(res, 200, sampleMetrics());
    return true;
  }
  if (req.method === 'GET' && pathname === '/api/system/breakdown') {
    sendJson(res, 200, await getResourcesBreakdown());
    return true;
  }
  if (req.method === 'GET' && pathname === '/api/system/disks') {
    sendJson(res, 200, await inspectHostDisks());
    return true;
  }
  if (req.method === 'GET' && pathname === '/api/system/updates') {
    const force = reqUrl.searchParams.get('force') === '1';
    sendJson(res, 200, await checkForUpdates(force));
    return true;
  }
  if (req.method === 'POST' && pathname === '/api/system/reboot') {
    const body = await readJsonBody(req);
    if (body.confirm !== 'reboot') {
      sendJson(res, 400, { error: 'Reboot confirmation required.' });
      return true;
    }
    addLog('warning', 'power', 'Reboot requested via Web UI (safe preview guard active — run "sudo systemctl reboot" on Linux host).');
    sendJson(res, 200, {
      ok: true,
      simulated: true,
      message: 'Reboot command verified. Live host reboot is disabled in safe preview mode; run "sudo systemctl reboot" on your Linux server when ready.',
    });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/state') {
    const s = loadState();
    syncExternalConfigIfChanged(s);
    const discovery = await computeDockerDiscovery(s);
    const cfgPath = resolveConfigFilePath();
    sendJson(res, 200, {
      ...s,
      nodes: (s.nodes || []).map(sanitizeNodeForClient),
      catalog: APP_CATALOG,
      overviewApps: discovery.apps,
      dockerDiscovery: {
        mode: discovery.mode,
        reason: discovery.reason,
        socketPath: discovery.socketPath,
        socketAvailable: discovery.socketAvailable,
        readOnly: discovery.readOnly,
        canControl: discovery.canControl,
        discoveredCount: discovery.discoveredCount,
        visibleDiscoveredCount: discovery.visibleDiscoveredCount,
        hiddenCount: discovery.hiddenCount,
        configFile: cfgPath ? path.basename(cfgPath) : null,
      },
      dockerAvailable: discovery.mode === 'live',
      dockerContainers: discovery.containers,
      snapshots: listSnapshots(),
      hostInfo: {
        version: appVersion,
        hostname: os.hostname(),
        dataDir: DATA_DIR,
        storageRoot: STORAGE_ROOT,
        installOrigin: requestOrigin(req),
        isCloudPreview: Boolean(process.env.K_SERVICE) && !isAuthEnabled(),
        isDemoFallback: Boolean(process.env.K_SERVICE) || discovery.mode !== 'live',
        hasDemoData: hasDemoData(s),
        rootFsStatus: getRootAccessStatus(),
        terminalAvailable: await probeTerminalAvailable(),
        dockerAvailable: discovery.mode === 'live',
        dockerCanControl: discovery.canControl,
        composeAvailable: isComposeAvailable(),
      },
    });
    return true;
  }

  if (req.method === 'PATCH' && pathname === '/api/settings') {
    const body = await readJsonBody(req);
    const s = loadState();

    // Require admin password re-authentication before turning Safe Mode OFF on authenticated installs
    if (body.safeMode === false && s.settings.safeMode !== false && isAuthEnabled()) {
      const session = getSessionFromRequest(req);
      const pw = String(body.confirmPassword || '');
      if (!pw) {
        sendJson(res, 403, { error: 'Admin password confirmation is required to turn off Safe Mode.', requiresPassword: true });
        return true;
      }
      const check = verifyUserPassword(session?.username || '', pw);
      if (!check.ok) {
        sendJson(res, 403, { error: check.error || 'Incorrect admin password.', requiresPassword: true });
        return true;
      }
    }

    if (body.hostname) {
      s.settings.hostname = String(body.hostname).trim().slice(0, 64) || 'homelab';
      const localNode = (s.nodes || []).find((n) => n.isLocal);
      if (localNode) localNode.hostname = s.settings.hostname;
    }
    if (body.title !== undefined) {
      const t = String(body.title || '').trim().slice(0, 80);
      if (t) s.settings.title = t;
    }
    if (['auto', 'always', 'never'].includes(body.showNodeStrip)) s.settings.showNodeStrip = body.showNodeStrip;
    if (['auto', 'always', 'never'].includes(body.showNodeBadges)) s.settings.showNodeBadges = body.showNodeBadges;
    if (Array.isArray(body.defaultCategoryOrder)) {
      const cleanOrder = body.defaultCategoryOrder.map((c) => String(c || '').trim().slice(0, 48)).filter(Boolean).slice(0, 24);
      if (cleanOrder.length) s.settings.defaultCategoryOrder = cleanOrder;
    }
    if (body.backdrop) s.settings.backdrop = String(body.backdrop).slice(0, 64);
    if (body.backdropOpacity !== undefined) {
      s.settings.backdropOpacity = Math.max(0.05, Math.min(1.0, Number(body.backdropOpacity)));
    }
    if (body.cardOpacity !== undefined) {
      const val = Number(body.cardOpacity);
      if (Number.isFinite(val)) {
        s.settings.cardOpacity = Math.max(0.08, Math.min(0.85, Math.round(val * 100) / 100));
      }
    }
    if (body.highContrast !== undefined) {
      s.settings.highContrast = Boolean(body.highContrast);
    }
    if (body.brandBadge) s.settings.brandBadge = String(body.brandBadge).trim().slice(0, 48);
    if (body.avatar) s.settings.avatar = String(body.avatar).trim().slice(0, 48);
    if (['google', 'duckduckgo', 'brave', 'bing'].includes(body.searchEngine)) s.settings.searchEngine = body.searchEngine;
    if (['12h', '24h'].includes(body.clockFormat)) s.settings.clockFormat = body.clockFormat;
    if (body.safeMode !== undefined) {
      s.settings.safeMode = Boolean(body.safeMode);
      addLog('info', 'safety', `Safe Mode turned ${s.settings.safeMode ? 'ON (protections active)' : 'OFF (advanced mode)'}.`);
    }
    if (body.onboardingDismissed !== undefined) {
      s.settings.onboardingDismissed = Boolean(body.onboardingDismissed);
    }
    saveState(s);
    sendJson(res, 200, s.settings);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/settings/clear-demo-data') {
    const s = loadState();
    createSnapshot('Before Clearing Demo Sample Data');
    const result = clearDemoDataFromState(s);
    addLog('info', 'system', `Cleared demo sample entries (apps: ${result.removed.apps}, nodes: ${result.removed.nodes}, disks: ${result.removed.disks}, vms: ${result.removed.vms}).`);
    saveState(s);
    sendJson(res, 200, { ok: true, ...result });
    return true;
  }

  // Recovery Snapshots
  if (req.method === 'GET' && pathname === '/api/snapshots') {
    sendJson(res, 200, { snapshots: listSnapshots() });
    return true;
  }
  if (req.method === 'POST' && pathname === '/api/snapshots') {
    const body = await readJsonBody(req);
    const snap = createSnapshot(body.label || 'Manual Recovery Point');
    addLog('success', 'recovery', `Saved recovery point "${snap.label}".`);
    sendJson(res, 201, snap);
    return true;
  }
  const snapRestoreMatch = pathname.match(/^\/api\/snapshots\/([^/]+)\/restore$/);
  if (req.method === 'POST' && snapRestoreMatch) {
    sendJson(res, 200, restoreSnapshot(snapRestoreMatch[1]));
    return true;
  }

  // Backup Export / Import (strictly excludes auth.json / sessions.json / agentToken / HA secrets)
  if (req.method === 'GET' && pathname === '/api/backup/export') {
    const s = loadState();
    const safeExport = {
      ...s,
      haIntegration: normalizeHaConfig(s.haIntegration),
      nodes: (s.nodes || []).map((n) => {
        const { agentToken, ...rest } = n;
        return rest;
      }),
    };
    sendJson(res, 200, { exportedAt: new Date().toISOString(), ...safeExport }, {
      'Content-Disposition': `attachment; filename="homelab-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/backup/import') {
    const body = await readJsonBody(req);
    if (!body.settings || !Array.isArray(body.disks) || !Array.isArray(body.shares)) {
      sendJson(res, 400, { error: 'Invalid backup file.' });
      return true;
    }
    createSnapshot('Before Backup Import');
    const curState = loadState();
    const curArray = curState.array;
    const prevNodeTokens = new Map((curState.nodes || []).map((n) => [n.id, n.agentToken || '']));
    const importedNodes = Array.isArray(body.nodes) && body.nodes.length
      ? body.nodes.map((n) => ({ ...n, agentToken: n.agentToken || prevNodeTokens.get(n.id) || '' }))
      : curState.nodes;
    const next = {
      version: '1.0.0',
      settings: { safeMode: true, cardOpacity: 0.12, highContrast: false, onboardingDismissed: false, ...body.settings },
      array: {
        status: 'started',
        storageMode: 'parity',
        mergePolicy: 'epmfs',
        mountPath: '/mnt/user',
        parityStatus: 'valid',
        lastParityCheck: Date.now(),
        parityErrors: 0,
        parityChecking: false,
        parityProgress: 0,
        moverRunning: false,
        moverProgress: 0,
        ...(body.array || curArray),
        rebalancing: false,
        rebalanceProgress: 0,
      },
      mergePools: Array.isArray(body.mergePools) ? body.mergePools : [],
      remoteShares: Array.isArray(body.remoteShares) ? body.remoteShares : [],
      nodes: importedNodes,
      disks: body.disks,
      shares: body.shares,
      installedApps: Array.isArray(body.installedApps) ? body.installedApps : [],
      vms: Array.isArray(body.vms) ? body.vms : [],
      services: Array.isArray(body.services) ? body.services : [],
      users: Array.isArray(body.users) ? body.users : [],
      jobs: Array.isArray(body.jobs) ? body.jobs : [],
      logs: Array.isArray(body.logs) ? body.logs : [],
      haIntegration: normalizeHaConfig(body.haIntegration || curState.haIntegration),
    };
    saveState(next);
    addLog('success', 'system', 'Restored HomeLab state from JSON backup.');
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}
