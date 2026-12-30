// Well-known Docker image classification, hidden-container matching,
// and non-mutating merge with declarative dashboard.config.json entries.

const WELL_KNOWN_IMAGES = [
  // Media
  {
    id: 'jellyfin',
    name: 'Jellyfin',
    icon: 'jellyfin',
    accentColor: '#00A4DC',
    category: 'Media',
    description: 'Open-source media server',
    webUiPath: '/',
    match: ['jellyfin'],
  },
  {
    id: 'plex',
    name: 'Plex',
    icon: 'plex',
    accentColor: '#E5A00D',
    category: 'Media',
    description: 'Media streaming server',
    webUiPath: '/web',
    match: ['plex', 'pms-docker'],
  },
  {
    id: 'immich',
    name: 'Immich',
    icon: 'immich',
    accentColor: '#4250AF',
    category: 'Media',
    description: 'Self-hosted photo & video backup',
    webUiPath: '/',
    exact: ['immich', 'immich-server', 'immich_server'],
    exclude: ['machine-learning', 'ml', 'postgres', 'redis', 'valkey', 'typesense'],
  },
  {
    id: 'audiobookshelf',
    name: 'Audiobookshelf',
    icon: 'audiobookshelf',
    accentColor: '#D97706',
    category: 'Media',
    description: 'Audiobook & podcast server',
    webUiPath: '/',
    match: ['audiobookshelf'],
  },
  {
    id: 'navidrome',
    name: 'Navidrome',
    icon: 'navidrome',
    accentColor: '#0284C7',
    category: 'Media',
    description: 'Music streaming library',
    webUiPath: '/',
    match: ['navidrome'],
  },
  {
    id: 'overseerr',
    name: 'Overseerr',
    icon: 'overseerr',
    accentColor: '#3B82F6',
    category: 'Media',
    description: 'Media request portal',
    webUiPath: '/',
    match: ['overseerr', 'jellyseerr', 'seerr'],
  },
  {
    id: 'tautulli',
    name: 'Tautulli',
    icon: 'grafana',
    accentColor: '#E5A00D',
    category: 'Media',
    description: 'Media server monitoring & stats',
    webUiPath: '/',
    match: ['tautulli'],
  },

  // Downloads
  {
    id: 'sonarr',
    name: 'Sonarr',
    icon: 'sonarr',
    accentColor: '#00CCFF',
    category: 'Downloads',
    description: 'TV series PVR & organizer',
    webUiPath: '/',
    match: ['sonarr'],
  },
  {
    id: 'radarr',
    name: 'Radarr',
    icon: 'radarr',
    accentColor: '#FFC230',
    category: 'Downloads',
    description: 'Movie collection manager',
    webUiPath: '/',
    match: ['radarr'],
  },
  {
    id: 'prowlarr',
    name: 'Prowlarr',
    icon: 'prowlarr',
    accentColor: '#F97316',
    category: 'Downloads',
    description: 'Indexer manager for *arr apps',
    webUiPath: '/',
    match: ['prowlarr'],
  },
  {
    id: 'lidarr',
    name: 'Lidarr',
    icon: 'navidrome',
    accentColor: '#15803D',
    category: 'Downloads',
    description: 'Music collection manager',
    webUiPath: '/',
    match: ['lidarr'],
  },
  {
    id: 'bazarr',
    name: 'Bazarr',
    icon: 'paperless-ngx',
    accentColor: '#9333EA',
    category: 'Downloads',
    description: 'Automated subtitle manager',
    webUiPath: '/',
    match: ['bazarr'],
  },
  {
    id: 'qbittorrent',
    name: 'qBittorrent',
    icon: 'qbittorrent',
    accentColor: '#2F67BA',
    category: 'Downloads',
    description: 'Web-managed download client',
    webUiPath: '/',
    match: ['qbittorrent'],
  },
  {
    id: 'sabnzbd',
    name: 'SABnzbd',
    icon: 'qbittorrent',
    accentColor: '#F59E0B',
    category: 'Downloads',
    description: 'Usenet download client',
    webUiPath: '/',
    match: ['sabnzbd'],
  },
  {
    id: 'transmission',
    name: 'Transmission',
    icon: 'qbittorrent',
    accentColor: '#DC2626',
    category: 'Downloads',
    description: 'Lightweight BitTorrent client',
    webUiPath: '/',
    match: ['transmission'],
  },
  {
    id: 'deluge',
    name: 'Deluge',
    icon: 'qbittorrent',
    accentColor: '#2563EB',
    category: 'Downloads',
    description: 'BitTorrent download client',
    webUiPath: '/',
    match: ['deluge'],
  },
  {
    id: 'nzbget',
    name: 'NZBGet',
    icon: 'qbittorrent',
    accentColor: '#16A34A',
    category: 'Downloads',
    description: 'Efficient Usenet downloader',
    webUiPath: '/',
    match: ['nzbget'],
  },

  // Network & Security
  {
    id: 'pihole',
    name: 'Pi-hole',
    icon: 'pihole',
    accentColor: '#C94038',
    category: 'Network & Security',
    description: 'Network-wide DNS ad blocker',
    webUiPath: '/admin',
    match: ['pihole', 'pi-hole'],
  },
  {
    id: 'adguard',
    name: 'AdGuard Home',
    icon: 'adguard',
    accentColor: '#68BC71',
    category: 'Network & Security',
    description: 'Network-wide DNS ad blocker',
    webUiPath: '/',
    match: ['adguardhome', 'adguard-home', 'adguard'],
  },
  {
    id: 'nginx-proxy-manager',
    name: 'Nginx Proxy Manager',
    icon: 'nginx-proxy-manager',
    accentColor: '#F15A24',
    category: 'Network & Security',
    description: 'Reverse proxy & TLS certificates',
    webUiPath: '/',
    match: ['nginx-proxy-manager'],
  },
  {
    id: 'traefik',
    name: 'Traefik',
    icon: 'nginx-proxy-manager',
    accentColor: '#24A1C1',
    category: 'Network & Security',
    description: 'Cloud-native reverse proxy',
    webUiPath: '/',
    match: ['traefik'],
  },
  {
    id: 'caddy',
    name: 'Caddy',
    icon: 'nginx-proxy-manager',
    accentColor: '#1F88E5',
    category: 'Network & Security',
    description: 'Automatic HTTPS web server',
    webUiPath: '/',
    match: ['caddy'],
  },
  {
    id: 'vaultwarden',
    name: 'Vaultwarden',
    icon: 'vaultwarden',
    accentColor: '#175DDC',
    category: 'Network & Security',
    description: 'Bitwarden-compatible password vault',
    webUiPath: '/',
    match: ['vaultwarden'],
  },
  {
    id: 'tailscale',
    name: 'Tailscale',
    icon: 'tailscale',
    accentColor: '#3B82F6',
    category: 'Network & Security',
    description: 'Mesh WireGuard VPN',
    webUiPath: '/',
    match: ['tailscale'],
  },
  {
    id: 'wireguard',
    name: 'WireGuard',
    icon: 'tailscale',
    accentColor: '#88171A',
    category: 'Network & Security',
    description: 'VPN tunnel server',
    webUiPath: '/',
    match: ['wg-easy', 'wireguard'],
  },
  {
    id: 'gluetun',
    name: 'Gluetun',
    icon: 'tailscale',
    accentColor: '#0EA5E9',
    category: 'Network & Security',
    description: 'VPN client container gateway',
    webUiPath: '/',
    match: ['gluetun'],
  },

  // Smart Home
  {
    id: 'home-assistant',
    name: 'Home Assistant',
    icon: 'home-assistant',
    accentColor: '#18BCF2',
    category: 'Smart Home',
    description: 'Local smart home automation hub',
    webUiPath: '/',
    match: ['home-assistant', 'homeassistant'],
  },
  {
    id: 'zigbee2mqtt',
    name: 'Zigbee2MQTT',
    icon: 'home-assistant',
    accentColor: '#F59E0B',
    category: 'Smart Home',
    description: 'Zigbee device bridge to MQTT',
    webUiPath: '/',
    match: ['zigbee2mqtt'],
  },
  {
    id: 'esphome',
    name: 'ESPHome',
    icon: 'home-assistant',
    accentColor: '#38BDF8',
    category: 'Smart Home',
    description: 'ESP microcontroller firmware hub',
    webUiPath: '/',
    match: ['esphome'],
  },
  {
    id: 'mosquitto',
    name: 'Mosquitto',
    icon: 'home-assistant',
    accentColor: '#3C5280',
    category: 'Smart Home',
    description: 'Lightweight MQTT broker',
    webUiPath: '/',
    match: ['mosquitto'],
  },
  {
    id: 'frigate',
    name: 'Frigate',
    icon: 'home-assistant',
    accentColor: '#2563EB',
    category: 'Smart Home',
    description: 'Local NVR with AI detection',
    webUiPath: '/',
    match: ['frigate'],
  },
  {
    id: 'scrypted',
    name: 'Scrypted',
    icon: 'home-assistant',
    accentColor: '#4F46E5',
    category: 'Smart Home',
    description: 'Camera streaming & HomeKit bridge',
    webUiPath: '/',
    match: ['scrypted'],
  },
  {
    id: 'homebridge',
    name: 'Homebridge',
    icon: 'home-assistant',
    accentColor: '#7C3AED',
    category: 'Smart Home',
    description: 'HomeKit device bridge',
    webUiPath: '/',
    match: ['homebridge'],
  },
  {
    id: 'mealie',
    name: 'Mealie',
    icon: 'mealie',
    accentColor: '#EA580C',
    category: 'Smart Home',
    description: 'Recipe book & meal planner',
    webUiPath: '/',
    match: ['mealie'],
  },

  // AI & Automation
  {
    id: 'ollama',
    name: 'Ollama',
    icon: 'ollama',
    accentColor: '#8B5CF6',
    category: 'AI & Automation',
    description: 'Local LLM inference',
    webUiPath: '/',
    match: ['ollama'],
  },
  {
    id: 'open-webui',
    name: 'Open WebUI',
    icon: 'open-webui',
    accentColor: '#0EA5E9',
    category: 'AI & Automation',
    description: 'Local AI chat interface',
    webUiPath: '/',
    match: ['open-webui', 'openwebui'],
  },
  {
    id: 'n8n',
    name: 'n8n',
    icon: 'n8n',
    accentColor: '#EA4B71',
    category: 'AI & Automation',
    description: 'Workflow & webhook automation',
    webUiPath: '/',
    match: ['n8n'],
  },
  {
    id: 'node-red',
    name: 'Node-RED',
    icon: 'n8n',
    accentColor: '#8F0000',
    category: 'AI & Automation',
    description: 'Flow-based automation editor',
    webUiPath: '/',
    match: ['node-red', 'nodered'],
  },

  // System
  {
    id: 'portainer',
    name: 'Portainer',
    icon: 'portainer',
    accentColor: '#13BEF9',
    category: 'System',
    description: 'Docker container management UI',
    webUiPath: '/',
    match: ['portainer'],
  },
  {
    id: 'dockge',
    name: 'Dockge',
    icon: 'dockge',
    accentColor: '#10B981',
    category: 'System',
    description: 'Docker Compose stack manager',
    webUiPath: '/',
    match: ['dockge'],
  },
  {
    id: 'dozzle',
    name: 'Dozzle',
    icon: 'dozzle',
    accentColor: '#0EA5E9',
    category: 'System',
    description: 'Real-time container log viewer',
    webUiPath: '/',
    match: ['dozzle'],
  },
  {
    id: 'beszel',
    name: 'Beszel',
    icon: 'beszel',
    accentColor: '#14B8A6',
    category: 'System',
    description: 'Lightweight server metrics hub',
    webUiPath: '/',
    match: ['beszel'],
  },
  {
    id: 'uptime-kuma',
    name: 'Uptime Kuma',
    icon: 'uptime-kuma',
    accentColor: '#10B981',
    category: 'System',
    description: 'Service uptime & status monitor',
    webUiPath: '/',
    match: ['uptime-kuma'],
  },
  {
    id: 'grafana',
    name: 'Grafana',
    icon: 'grafana',
    accentColor: '#F46800',
    category: 'System',
    description: 'Observability & metrics dashboards',
    webUiPath: '/',
    match: ['grafana'],
  },
  {
    id: 'prometheus',
    name: 'Prometheus',
    icon: 'grafana',
    accentColor: '#E6522C',
    category: 'System',
    description: 'Time-series metrics engine',
    webUiPath: '/',
    match: ['prometheus'],
  },
  {
    id: 'netdata',
    name: 'Netdata',
    icon: 'grafana',
    accentColor: '#00AB44',
    category: 'System',
    description: 'Real-time host monitoring',
    webUiPath: '/',
    match: ['netdata'],
  },
  {
    id: 'glances',
    name: 'Glances',
    icon: 'beszel',
    accentColor: '#22C55E',
    category: 'System',
    description: 'System resource monitor',
    webUiPath: '/',
    match: ['glances'],
  },
  {
    id: 'nextcloud',
    name: 'Nextcloud',
    icon: 'nextcloud',
    accentColor: '#0082C9',
    category: 'System',
    description: 'Self-hosted cloud drive & docs',
    webUiPath: '/',
    match: ['nextcloud'],
  },
  {
    id: 'syncthing',
    name: 'Syncthing',
    icon: 'syncthing',
    accentColor: '#0891B2',
    category: 'System',
    description: 'Peer-to-peer folder sync',
    webUiPath: '/',
    match: ['syncthing'],
  },
  {
    id: 'paperless-ngx',
    name: 'Paperless-ngx',
    icon: 'paperless-ngx',
    accentColor: '#15803D',
    category: 'System',
    description: 'Document OCR & archive',
    webUiPath: '/',
    match: ['paperless-ngx'],
  },
  {
    id: 'gitea',
    name: 'Gitea',
    icon: 'gitea',
    accentColor: '#609926',
    category: 'System',
    description: 'Self-hosted Git server',
    webUiPath: '/',
    match: ['gitea'],
  },
  {
    id: 'code-server',
    name: 'code-server',
    icon: 'code-server',
    accentColor: '#007ACC',
    category: 'System',
    description: 'Browser-based VS Code',
    webUiPath: '/',
    match: ['code-server'],
  },
  {
    id: 'it-tools',
    name: 'IT-Tools',
    icon: 'it-tools',
    accentColor: '#0284C7',
    category: 'System',
    description: 'Admin & developer utilities',
    webUiPath: '/',
    match: ['it-tools'],
  },
  {
    id: 'stirling-pdf',
    name: 'Stirling-PDF',
    icon: 'stirling-pdf',
    accentColor: '#F59E0B',
    category: 'System',
    description: 'Local PDF editor & OCR suite',
    webUiPath: '/',
    match: ['stirling-pdf'],
  },
  {
    id: 'filebrowser',
    name: 'File Browser',
    icon: 'container',
    accentColor: '#0EA5E9',
    category: 'System',
    description: 'Web-based file manager',
    webUiPath: '/',
    match: ['filebrowser'],
  },
  {
    id: 'homepage',
    name: 'Homepage',
    icon: 'container',
    accentColor: '#0284C7',
    category: 'System',
    description: 'Service dashboard',
    webUiPath: '/',
    match: ['homepage'],
  },
  {
    id: 'homarr',
    name: 'Homarr',
    icon: 'container',
    accentColor: '#EC4899',
    category: 'System',
    description: 'Customizable app dashboard',
    webUiPath: '/',
    match: ['homarr'],
  },
  {
    id: 'dashy',
    name: 'Dashy',
    icon: 'container',
    accentColor: '#6366F1',
    category: 'System',
    description: 'Self-hosted dashboard',
    webUiPath: '/',
    match: ['dashy'],
  },
];

function stripContainerPrefix(name) {
  return String(name || '')
    .replace(/^\/+/, '')
    .replace(/^[0-9a-f]{12}_/i, '')
    .trim();
}

function parseImageRef(image) {
  let clean = String(image || '').trim().toLowerCase();
  const digestIdx = clean.indexOf('@');
  if (digestIdx !== -1) clean = clean.slice(0, digestIdx);
  const lastSlash = clean.lastIndexOf('/');
  const lastColon = clean.lastIndexOf(':');
  if (lastColon > lastSlash) clean = clean.slice(0, lastColon);
  const segments = clean.split('/').filter(Boolean);
  let repoPath = clean;
  if (segments.length >= 2 && (segments[0].includes('.') || segments[0].includes(':') || segments[0] === 'localhost')) {
    repoPath = segments.slice(1).join('/');
  }
  const repoBase = repoPath.split('/').pop() || repoPath;
  return { repoPath, repoBase };
}

function toSlug(raw, fallback = 'container') {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || fallback;
}

function toTitleCase(raw) {
  const cleaned = stripContainerPrefix(raw).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Container';
  return cleaned.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

export function classifyDockerImage(image, containerName = '') {
  const { repoPath, repoBase } = parseImageRef(image);
  const shortName = stripContainerPrefix(containerName).toLowerCase();
  const hay = `${repoBase} ${repoPath} ${shortName}`;

  for (const entry of WELL_KNOWN_IMAGES) {
    if (Array.isArray(entry.exclude) && entry.exclude.some((ex) => repoBase.includes(ex) || shortName.includes(ex))) {
      continue;
    }
    if (Array.isArray(entry.exact)) {
      if (entry.exact.includes(repoBase) || entry.exact.includes(shortName)) {
        return {
          id: entry.id,
          name: entry.name,
          icon: entry.icon,
          accentColor: entry.accentColor,
          category: entry.category,
          description: entry.description,
          webUiPath: entry.webUiPath,
          matched: true,
        };
      }
      continue;
    }
    if (Array.isArray(entry.match)) {
      const hit = entry.match.some((tok) => repoBase === tok || repoBase.includes(tok) || repoPath.includes(`/${tok}`) || (shortName && tok.length >= 4 && hay.includes(tok) && !repoBase.includes('postgres') && !repoBase.includes('redis') && !repoBase.includes('mariadb') && !repoBase.includes('mysql') && !repoBase.includes('mongo')));
      if (hit) {
        return {
          id: entry.id,
          name: entry.name,
          icon: entry.icon,
          accentColor: entry.accentColor,
          category: entry.category,
          description: entry.description,
          webUiPath: entry.webUiPath,
          matched: true,
        };
      }
    }
  }

  const displayName = toTitleCase(containerName || repoBase || 'Container');
  return {
    id: toSlug(stripContainerPrefix(containerName) || repoBase, 'container'),
    name: displayName,
    icon: 'container',
    accentColor: '#64748B',
    category: 'Uncategorized',
    description: String(image || 'Docker container').slice(0, 140),
    webUiPath: '/',
    matched: false,
  };
}

function wildcardMatches(pattern, candidate) {
  const escaped = String(pattern || '').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  try {
    return new RegExp(`^${escaped}$`, 'i').test(String(candidate || ''));
  } catch {
    return false;
  }
}

export function isContainerHidden(container, hiddenContainers = []) {
  if (!Array.isArray(hiddenContainers) || hiddenContainers.length === 0) return false;
  const fullName = String(container?.name || '').replace(/^\/+/, '');
  const shortName = stripContainerPrefix(fullName);
  const { repoPath, repoBase } = parseImageRef(container?.image || '');
  const candidates = [fullName, shortName, repoPath, repoBase].filter(Boolean);

  for (const rawPat of hiddenContainers) {
    const pat = String(rawPat || '').trim();
    if (!pat) continue;
    if (pat.includes('*')) {
      if (candidates.some((c) => wildcardMatches(pat, c))) return true;
    } else {
      const lower = pat.toLowerCase();
      if (candidates.some((c) => c.toLowerCase() === lower)) return true;
    }
  }
  return false;
}

function findMatchingConfigApp(container, classified, configuredApps, usedAppIds, localNodeId) {
  const cName = String(container.name || '').replace(/^\/+/, '').toLowerCase();
  const cShort = stripContainerPrefix(container.name).toLowerCase();
  const cSlug = toSlug(cShort, '');
  const mappedId = String(classified.id || '').toLowerCase();
  const mappedName = String(classified.name || '').toLowerCase();

  const available = configuredApps.filter((a) => !usedAppIds.has(a.id));

  // 1. Explicit containerName match
  let match = available.find((a) => {
    const ac = String(a.containerName || '').replace(/^\/+/, '').toLowerCase();
    return ac && (ac === cName || ac === cShort);
  });
  if (match) return match;

  // 2. ID / slug match
  match = available.find((a) => {
    const aid = String(a.id || '').toLowerCase();
    const acat = String(a.catalogId || '').toLowerCase();
    return aid === cName || aid === cShort || (cSlug && aid === cSlug) || (classified.matched && (aid === mappedId || acat === mappedId));
  });
  if (match) return match;

  // 3. Name / mapped display name match
  match = available.find((a) => {
    const an = String(a.name || '').toLowerCase();
    return an === cShort || an === cName || (classified.matched && an === mappedName);
  });
  if (match) return match;

  // 4. Same local node + same published web port
  if (container.webPort) {
    match = available.find((a) => {
      const aNode = a.nodeId || localNodeId;
      return aNode === localNodeId && Number(a.hostPort) === Number(container.webPort);
    });
    if (match) return match;
  }

  return null;
}

function splitImageTag(image) {
  const raw = String(image || '').trim();
  const lastSlash = raw.lastIndexOf('/');
  const lastColon = raw.lastIndexOf(':');
  if (lastColon > lastSlash) {
    return { repo: raw.slice(0, lastColon), tag: raw.slice(lastColon + 1) || 'latest' };
  }
  return { repo: raw || 'container', tag: 'latest' };
}

export function mergeDiscoveredContainers({ containers = [], state = {}, dockerStatus = {}, safeMode = true }) {
  const configuredApps = Array.isArray(state?.installedApps) ? state.installedApps : [];
  const hiddenContainers = Array.isArray(state?.hiddenContainers) ? state.hiddenContainers : [];
  const nodes = Array.isArray(state?.nodes) ? state.nodes : [];
  const localNode = nodes.find((n) => n.isLocal) || nodes[0] || { id: 'primary', name: 'Primary NAS', ip: '' };
  const localNodeId = localNode.id || 'primary';

  const canControl = Boolean(dockerStatus.cliAvailable) && !safeMode && !process.env.K_SERVICE;
  const readOnly = !canControl;
  const isLive = Boolean(dockerStatus.socketAvailable || dockerStatus.cliAvailable);

  if (!isLive) {
    const visibleConfigured = configuredApps
      .filter((a) => !a.hidden && !isContainerHidden({ name: a.containerName || a.name, image: a.image }, hiddenContainers))
      .map((a) => ({ ...a, discovered: false, source: 'config' }));
    return {
      mode: 'demo',
      reason: dockerStatus.reason || (process.env.K_SERVICE ? 'preview' : 'missing'),
      socketPath: dockerStatus.socketPath || '/var/run/docker.sock',
      socketAvailable: false,
      readOnly: true,
      canControl: false,
      discoveredCount: 0,
      visibleDiscoveredCount: 0,
      hiddenCount: configuredApps.length - visibleConfigured.length,
      apps: visibleConfigured,
      containers: [],
    };
  }

  const usedAppIds = new Set();
  const mergedApps = [];
  const annotatedContainers = [];
  let discoveredCount = 0;
  let visibleDiscoveredCount = 0;
  let hiddenCount = 0;

  for (const c of Array.isArray(containers) ? containers : []) {
    const classified = classifyDockerImage(c.image, c.name);
    const matchedApp = findMatchingConfigApp(c, classified, configuredApps, usedAppIds, localNodeId);
    const hiddenByList = isContainerHidden(c, hiddenContainers);
    const hiddenByApp = Boolean(matchedApp?.hidden);
    const hidden = hiddenByList || hiddenByApp;
    const isRunning = String(c.state || '').toLowerCase() === 'running';

    if (isRunning) discoveredCount += 1;

    annotatedContainers.push({
      ...c,
      displayName: matchedApp && !matchedApp.isDemoSample ? matchedApp.name : classified.name,
      iconKey: matchedApp && !matchedApp.isDemoSample ? (matchedApp.iconKey || classified.icon) : classified.icon,
      accentColor: matchedApp && !matchedApp.isDemoSample ? (matchedApp.accentColor || classified.accentColor) : classified.accentColor,
      category: matchedApp && !matchedApp.isDemoSample ? (matchedApp.category || classified.category) : classified.category,
      description: matchedApp && !matchedApp.isDemoSample ? (matchedApp.description || classified.description) : classified.description,
      hidden,
      matchedAppId: matchedApp ? matchedApp.id : null,
    });

    if (!isRunning) continue;

    if (matchedApp) usedAppIds.add(matchedApp.id);

    if (hidden) {
      hiddenCount += 1;
      continue;
    }

    visibleDiscoveredCount += 1;
    const { repo, tag } = splitImageTag(c.image);

    if (matchedApp && !matchedApp.isDemoSample) {
      const overrides = matchedApp._overrides || null;
      mergedApps.push({
        ...matchedApp,
        name: matchedApp.name || classified.name,
        iconKey: (overrides ? overrides.icon : true) && matchedApp.iconKey ? matchedApp.iconKey : classified.icon,
        category: (overrides ? overrides.category : true) && matchedApp.category ? matchedApp.category : classified.category,
        description: matchedApp.description || classified.description,
        accentColor: matchedApp.accentColor || classified.accentColor,
        hostPort: Number(matchedApp.hostPort || c.webPort || 0),
        containerPort: Number(matchedApp.containerPort || c.webPort || 0),
        nodeId: matchedApp.nodeId || localNodeId,
        webUiPath: matchedApp.webUiPath || classified.webUiPath || '/',
        image: repo,
        tag,
        containerName: c.name,
        status: 'running',
        dockerStatus: c.status || 'Up',
        publishedPorts: Array.isArray(c.publishedPorts) ? c.publishedPorts : [],
        discovered: true,
        source: 'docker+config',
      });
    } else {
      const slug = toSlug(stripContainerPrefix(c.name) || classified.id, 'container');
      mergedApps.push({
        id: `docker_${slug}`,
        catalogId: classified.matched ? classified.id : 'custom',
        nodeId: localNodeId,
        name: classified.name,
        url: '',
        description: classified.description,
        containerName: c.name,
        image: repo,
        tag,
        iconKey: classified.icon,
        accentColor: classified.accentColor,
        category: classified.category,
        status: 'running',
        dockerStatus: c.status || 'Up',
        hostPort: Number(c.webPort || 0),
        containerPort: Number(c.webPort || 0),
        publishedPorts: Array.isArray(c.publishedPorts) ? c.publishedPorts : [],
        webUiPath: classified.webUiPath || '/',
        networkMode: 'bridge',
        restartPolicy: 'unless-stopped',
        memoryLimitMb: 512,
        volumes: [],
        envVars: [],
        discovered: true,
        source: 'docker',
      });
    }
  }

  const hasLiveContainers = Array.isArray(containers) && containers.length > 0;
  for (const app of configuredApps) {
    if (usedAppIds.has(app.id)) continue;
    if (app.hidden || isContainerHidden({ name: app.containerName || app.name, image: app.image }, hiddenContainers)) {
      continue;
    }
    if (hasLiveContainers && app.isDemoSample) {
      continue;
    }
    mergedApps.push({
      ...app,
      discovered: false,
      source: 'config',
    });
  }

  return {
    mode: 'live',
    reason: 'ok',
    socketPath: dockerStatus.socketPath || '/var/run/docker.sock',
    socketAvailable: Boolean(dockerStatus.socketAvailable),
    readOnly,
    canControl,
    discoveredCount,
    visibleDiscoveredCount,
    hiddenCount,
    apps: mergedApps,
    containers: annotatedContainers,
  };
}
