// Docker Compose stack aggregation, power/scene mode transitions, and health alert evaluation.

export const DEFAULT_POWER_MODES = {
  normal: {
    id: 'normal',
    name: 'Normal (All Stacks)',
    icon: 'play',
    description: 'Run all active Docker stacks normally.',
    pauseCategories: [],
    ensureCategories: [
      'Smart Home',
      'Network',
      'Network & Security',
      'Security',
      'Media',
      'Downloads',
      'Media Automation',
      'AI & Automation',
      'Cloud',
      'Productivity & Docs',
      'Backups & Sync',
      'Monitoring',
      'System',
    ],
    pauseStacks: [],
    ensureStacks: [],
  },
  eco: {
    id: 'eco',
    name: 'Eco / Sleep Mode',
    icon: 'shield',
    description: 'Pause heavy AI, download, and dev stacks while keeping smart home, DNS, and core services online.',
    pauseCategories: ['AI & Automation', 'Downloads', 'Media Automation', 'Dev Tools', 'Custom'],
    ensureCategories: ['Smart Home', 'Network', 'Network & Security', 'Security', 'Monitoring'],
    pauseStacks: [],
    ensureStacks: [],
  },
  away: {
    id: 'away',
    name: 'Away Mode',
    icon: 'power',
    description: 'Pause media and AI stacks while nobody is home; keep security, cameras, backups, and smart home running.',
    pauseCategories: ['Media', 'Media Automation', 'AI & Automation'],
    ensureCategories: ['Smart Home', 'Network', 'Network & Security', 'Security', 'Backups & Sync', 'Monitoring'],
    pauseStacks: [],
    ensureStacks: [],
  },
  movie: {
    id: 'movie',
    name: 'Movie Night',
    icon: 'play',
    description: 'Ensure media servers are running and pause bandwidth-heavy downloads, backups, and AI workloads.',
    pauseCategories: ['Downloads', 'Backups & Sync', 'AI & Automation'],
    ensureCategories: ['Media', 'Smart Home'],
    pauseStacks: [],
    ensureStacks: [],
  },
  ai_boost: {
    id: 'ai_boost',
    name: 'AI Boost',
    icon: 'merge',
    description: 'Start local AI & automation stacks and pause background downloads and backups to free RAM/CPU.',
    pauseCategories: ['Downloads', 'Backups & Sync'],
    ensureCategories: ['AI & Automation', 'Smart Home'],
    pauseStacks: [],
    ensureStacks: [],
  },
};

const DEFAULT_PROTECTED_RE = /^(homelab|home[_-]?assistant|hass|mosquitto)$/;

export function toHaEntitySlug(raw) {
  const clean = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return clean || 'stack';
}

function toStackSlug(raw) {
  const clean = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'stack';
}

function stripContainerPrefix(name) {
  return String(name || '')
    .replace(/^\/+/, '')
    .replace(/^[0-9a-f]{12}_/i, '')
    .trim();
}

function toDisplayName(raw) {
  const cleaned = String(raw || '')
    .replace(/^homelab-/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Stack';
  return cleaned.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

function resolveModesMap(modesInput) {
  if (Array.isArray(modesInput)) {
    const out = { ...DEFAULT_POWER_MODES };
    for (const m of modesInput) {
      if (!m || typeof m !== 'object' || !m.id) continue;
      const id = toHaEntitySlug(m.id);
      out[id] = {
        id,
        name: String(m.name || id).slice(0, 48),
        icon: String(m.icon || 'play').slice(0, 24),
        description: String(m.description || '').slice(0, 180),
        pauseCategories: Array.isArray(m.pauseCategories) ? m.pauseCategories.map(String) : [],
        ensureCategories: Array.isArray(m.ensureCategories) ? m.ensureCategories.map(String) : [],
        pauseStacks: Array.isArray(m.pauseStacks) ? m.pauseStacks.map((x) => toStackSlug(x)) : [],
        ensureStacks: Array.isArray(m.ensureStacks) ? m.ensureStacks.map((x) => toStackSlug(x)) : [],
      };
    }
    return out;
  }
  if (modesInput && typeof modesInput === 'object') {
    return { ...DEFAULT_POWER_MODES, ...modesInput };
  }
  return { ...DEFAULT_POWER_MODES };
}

function buildHaEntities(entitySlug) {
  return {
    switch: `switch.homelab_${entitySlug}`,
    runningSensor: `binary_sensor.homelab_${entitySlug}_running`,
    problemSensor: `binary_sensor.homelab_${entitySlug}_problem`,
    containersSensor: `sensor.homelab_${entitySlug}_containers`,
    statusSensor: `sensor.homelab_${entitySlug}_status`,
    cpuSensor: `sensor.homelab_${entitySlug}_cpu`,
    memorySensor: `sensor.homelab_${entitySlug}_memory`,
    restartButton: `button.homelab_${entitySlug}_restart`,
    updateButton: `button.homelab_${entitySlug}_update`,
  };
}

function buildWebUrl(webPort, explicitUrl, webUiPath, hostOrigin) {
  if (explicitUrl && /^https?:\/\//i.test(explicitUrl)) return explicitUrl;
  if (!webPort || Number(webPort) <= 0) return '';
  let hostname = 'localhost';
  let protocol = 'http:';
  if (hostOrigin) {
    try {
      const u = new URL(hostOrigin);
      hostname = u.hostname || 'localhost';
      protocol = u.protocol === 'https:' ? 'https:' : 'http:';
    } catch {
      // Keep default localhost
    }
  }
  const suffix = webUiPath && webUiPath.startsWith('/') ? webUiPath : `/${webUiPath || ''}`;
  // Most local container web UIs serve plain HTTP on their mapped port.
  const scheme = Number(webPort) === 443 && protocol === 'https:' ? 'https:' : 'http:';
  return `${scheme}//${hostname}:${Number(webPort)}${suffix}`;
}

export function buildDockerStacks({
  discovery = {},
  state = {},
  containerStats = {},
  haConfig = {},
  hostOrigin = '',
} = {}) {
  const protectedSet = new Set(
    (Array.isArray(haConfig?.protectedStacks) ? haConfig.protectedStacks : [])
      .map((s) => toStackSlug(s))
      .filter(Boolean)
  );
  const installedApps = Array.isArray(state?.installedApps) ? state.installedApps : [];
  const appsById = new Map(installedApps.map((a) => [a.id, a]));
  const usedAppIds = new Set();
  const stacksMap = new Map();

  const liveContainers = Array.isArray(discovery?.containers) ? discovery.containers : [];
  const statsMap = containerStats && typeof containerStats === 'object' ? containerStats : {};

  for (const c of liveContainers) {
    const cleanName = stripContainerPrefix(c.name);
    const matchedApp = c.matchedAppId ? appsById.get(c.matchedAppId) : null;
    if (matchedApp) usedAppIds.add(matchedApp.id);

    const projectRaw = String(c.composeProject || '').trim();
    const rawSlug = projectRaw
      ? projectRaw.replace(/^homelab-/, '')
      : (matchedApp?.stackSlug || matchedApp?.id || cleanName || 'container');
    const slug = toStackSlug(rawSlug);

    if (!stacksMap.has(slug)) {
      const name = projectRaw
        ? toDisplayName(projectRaw)
        : (c.displayName || matchedApp?.name || toDisplayName(cleanName));
      stacksMap.set(slug, {
        slug,
        entitySlug: toHaEntitySlug(slug),
        name,
        composeProject: projectRaw || (matchedApp?.stackSlug ? `homelab-${matchedApp.stackSlug}` : ''),
        composeFile: c.composeConfigFiles ? String(c.composeConfigFiles).split(',')[0].trim() : '',
        category: c.category || matchedApp?.category || 'Uncategorized',
        iconKey: c.iconKey || matchedApp?.iconKey || 'container',
        accentColor: c.accentColor || matchedApp?.accentColor || '#0EA5E9',
        managedByHomeLab: Boolean(matchedApp),
        source: matchedApp ? 'docker+config' : 'docker',
        explicitUrl: matchedApp?.url || '',
        webUiPath: matchedApp?.webUiPath || '/',
        portsSet: new Set(),
        webPort: null,
        containers: [],
      });
    }

    const bucket = stacksMap.get(slug);
    if (!bucket.composeFile && c.composeConfigFiles) {
      bucket.composeFile = String(c.composeConfigFiles).split(',')[0].trim();
    }
    if (bucket.category === 'Uncategorized' && c.category && c.category !== 'Uncategorized') {
      bucket.category = c.category;
    }
    if (bucket.iconKey === 'container' && c.iconKey && c.iconKey !== 'container') {
      bucket.iconKey = c.iconKey;
      bucket.accentColor = c.accentColor || bucket.accentColor;
    }

    const stat = statsMap[c.name] || statsMap[cleanName] || {};
    const cWebPort = Number(c.webPort) || 0;
    if (Array.isArray(c.publishedPorts)) {
      for (const p of c.publishedPorts) {
        if (Number(p?.publicPort) > 0) bucket.portsSet.add(Number(p.publicPort));
      }
    }
    if (cWebPort > 0) {
      bucket.portsSet.add(cWebPort);
      if (!bucket.webPort) bucket.webPort = cWebPort;
    }

    const health = ['healthy', 'unhealthy', 'starting', 'none'].includes(c.health)
      ? c.health
      : (/\(healthy\)/i.test(c.status || '') ? 'healthy'
        : /\(unhealthy\)/i.test(c.status || '') ? 'unhealthy'
          : /\(starting\)/i.test(c.status || '') ? 'starting'
            : 'none');

    bucket.containers.push({
      name: String(c.name || cleanName),
      service: String(c.composeService || cleanName),
      image: String(c.image || ''),
      state: String(c.state || 'stopped').toLowerCase(),
      status: String(c.status || c.state || 'unknown'),
      health,
      webPort: cWebPort || null,
      cpuPct: Number(stat.cpuPct) || 0,
      memoryMb: Number(stat.memoryMb) || 0,
    });
  }

  for (const app of installedApps) {
    if (usedAppIds.has(app.id)) continue;
    const slug = toStackSlug(app.stackSlug || app.containerName || app.name || app.id);
    if (stacksMap.has(slug)) continue;

    const appState = String(app.status || 'stopped').toLowerCase();
    const isRunning = appState === 'running';
    const port = Number(app.hostPort) || 0;
    const portsSet = new Set();
    if (port > 0) portsSet.add(port);

    stacksMap.set(slug, {
      slug,
      entitySlug: toHaEntitySlug(slug),
      name: String(app.name || toDisplayName(slug)),
      composeProject: app.dockerManaged && app.stackSlug ? `homelab-${app.stackSlug}` : '',
      composeFile: '',
      category: String(app.category || 'Custom'),
      iconKey: String(app.iconKey || 'container'),
      accentColor: String(app.accentColor || '#0EA5E9'),
      managedByHomeLab: true,
      source: 'config',
      explicitUrl: String(app.url || ''),
      webUiPath: String(app.webUiPath || '/'),
      portsSet,
      webPort: port > 0 ? port : null,
      containers: [
        {
          name: String(app.containerName || slug),
          service: slug,
          image: `${app.image || 'container'}:${app.tag || 'latest'}`,
          state: isRunning ? 'running' : 'stopped',
          status: isRunning ? 'Running' : 'Stopped',
          health: isRunning ? 'healthy' : 'none',
          webPort: port > 0 ? port : null,
          cpuPct: isRunning ? Math.round(((Number(app.memoryLimitMb) || 256) / 1024) * 10) / 10 : 0,
          memoryMb: isRunning ? Math.min(Number(app.memoryLimitMb) || 256, 512) : 0,
        },
      ],
    });
  }

  const out = [];
  for (const bucket of stacksMap.values()) {
    const totalCount = bucket.containers.length;
    const runningCount = bucket.containers.filter((c) => c.state === 'running').length;
    const unhealthyCount = bucket.containers.filter((c) => c.health === 'unhealthy').length;

    let stackState = 'stopped';
    if (unhealthyCount > 0) stackState = 'degraded';
    else if (totalCount > 0 && runningCount === totalCount) stackState = 'running';
    else if (runningCount > 0) stackState = 'partial';

    const cpuPct = Math.round(bucket.containers.reduce((sum, c) => sum + (Number(c.cpuPct) || 0), 0) * 10) / 10;
    const memoryMb = Math.round(bucket.containers.reduce((sum, c) => sum + (Number(c.memoryMb) || 0), 0) * 10) / 10;
    const ports = Array.from(bucket.portsSet).sort((a, b) => a - b);
    const isProtected =
      protectedSet.has(bucket.slug) ||
      protectedSet.has(toStackSlug(bucket.composeProject)) ||
      DEFAULT_PROTECTED_RE.test(bucket.slug) ||
      DEFAULT_PROTECTED_RE.test(bucket.entitySlug);

    out.push({
      slug: bucket.slug,
      entitySlug: bucket.entitySlug,
      name: bucket.name,
      composeProject: bucket.composeProject,
      composeFile: bucket.composeFile,
      category: bucket.category,
      iconKey: bucket.iconKey,
      accentColor: bucket.accentColor,
      state: stackState,
      runningCount,
      totalCount,
      unhealthyCount,
      healthy: unhealthyCount === 0 && (stackState === 'running' || stackState === 'stopped'),
      cpuPct,
      memoryMb,
      ports,
      webPort: bucket.webPort || ports[0] || null,
      webUrl: buildWebUrl(bucket.webPort || ports[0] || null, bucket.explicitUrl, bucket.webUiPath, hostOrigin),
      protected: isProtected,
      managedByHomeLab: bucket.managedByHomeLab,
      source: bucket.source,
      containers: bucket.containers.sort((a, b) => a.name.localeCompare(b.name)),
      haEntities: buildHaEntities(bucket.entitySlug),
    });
  }

  out.sort((a, b) => {
    const aActive = a.state === 'running' || a.state === 'partial' || a.state === 'degraded' ? 0 : 1;
    const bActive = b.state === 'running' || b.state === 'partial' || b.state === 'degraded' ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    return a.name.localeCompare(b.name);
  });

  return out;
}

export function planPowerModeTransition({ stacks = [], modeId = 'normal', modes = DEFAULT_POWER_MODES } = {}) {
  const modeMap = resolveModesMap(modes);
  const cleanId = toHaEntitySlug(modeId);
  const mode = modeMap[cleanId] || modeMap.normal || DEFAULT_POWER_MODES.normal;

  const pauseCats = new Set((mode.pauseCategories || []).map((c) => String(c).toLowerCase()));
  const ensureCats = new Set((mode.ensureCategories || []).map((c) => String(c).toLowerCase()));
  const pauseStacks = new Set((mode.pauseStacks || []).map((s) => toStackSlug(s)));
  const ensureStacks = new Set((mode.ensureStacks || []).map((s) => toStackSlug(s)));

  const toStart = [];
  const toStop = [];
  const skippedProtected = [];

  for (const stack of Array.isArray(stacks) ? stacks : []) {
    const cat = String(stack.category || '').toLowerCase();
    const slug = toStackSlug(stack.slug);
    const shouldPause = pauseStacks.has(slug) || (!ensureStacks.has(slug) && pauseCats.has(cat));
    const shouldEnsure = ensureStacks.has(slug) || (!shouldPause && ensureCats.has(cat));

    if (shouldPause) {
      if (stack.protected) {
        if (stack.runningCount > 0) skippedProtected.push(stack);
      } else if (stack.runningCount > 0) {
        toStop.push(stack);
      }
    } else if (shouldEnsure && stack.runningCount < stack.totalCount) {
      toStart.push(stack);
    }
  }

  return { mode, toStart, toStop, skippedProtected };
}

export function evaluateHealthAlerts({ stacks = [], metrics = null, state = {}, haConfig = {} } = {}) {
  const t = haConfig?.alertThresholds || {};
  const diskLimit = Number.isFinite(Number(t.diskPercent)) ? Number(t.diskPercent) : 85;
  const cpuTempLimit = Number.isFinite(Number(t.cpuTempC)) ? Number(t.cpuTempC) : 78;
  const driveTempLimit = Number.isFinite(Number(t.driveTempC)) ? Number(t.driveTempC) : 50;
  const ramLimit = Number.isFinite(Number(t.ramPercent)) ? Number(t.ramPercent) : 90;

  const alerts = [];

  for (const stack of Array.isArray(stacks) ? stacks : []) {
    if (stack.unhealthyCount > 0 || stack.state === 'degraded') {
      const badNames = (stack.containers || [])
        .filter((c) => c.health === 'unhealthy')
        .map((c) => c.name);
      alerts.push({
        id: `alert_unhealthy_${stack.entitySlug}`,
        key: `container_unhealthy:${stack.slug}`,
        severity: 'critical',
        category: 'container_unhealthy',
        title: `${stack.name} stack unhealthy`,
        message: badNames.length
          ? `Unhealthy container${badNames.length === 1 ? '' : 's'}: ${badNames.join(', ')}`
          : `${stack.unhealthyCount} container(s) failing healthcheck.`,
        target: stack.slug,
        suggestedAction: 'restart_stack',
      });
    } else if (stack.state === 'partial') {
      alerts.push({
        id: `alert_partial_${stack.entitySlug}`,
        key: `stack_degraded:${stack.slug}`,
        severity: 'warning',
        category: 'stack_degraded',
        title: `${stack.name} partially running`,
        message: `${stack.runningCount}/${stack.totalCount} containers running.`,
        target: stack.slug,
        suggestedAction: 'start_stack',
      });
    }
  }

  for (const disk of Array.isArray(state?.disks) ? state.disks : []) {
    const label = disk.name || disk.device || disk.id || 'Drive';
    if (disk.smart?.status && disk.smart.status !== 'PASSED') {
      alerts.push({
        id: `alert_smart_${toHaEntitySlug(label)}`,
        key: `disk_smart_fail:${disk.id || label}`,
        severity: 'critical',
        category: 'disk_smart_fail',
        title: `SMART alert on ${label}`,
        message: `SMART status is ${disk.smart.status}. Back up data and inspect drive.`,
        target: label,
        suggestedAction: 'check_storage',
      });
    }
    const tempC = Number(disk.tempC ?? disk.smart?.tempC);
    if (Number.isFinite(tempC) && tempC >= driveTempLimit) {
      alerts.push({
        id: `alert_dtemp_${toHaEntitySlug(label)}`,
        key: `disk_temp_high:${disk.id || label}`,
        severity: tempC >= driveTempLimit + 8 ? 'critical' : 'warning',
        category: 'disk_temp_high',
        title: `${label} running hot (${tempC}°C)`,
        message: `Drive temperature ${tempC}°C exceeds threshold ${driveTempLimit}°C.`,
        target: label,
        suggestedAction: 'check_cooling',
      });
    }
  }

  if (state?.array) {
    if (state.array.status === 'stopped') {
      alerts.push({
        id: 'alert_array_stopped',
        key: 'array_degraded:stopped',
        severity: 'critical',
        category: 'array_degraded',
        title: 'Storage array is stopped',
        message: 'Main storage array is offline.',
        target: 'array',
        suggestedAction: 'start_array',
      });
    }
    if (Number(state.array.parityErrors) > 0) {
      alerts.push({
        id: 'alert_parity_errors',
        key: 'array_degraded:parity_errors',
        severity: 'critical',
        category: 'array_degraded',
        title: `Parity check reported ${state.array.parityErrors} error(s)`,
        message: 'Review array health and run a verifying parity check.',
        target: 'array',
        suggestedAction: 'check_storage',
      });
    }
  }

  if (metrics) {
    const diskPct = Number(metrics.disk?.percent);
    if (Number.isFinite(diskPct) && diskPct >= diskLimit) {
      alerts.push({
        id: 'alert_storage_high',
        key: 'storage_high:host',
        severity: diskPct >= 95 ? 'critical' : 'warning',
        category: 'storage_high',
        title: `Storage usage at ${Math.round(diskPct)}%`,
        message: `Disk usage (${Math.round(diskPct)}%) exceeds threshold (${diskLimit}%).`,
        target: 'disk',
        suggestedAction: 'free_space',
      });
    }
    const cpuTemp = Number(metrics.cpuTempC);
    if (Number.isFinite(cpuTemp) && cpuTemp >= cpuTempLimit) {
      alerts.push({
        id: 'alert_cpu_temp',
        key: 'cpu_temp_high:host',
        severity: cpuTemp >= cpuTempLimit + 10 ? 'critical' : 'warning',
        category: 'cpu_temp_high',
        title: `CPU temperature at ${Math.round(cpuTemp)}°C`,
        message: `Host CPU temperature exceeds threshold (${cpuTempLimit}°C).`,
        target: 'cpu',
        suggestedAction: 'enable_eco_mode',
      });
    }
    const ramPct = Number(metrics.memory?.percent);
    if (Number.isFinite(ramPct) && ramPct >= ramLimit) {
      alerts.push({
        id: 'alert_ram_high',
        key: 'ram_high:host',
        severity: 'warning',
        category: 'ram_high',
        title: `Memory usage at ${Math.round(ramPct)}%`,
        message: `Host RAM usage exceeds threshold (${ramLimit}%).`,
        target: 'memory',
        suggestedAction: 'enable_eco_mode',
      });
    }
  }

  const hasCritical = alerts.some((a) => a.severity === 'critical');
  const hasWarning = alerts.some((a) => a.severity === 'warning');
  return {
    status: hasCritical ? 'critical' : hasWarning ? 'warning' : 'healthy',
    healthy: alerts.length === 0,
    alertCount: alerts.length,
    alerts,
  };
}
