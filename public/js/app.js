import { api } from './api.js';
import { generateComposeYaml, parseComposeYaml } from './composeParser.js';
import { appIconHtml, AVATARS, avatarHtml, BRAND_BADGES, escapeHtml, homelabLogoSvg, navIcon } from './icons.js';

const BACKDROPS = [
  { id: 'alpine-dusk', name: 'Alpine Dusk', category: 'Nature', url: '/wallpapers/alpine-dusk.jpg' },
  { id: 'nordic-fjord', name: 'Nordic Fjord', category: 'Nature', url: '/wallpapers/nordic-fjord.jpg' },
  { id: 'desert-dunes', name: 'Desert Dunes', category: 'Nature', url: '/wallpapers/desert-dunes.jpg' },
  { id: 'arctic-glass', name: 'Arctic Slate', category: 'Nature', url: '/wallpapers/arctic-glass.jpg' },
  { id: 'bioluminescent-forest', name: 'Bioluminescent Forest', category: 'Nature', url: '/wallpapers/bioluminescent-forest.jpg' },
  { id: 'steampunk-brass', name: 'Steampunk Workshop', category: 'Steampunk', url: '/wallpapers/steampunk-brass.jpg' },
  { id: 'neon-aurora', name: 'Neon Aurora', category: 'Cyber & Neon', url: '/wallpapers/neon-aurora.jpg' },
  { id: 'cyber-grid', name: 'Cyber Monolith', category: 'Cyber & Neon', url: '/wallpapers/cyber-grid.jpg' },
  { id: 'synth-horizon', name: 'Synth Horizon', category: 'Cyber & Neon', url: '/wallpapers/synth-horizon.jpg' },
  { id: 'scifi-orbital', name: 'Sci-Fi Orbital', category: 'Sci-Fi & Space', url: '/wallpapers/scifi-orbital.jpg' },
  { id: 'deep-nebula', name: 'Deep Nebula', category: 'Sci-Fi & Space', url: '/wallpapers/deep-nebula.jpg' },
];

const SEARCH_URLS = {
  google: 'https://www.google.com/search?q=',
  duckduckgo: 'https://duckduckgo.com/?q=',
  brave: 'https://search.brave.com/search?q=',
  bing: 'https://www.bing.com/search?q=',
};

const CACHE_LABELS = {
  yes: 'Fast Cache → Array Nightly (Recommended)',
  prefer: 'Prefer Fast Cache',
  only: 'Fast Cache Only (Best for Apps)',
  no: 'Array Direct (Best for Backups)',
};

const STARTER_PACKS = [
  {
    id: 'media',
    name: 'Home Media Pack',
    desc: 'Stream movies, shows, and family photos to every TV and phone.',
    appIds: ['jellyfin', 'plex', 'immich'],
  },
  {
    id: 'smarthome',
    name: 'Smart Home & Ad-Block Pack',
    desc: 'Automate your house locally and block ads across every device on Wi-Fi.',
    appIds: ['home-assistant', 'pihole', 'vaultwarden'],
  },
  {
    id: 'arr',
    name: 'Media Automation (*arr) Pack',
    desc: 'Automatically request, track, index, and organize movies and TV shows.',
    appIds: ['overseerr', 'sonarr', 'radarr', 'prowlarr'],
  },
  {
    id: 'ops',
    name: 'Server Ops & Utilities Pack',
    desc: 'Manage Docker Compose stacks visually, tail live logs, monitor uptime, and access admin tools.',
    appIds: ['dockge', 'dozzle', 'uptime-kuma', 'it-tools'],
  },
];

const CRON_PRESETS = [
  { label: 'Every Night at 3 AM', value: '0 3 * * *' },
  { label: 'Every Sunday at 2 AM', value: '0 2 * * 0' },
  { label: 'Every Hour', value: '0 * * * *' },
  { label: '1st of Every Month', value: '0 2 1 * *' },
  { label: 'Custom Schedule', value: 'custom' },
];

const STORAGE_MODES = {
  mergerfs: {
    id: 'mergerfs',
    name: 'MergerFS Union',
    shortName: 'MergerFS',
    shortBadge: 'MERGE',
    tag: '100% Space',
    desc: 'Pool mixed-size drives into one folder with zero wasted space. Each drive stays readable independently.',
    helperHtml: '<strong>MergerFS Union:</strong> Combines all drives into one shared path without hiding space for parity. Files live intact on individual drives so mixing sizes (e.g., 4 TB + 8 TB + 12 TB) uses 100% of your capacity.',
    risk: 'safe',
  },
  parity: {
    id: 'parity',
    name: 'Parity Array',
    shortName: 'Parity',
    shortBadge: 'PARITY',
    tag: 'Protected',
    desc: 'Reserves your largest drive to rebuild data if any single drive fails (Unraid-style).',
    helperHtml: '<strong>Parity Array:</strong> Your <strong>Parity</strong> drive lets you recover everything if a data drive ever dies. Your <strong>Fast Cache</strong> SSD absorbs quick uploads and the <strong>Mover</strong> shifts them safely onto the pool overnight.',
    risk: 'safe',
  },
  mirror: {
    id: 'mirror',
    name: 'RAID 1 Mirror',
    shortName: 'Mirror',
    shortBadge: 'RAID1',
    tag: 'Duplicated',
    desc: 'Writes every file onto two drives at once for instant failover if a drive dies (half capacity).',
    helperHtml: '<strong>RAID 1 Mirror:</strong> Keeps two identical copies of your data across your drives so you keep working immediately if one fails. Usable space is up to 50% of combined capacity.',
    risk: 'safe',
  },
  jbod: {
    id: 'jbod',
    name: 'JBOD Span',
    shortName: 'JBOD',
    shortBadge: 'JBOD',
    tag: 'Spanned',
    desc: 'Joins drives end-to-end into a single large volume with full capacity and no redundancy.',
    helperHtml: '<strong>JBOD Span:</strong> Links drives together end-to-end for 100% usable space. Keep separate backups since there is no parity or mirror protection.',
    risk: 'neutral',
  },
  stripe: {
    id: 'stripe',
    name: 'RAID 0 Stripe',
    shortName: 'Stripe',
    shortBadge: 'RAID0',
    tag: 'Max Speed',
    desc: 'Splits files across drives for fastest throughput. Losing any single drive loses the pool.',
    helperHtml: '<strong>RAID 0 Stripe (Advanced):</strong> Maximizes read/write speed across drives with 100% space, but <strong>any single drive failure wipes the pool</strong>. Use only for scratch data or backed-up workloads.',
    risk: 'warn',
  },
};

const MERGE_POLICY_LABELS = {
  epmfs: 'Most Free Space (Keep Folders Together)',
  mfs: 'Most Free Space (Spread Evenly)',
  ff: 'Fill First Drive First',
};

const TERM_COMMANDS = [
  'help', 'clear', 'neofetch', 'uname', 'uptime', 'hostname', 'date',
  'free', 'df', 'lsblk', 'lscpu', 'ip', 'array', 'pools', 'shares', 'services',
  'vm', 'docker', 'pwd', 'ls', 'cd', 'cat', 'mkdir', 'touch', 'rm',
];

const COMPOSE_RO_SNIPPET = `services:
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
      - /var/run/docker.sock:/var/run/docker.sock:ro`;

const state = {
  auth: { checked: false, authRequired: false, needsSetup: false, authenticated: false, username: null, previewMode: false },
  authError: null,
  authBusy: false,

  loaded: false,
  view: 'overview',
  railOpen: false,

  settings: {
    hostname: 'homelab',
    title: 'Homelab Command Center',
    showNodeStrip: 'auto',
    showNodeBadges: 'auto',
    defaultCategoryOrder: ['Media', 'Downloads', 'Network & Security', 'Smart Home', 'Productivity & Docs', 'Backups & Sync', 'AI & Automation', 'System'],
    backdrop: 'alpine-dusk',
    backdropOpacity: 0.90,
    brandBadge: 'dragon',
    avatar: 'cyber-owl',
    searchEngine: 'google',
    clockFormat: '24h',
    safeMode: true,
    onboardingDismissed: false,
  },
  hostInfo: { installOrigin: window.location.origin, dataDir: '', storageRoot: '', isCloudPreview: false, isDemoFallback: false, dockerCanControl: false },
  dockerAvailable: false,
  dockerCanControl: false,
  dockerDiscovery: null,
  hiddenContainers: [],
  overviewApps: [],
  hostDisks: [],
  catalog: [],
  snapshots: [],
  array: {
    status: 'started',
    storageMode: 'parity',
    mergePolicy: 'epmfs',
    mountPath: '/mnt/user',
    parityStatus: 'valid',
    parityErrors: 0,
    parityChecking: false,
    parityProgress: 0,
    moverRunning: false,
    moverProgress: 0,
    rebalancing: false,
    rebalanceProgress: 0,
  },
  mergePools: [],
  remoteShares: [],
  nodes: [],
  disks: [],
  shares: [],
  installedApps: [],
  vms: [],
  services: [],
  users: [],
  jobs: [],
  logs: [],

  metrics: null,
  breakdown: null,
  updates: null,
  checkingUpdates: false,
  overviewFilter: '',
  selectedNodeId: 'all',
  showForgotHint: false,
  showPowerResetPw: false,
  selectedIface: 'eth0',
  rxHistory: Array(24).fill(48000),
  txHistory: Array(24).fill(22000),

  dockerContainers: [],
  dockerSearch: '',
  dockerLoading: false,
  terminalMode: 'pty',
  storageTab: 'drives',
  appsTab: 'installed',
  settingsTab: 'general',
  badgeCat: 'All',
  avatarCat: 'All',
  backdropCat: 'All',
  appFilter: 'all',
  storeCategory: 'All',
  storeSearch: '',
  storeDetailId: null,
  installing: null,
  openMenuAppId: null,

  sharesTab: 'shares',
  vaultPath: '/',
  vaultScope: 'vault',
  vaultEntries: [],
  vaultView: 'grid',
  vaultSearch: '',
  vaultEditing: null,

  servicesTab: 'daemons',
  logFilter: 'all',

  termCwd: '/',
  termHistory: [],
  termHistIdx: -1,
  termLines: [
    { text: 'HomeLab OS Shell — connected to local console.', tone: 'success' },
    { text: 'Type "help" or click any quick command chip above. Safe Mode protects against accidental deletes.', tone: 'muted' },
  ],

  showNotifs: false,
  modal: null,
  cmdQuery: '',
  toast: null,
  visitedVault: false,
};

let toastTimer = null;
let pendingConfirmAction = null;
let pendingInputAction = null;
let pendingPortFix = null;

// --- Helpers ---
function fmtBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1073741824) return `${(bytes / 1048576).toFixed(1)} MB`;
  return `${(bytes / 1073741824).toFixed(1)} GB`;
}

function fmtGb(gb) {
  return gb >= 1000 ? `${(gb / 1024).toFixed(2)} TB` : `${Number(gb).toFixed(1)} GB`;
}

function fmtRate(bps) {
  if (bps < 1024) return `${bps} B/s`;
  if (bps < 1048576) return `${(bps / 1024).toFixed(1)} KB/s`;
  return `${(bps / 1048576).toFixed(2)} MB/s`;
}

function fmtUptime(sec) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function fmtTime(ts) {
  if (!ts) return 'Never';
  return new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function toast(msg) {
  state.toast = msg;
  clearTimeout(toastTimer);
  renderToast();
  toastTimer = setTimeout(() => { state.toast = null; renderToast(); }, 3400);
}

function sparkPath(values, w, h, maxVal, fill = false) {
  if (values.length < 2) return '';
  const step = w / (values.length - 1);
  const pts = values.map((v, i) => {
    const x = i * step;
    const y = h - Math.max(0, Math.min(1, v / maxVal)) * (h - 6) - 3;
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return fill ? `${pts} L${w},${h} L0,${h} Z` : pts;
}

function installCommand() {
  const origin = state.hostInfo.installOrigin || window.location.origin;
  return `curl -fsSL ${origin}/install.sh | sudo bash`;
}

function applyBackdrop() {
  const layer = document.getElementById('hl-backdrop-layer');
  const all = [...BACKDROPS, ...(state.settings.customBackdrops || [])];
  const wp = all.find((b) => b.id === state.settings.backdrop) || BACKDROPS[0];
  const hasVisual = Boolean(wp.url || wp.gradient);
  if (layer) {
    layer.style.backgroundImage = wp.url ? `url("${wp.url}")` : wp.gradient || 'none';
  }
  document.documentElement.style.setProperty('--backdrop-opacity', hasVisual ? String(state.settings.backdropOpacity ?? 0.90) : '0');
}

function arrayTotals() {
  const mainDisks = state.disks.filter((d) => d.role === 'data' || d.role === 'parity');
  const stats = computePoolStats(state.array.storageMode || 'parity', mainDisks);
  const activeCount = state.disks.filter((d) => d.spinState === 'active').length;
  return { totalGb: stats.usableGb, usedGb: stats.usedGb, rawGb: stats.rawGb, pct: stats.pct, activeCount, protection: stats.protection };
}

function computePoolStats(mode, disks = [], { previewForNewPool = false } = {}) {
  const safeDisks = Array.isArray(disks) ? disks : [];
  const rawGb = safeDisks.reduce((a, d) => a + (Number(d.totalGb) || 0), 0);
  const maxGb = safeDisks.reduce((a, d) => Math.max(a, Number(d.totalGb) || 0), 0);
  const parityDisks = safeDisks.filter((d) => d.role === 'parity');
  const dataDisks = safeDisks.filter((d) => d.role !== 'parity');
  const dataUsedGb = dataDisks.reduce((a, d) => a + (Number(d.usedGb) || 0), 0);
  const dataTotalGb = dataDisks.reduce((a, d) => a + (Number(d.totalGb) || 0), 0);

  let usableGb = rawGb;
  let usedGb = dataUsedGb;
  let protection = 'Unprotected';

  switch (mode) {
    case 'parity':
      if (previewForNewPool) {
        usableGb = safeDisks.length >= 2 ? Math.max(0, rawGb - maxGb) : 0;
        usedGb = dataUsedGb;
        protection = safeDisks.length >= 2 ? '1-Drive Parity Protected' : 'Needs 2+ Drives for Parity';
      } else if (parityDisks.length > 0) {
        usableGb = dataTotalGb;
        usedGb = dataUsedGb;
        protection = '1-Drive Parity Protected';
      } else {
        usableGb = rawGb;
        usedGb = dataUsedGb;
        protection = 'Unprotected (No Parity)';
      }
      break;
    case 'mergerfs':
      usableGb = rawGb;
      usedGb = dataUsedGb;
      protection = 'Per-Drive Isolation (100% Space)';
      break;
    case 'mirror':
      if (safeDisks.length >= 2) {
        usableGb = Math.min(Math.floor(rawGb / 2), Math.max(0, rawGb - maxGb));
        usedGb = Math.min(usableGb, Math.round(dataUsedGb / 2));
        protection = 'Survives 1 Drive Failure (2-Way Mirror)';
      } else {
        usableGb = rawGb;
        usedGb = dataUsedGb;
        protection = 'Needs 2+ Drives for Mirror';
      }
      break;
    case 'jbod':
      usableGb = rawGb;
      usedGb = dataUsedGb;
      protection = 'None (Spanned Volume)';
      break;
    case 'stripe':
      usableGb = rawGb;
      usedGb = dataUsedGb;
      protection = 'None (Max Speed — Any Loss Breaks Pool)';
      break;
    default:
      usableGb = rawGb;
      usedGb = dataUsedGb;
      break;
  }

  const clampedUsedGb = Math.min(usableGb, Math.max(0, usedGb));
  const pct = usableGb > 0 ? Math.min(100, Math.round((clampedUsedGb / usableGb) * 100)) : 0;
  return { rawGb, usableGb, usedGb: clampedUsedGb, pct, protection };
}

function getStorageModeInfo(mode) {
  return STORAGE_MODES[mode] || STORAGE_MODES.parity;
}

function openConfirmModal({ title, message, confirmLabel = 'Confirm', danger = true, requireType = '', onConfirm }) {
  pendingConfirmAction = onConfirm;
  state.modal = { type: 'confirm', title, message, confirmLabel, danger, requireType, typedError: '' };
  renderModal();
}

function openInputModal({ title, label, placeholder = '', initialValue = '', submitLabel = 'Save', onSubmit }) {
  pendingInputAction = onSubmit;
  state.modal = { type: 'input', title, label, placeholder, initialValue, submitLabel, error: '' };
  renderModal();
}

function handleAuthExpired(err) {
  if (err?.status === 401 && state.auth.authRequired) {
    state.auth.authenticated = false;
    state.auth.username = null;
    state.authError = 'Your session expired. Please sign in again.';
    renderAuthGate();
    return true;
  }
  return false;
}

// --- Data Sync ---
async function refreshState(rerender = true) {
  try {
    const data = await api.getState();
    Object.assign(state, {
      loaded: true,
      settings: { safeMode: true, onboardingDismissed: false, ...data.settings },
      array: {
        status: 'started',
        storageMode: 'parity',
        mergePolicy: 'epmfs',
        mountPath: '/mnt/user',
        parityStatus: 'valid',
        parityErrors: 0,
        parityChecking: false,
        parityProgress: 0,
        moverRunning: false,
        moverProgress: 0,
        rebalancing: false,
        rebalanceProgress: 0,
        ...(data.array || {}),
      },
      mergePools: Array.isArray(data.mergePools) ? data.mergePools : [],
      remoteShares: Array.isArray(data.remoteShares) ? data.remoteShares : [],
      hiddenContainers: Array.isArray(data.hiddenContainers) ? data.hiddenContainers : [],
      nodes: Array.isArray(data.nodes) ? data.nodes : [],
      disks: data.disks,
      shares: data.shares,
      installedApps: data.installedApps,
      overviewApps: Array.isArray(data.overviewApps) ? data.overviewApps : data.installedApps,
      vms: data.vms,
      services: data.services,
      users: data.users,
      jobs: data.jobs,
      logs: data.logs,
      catalog: data.catalog,
      snapshots: data.snapshots || [],
      dockerDiscovery: data.dockerDiscovery || null,
      dockerAvailable: Boolean(data.dockerAvailable),
      dockerCanControl: Boolean(data.dockerDiscovery?.canControl),
      dockerContainers: Array.isArray(data.dockerContainers) ? data.dockerContainers : state.dockerContainers,
      hostInfo: data.hostInfo || state.hostInfo,
    });
    if (state.selectedNodeId !== 'all' && (!shouldShowNodeStrip() || !state.nodes.some((n) => n.id === state.selectedNodeId))) {
      state.selectedNodeId = 'all';
    }
    applyBackdrop();
    if (rerender) renderAll();
  } catch (err) {
    if (!handleAuthExpired(err)) console.error('State load failed:', err);
  }
}

async function loadVault(relPath = state.vaultPath, scope = state.vaultScope) {
  try {
    const activeScope = scope === 'root' && state.settings.safeMode === false ? 'root' : 'vault';
    const res = await api.listFiles(relPath, activeScope);
    state.vaultScope = res.scope === 'root' ? 'root' : 'vault';
    state.vaultPath = res.path;
    state.vaultEntries = res.entries;
    if (state.view === 'shares') renderView();
  } catch (err) {
    if (!handleAuthExpired(err)) toast(err.message);
  }
}

const RING_CIRC = 2 * Math.PI * 32;

function ringColor(pct, base = '#0EA5E9') {
  const v = Number(pct) || 0;
  if (v >= 85) return '#EF4444';
  if (v >= 70) return '#F59E0B';
  return base;
}

function setRing(id, pct, baseColor = '#0EA5E9') {
  const el = document.getElementById(id);
  if (!el) return;
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  el.style.strokeDashoffset = String(RING_CIRC * (1 - clamped / 100));
  el.style.stroke = ringColor(clamped, baseColor);
}

function applyAppsDensity(tileCount) {
  const grids = document.querySelectorAll('#overview-apps-groups .density-grid');
  if (!grids.length) return;
  const vw = window.innerWidth || 1440;
  const scale = vw >= 3000 ? 1.15 : vw >= 2200 ? 1.06 : 1.0;
  const base = tileCount <= 8 ? 162 : tileCount <= 16 ? 150 : 140;
  const val = `${Math.round(base * scale)}px`;
  grids.forEach((g) => g.style.setProperty('--tile-min', val));
}

async function loadBreakdown() {
  if (state.auth.authRequired && !state.auth.authenticated) return;
  try {
    state.breakdown = await api.getBreakdown();
    updateBreakdowns();
  } catch {
    // Ignore transient breakdown errors
  }
}

async function loadUpdates(force = false) {
  if (state.auth.authRequired && !state.auth.authenticated) return;
  try {
    state.updates = await api.getUpdates(force);
    renderTopbar();
    if (state.view === 'settings') renderView();
  } catch {
    // Ignore transient update check errors
  }
}

async function loadDockerContainers(force = false) {
  if (state.auth.authRequired && !state.auth.authenticated) return;
  state.dockerLoading = true;
  if (state.view === 'apps' && state.appsTab === 'docker') renderView();
  try {
    const res = await api.getDiscoveredApps(force);
    state.dockerAvailable = res.mode === 'live';
    state.dockerCanControl = Boolean(res.canControl);
    state.dockerDiscovery = {
      mode: res.mode,
      reason: res.reason,
      socketPath: res.socketPath,
      socketAvailable: Boolean(res.socketAvailable),
      readOnly: Boolean(res.readOnly),
      canControl: Boolean(res.canControl),
      discoveredCount: Number(res.discoveredCount) || 0,
      visibleDiscoveredCount: Number(res.visibleDiscoveredCount) || 0,
      hiddenCount: Number(res.hiddenCount) || 0,
    };
    if (Array.isArray(res.apps)) state.overviewApps = res.apps;
    state.dockerContainers = Array.isArray(res.containers) ? res.containers : [];
  } catch {
    state.dockerContainers = [];
  } finally {
    state.dockerLoading = false;
    if (state.view === 'apps' || state.view === 'overview') renderView();
  }
}

function updateBreakdowns() {
  const bd = state.breakdown;
  const cpuBox = document.getElementById('kpi-cpu-breakdown');
  if (cpuBox && bd) {
    const dock = (bd.topDockerCpu || []).map((c) => `<div class="kpi-break-row"><span class="kpi-break-name">${escapeHtml(c.name)}</span><span class="kpi-break-val">${c.cpu}%</span></div>`).join('');
    const procs = (bd.topCpuProcs || []).map((p) => `<div class="kpi-break-row"><span class="kpi-break-name">${escapeHtml(p.name)}</span><span class="kpi-break-val">${p.cpu}%</span></div>`).join('');
    cpuBox.innerHTML = `<div class="kpi-break-head">Top Containers</div>${dock || '<div class="card-meta">None running</div>'}<div class="kpi-break-head">Top Processes</div>${procs || '<div class="card-meta">Unavailable</div>'}`;
  }
  const memBox = document.getElementById('kpi-mem-breakdown');
  if (memBox && bd) {
    const dock = (bd.topDockerMem || []).map((c) => `<div class="kpi-break-row"><span class="kpi-break-name">${escapeHtml(c.name)}</span><span class="kpi-break-val">${escapeHtml(c.memUsed)}</span></div>`).join('');
    const procs = (bd.topMemProcs || []).map((p) => `<div class="kpi-break-row"><span class="kpi-break-name">${escapeHtml(p.name)}</span><span class="kpi-break-val">${p.rssMb} MB</span></div>`).join('');
    memBox.innerHTML = `<div class="kpi-break-head">Top Containers</div>${dock || '<div class="card-meta">None running</div>'}<div class="kpi-break-head">Top Processes</div>${procs || '<div class="card-meta">Unavailable</div>'}`;
  }
}

async function pollMetrics() {
  if (state.auth.authRequired && !state.auth.authenticated) return;
  try {
    const data = await api.getMetrics();
    state.metrics = data;
    const names = Object.keys(data.network || {});
    const iface = names.includes(state.selectedIface) ? state.selectedIface : names[0];
    if (iface && data.network[iface]) {
      state.rxHistory = [...state.rxHistory.slice(-23), data.network[iface].rxBps];
      state.txHistory = [...state.txHistory.slice(-23), data.network[iface].txBps];
    }
    updateLiveTelemetry();
  } catch {
    // Ignore transient poll errors
  }
}

// --- Surgical Live Updates ---
function updateClock() {
  const el = document.getElementById('live-clock');
  if (!el) return;
  el.textContent = new Date().toLocaleTimeString([], {
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: state.settings.clockFormat === '12h',
  });
}

function updateLiveTelemetry() {
  const m = state.metrics;
  if (!m) return;
  const cpuPct = Math.round(m.cpuPercent);
  const cpuVal = document.getElementById('kpi-cpu-val');
  if (cpuVal) cpuVal.textContent = `${cpuPct}%`;
  setRing('kpi-cpu-ring', m.cpuPercent, '#0EA5E9');
  const cpuBar = document.getElementById('kpi-cpu-bar');
  if (cpuBar) {
    cpuBar.style.width = `${Math.min(100, Math.max(2, cpuPct))}%`;
    cpuBar.style.background = cpuPct > 85 ? 'var(--amber)' : 'var(--sky)';
  }
  const railCpuBar = document.getElementById('rail-cpu-bar');
  if (railCpuBar) {
    railCpuBar.style.width = `${Math.min(100, Math.max(2, cpuPct))}%`;
    railCpuBar.style.background = cpuPct > 85 ? 'var(--amber)' : 'var(--sky)';
  }
  const railCpuVal = document.getElementById('rail-cpu-val');
  if (railCpuVal) railCpuVal.textContent = `${cpuPct}%`;

  const cpuLoad = document.getElementById('kpi-cpu-load');
  if (cpuLoad) cpuLoad.textContent = `Load ${m.loadAvg[0].toFixed(2)}`;
  const cpuSub = document.getElementById('kpi-cpu-sub');
  if (cpuSub) cpuSub.textContent = `${m.cpuCores} cores · ${m.cpuTempC}°C`;
  const coresBox = document.getElementById('kpi-core-bars');
  if (coresBox) {
    coresBox.innerHTML = (m.perCore || [])
      .map((v) => `<div class="core-bar-track" title="${v}%"><div class="core-bar-fill" style="height:${Math.max(6, v)}%;background:${v > 80 ? 'var(--amber)' : 'var(--sky)'}"></div></div>`)
      .join('');
  }

  const memPct = Math.round(m.memory.percent);
  const memVal = document.getElementById('kpi-mem-val');
  if (memVal) memVal.textContent = `${memPct}%`;
  setRing('kpi-mem-ring', m.memory.percent, '#10B981');
  const memBar = document.getElementById('kpi-mem-bar');
  if (memBar) {
    memBar.style.width = `${Math.min(100, Math.max(2, memPct))}%`;
    memBar.style.background = ringColor(memPct, '#10B981');
  }
  const railMemBar = document.getElementById('rail-mem-bar');
  if (railMemBar) {
    railMemBar.style.width = `${Math.min(100, Math.max(2, memPct))}%`;
    railMemBar.style.background = ringColor(memPct, '#10B981');
  }
  const railMemVal = document.getElementById('rail-mem-val');
  if (railMemVal) railMemVal.textContent = `${memPct}%`;

  const memBig = document.getElementById('kpi-mem-big');
  if (memBig) memBig.textContent = `${fmtBytes(m.memory.usedBytes)} used`;
  const memSub = document.getElementById('kpi-mem-sub');
  if (memSub) memSub.textContent = `${fmtBytes(m.memory.freeBytes)} free / ${fmtBytes(m.memory.totalBytes)}`;

  const names = Object.keys(m.network || {});
  const iface = names.includes(state.selectedIface) ? state.selectedIface : names[0] || 'eth0';
  const info = m.network[iface] || { rxBps: 0, txBps: 0, rxGb: 0, txGb: 0 };
  const totalBps = (Number(info.rxBps) || 0) + (Number(info.txBps) || 0);
  const netPct = totalBps <= 0 ? 0 : Math.min(100, Math.max(6, Math.round((Math.log10(totalBps + 1) / 8) * 100)));
  const netRingVal = document.getElementById('kpi-net-ring-val');
  if (netRingVal) netRingVal.textContent = `${names.length} UP`;
  setRing('kpi-net-ring', netPct, '#0EA5E9');
  const netRx = document.getElementById('kpi-net-rx');
  if (netRx) netRx.textContent = `↓ ${fmtRate(info.rxBps)}`;
  const netTx = document.getElementById('kpi-net-tx');
  if (netTx) netTx.textContent = `↑ ${fmtRate(info.txBps)}`;
  const railNetVal = document.getElementById('rail-net-val');
  if (railNetVal) railNetVal.textContent = `↓${fmtRate(info.rxBps)} ↑${fmtRate(info.txBps)}`;
  const netPill = document.getElementById('kpi-net-ts');
  if (netPill) {
    netPill.textContent = m.tailscaleIp ? `TS ${m.tailscaleIp}` : `${names.length} iface`;
  }
  const netSpark = document.getElementById('kpi-net-spark');
  if (netSpark) {
    const maxV = Math.max(80000, ...state.rxHistory, ...state.txHistory);
    netSpark.innerHTML = `
      <path d="${sparkPath(state.rxHistory, 220, 32, maxV, true)}" fill="rgba(14,165,233,0.16)" />
      <path d="${sparkPath(state.rxHistory, 220, 32, maxV)}" fill="none" stroke="var(--sky)" stroke-width="1.8" />
      <path d="${sparkPath(state.txHistory, 220, 32, maxV)}" fill="none" stroke="var(--emerald)" stroke-width="1.4" stroke-dasharray="3 2" />`;
  }
  const netBreak = document.getElementById('kpi-net-breakdown');
  if (netBreak) {
    const rows = names.map((n) => {
      const it = m.network[n];
      return `<div class="kpi-break-row"><span class="kpi-break-name">${escapeHtml(n)}${it.ipv4 ? ` (${escapeHtml(it.ipv4)})` : ''}</span><span class="kpi-break-val">↓${it.rxGb ?? 0}G ↑${it.txGb ?? 0}G</span></div>`;
    }).join('');
    netBreak.innerHTML = `<div class="kpi-break-head">Interfaces</div>${rows || '<div class="card-meta">No interfaces</div>'}${m.tailscaleIp ? `<div class="kpi-break-head">Tailscale</div><div class="kpi-break-row"><span class="kpi-break-name">Mesh IP</span><span class="kpi-break-val">${escapeHtml(m.tailscaleIp)}</span></div>` : ''}`;
  }
  const netSel = document.getElementById('net-iface-select');
  if (netSel && document.activeElement !== netSel) {
    const curOpts = Array.from(netSel.options).map((o) => o.value).join(',');
    if (curOpts !== names.join(',')) {
      netSel.innerHTML = names.map((n) => `<option value="${escapeHtml(n)}" ${n === iface ? 'selected' : ''}>${escapeHtml(n)}</option>`).join('');
    }
  }
}

// --- Local First-Run Setup / Sign-In Gate ---
function renderAuthGate() {
  const root = document.getElementById('app');
  if (!root) return;
  const setup = state.auth.needsSetup;
  root.innerHTML = `
    <div class="auth-screen">
      <form id="${setup ? 'auth-setup-form' : 'auth-login-form'}" class="auth-card">
        <div class="auth-brand">
          ${homelabLogoSvg(46, state.settings.brandBadge)}
          <div>
            <h1 class="auth-title">${setup ? 'Welcome to HomeLab' : 'Sign in to HomeLab'}</h1>
            <p class="auth-sub">${setup ? 'Create your local admin account to protect your server.' : 'Enter your local admin username and password.'}</p>
          </div>
        </div>
        ${state.authError ? `<div class="auth-error" role="alert">${escapeHtml(state.authError)}</div>` : ''}
        <div class="form-field">
          <label class="form-label" for="auth-user">Admin Username</label>
          <input id="auth-user" class="form-input" autocomplete="username" required minlength="3" maxlength="32" value="${setup ? 'admin' : ''}" placeholder="admin" autofocus />
        </div>
        <div class="form-field">
          <label class="form-label" for="auth-pass">${setup ? 'Create Password' : 'Password'}</label>
          <div class="pw-wrap">
            <input id="auth-pass" type="password" class="form-input" autocomplete="${setup ? 'new-password' : 'current-password'}" required minlength="${setup ? '8' : '1'}" placeholder="${setup ? 'At least 8 characters' : 'Enter password'}" />
            <button type="button" class="pw-toggle" data-action="toggle-pw" data-target="auth-pass">Show</button>
          </div>
        </div>
        ${setup ? `
          <div class="form-field">
            <label class="form-label" for="auth-pass2">Confirm Password</label>
            <input id="auth-pass2" type="password" class="form-input" autocomplete="new-password" required minlength="8" placeholder="Re-enter password" />
          </div>` : ''}
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12.5px">
          <label style="display:inline-flex;align-items:center;gap:7px;color:var(--text-secondary);cursor:pointer">
            <input id="auth-remember" type="checkbox" checked />
            <span>Remember me (30 days)</span>
          </label>
          ${!setup ? `<button type="button" style="background:none;border:none;color:var(--sky-hover);font-size:12px;cursor:pointer;padding:0" data-action="toggle-forgot-hint">Forgot password?</button>` : ''}
        </div>
        ${!setup && state.showForgotHint ? `
          <div class="spec-box" style="font-size:11.5px;color:var(--text-secondary);line-height:1.45">
            Reset locally over SSH:<br />
            <span class="mono" style="color:var(--sky-hover);word-break:break-all">sudo node /opt/homelab/server.js --reset-password &amp;&amp; sudo systemctl restart homelab</span>
          </div>` : ''}
        <button type="submit" class="btn btn-primary" style="height:40px;font-size:13.5px" ${state.authBusy ? 'disabled' : ''}>
          ${state.authBusy ? 'Please wait...' : setup ? 'Create Admin Account & Start' : 'Sign In'}
        </button>
        <div class="auth-hint">
          ${setup
            ? 'Stored locally on your server only — no cloud account or internet needed. Safe Mode will start turned ON to help prevent accidental mistakes.'
            : 'Sessions stay local to this browser cookie. Safe Mode protects critical drives, pools, and services.'}
        </div>
      </form>
    </div>`;
}

// --- Shell Rendering ---
function renderAll() {
  if (!state.auth.checked) return;
  if (state.auth.authRequired && !state.auth.authenticated) {
    renderAuthGate();
    return;
  }
  const root = document.getElementById('app');
  if (!root) return;
  if (!document.getElementById('hl-shell')) {
    root.innerHTML = `
      <div id="hl-shell" class="hl-shell">
        <div id="hl-backdrop-layer" class="hl-backdrop-layer"></div>
        <div class="hl-backdrop-vignette"></div>
        <aside id="hl-rail" class="hl-rail"></aside>
        <div class="hl-main-wrap">
          <header id="hl-topbar" class="hl-topbar"></header>
          <main id="hl-content" class="hl-content"></main>
        </div>
        <div id="modal-root"></div>
        <div id="toast-root"></div>
      </div>`;
    applyBackdrop();
  }
  renderRail();
  renderTopbar();
  renderView();
  renderModal();
  renderToast();
}

function renderRail() {
  const rail = document.getElementById('hl-rail');
  if (!rail) return;
  rail.classList.toggle('open', state.railOpen);
  const runningApps = state.installedApps.filter((a) => a.status === 'running').length;
  const runningVms = state.vms.filter((v) => v.status === 'running').length;
  const onlineSvcs = state.services.filter((s) => s.status === 'running').length;
  const modeInfo = getStorageModeInfo(state.array.storageMode);

  const navItems = [
    { sec: 'Workspace' },
    { id: 'overview', label: 'Overview', icon: 'overview' },
    { id: 'apps', label: 'Apps', icon: 'apps', badge: `${runningApps}/${state.installedApps.length}` },
    { sec: 'Storage' },
    { id: 'array', label: 'Storage', icon: 'array', badge: state.array.status === 'started' ? modeInfo.shortBadge : 'OFF' },
    { id: 'shares', label: 'File Explorer', icon: 'shares', badge: String(state.shares.length) },
    { sec: 'System' },
    { id: 'vms', label: 'Virtual Machines', icon: 'vms', badge: `${runningVms}/${state.vms.length}` },
    { id: 'services', label: 'Services', icon: 'services', badge: `${onlineSvcs}/${state.services.length}` },
    { id: 'terminal', label: 'Terminal', icon: 'terminal' },
    { id: 'settings', label: 'Settings', icon: 'settings' },
  ];

  rail.innerHTML = `
    <div class="hl-brand">
      ${homelabLogoSvg(32, state.settings.brandBadge)}
      <div class="hl-brand-text">
        <span class="hl-brand-name">HomeLab</span>
        <span class="hl-brand-sub">${escapeHtml(state.settings.hostname)}.local</span>
      </div>
    </div>
    <nav class="hl-nav" aria-label="Primary Navigation">
      ${navItems.map((it) => it.sec
        ? `<div class="hl-nav-section">${it.sec}</div>`
        : `<button type="button" class="hl-nav-btn ${state.view === it.id ? 'active' : ''}" data-nav="${it.id}" title="${escapeHtml(it.label)}">
            ${navIcon(it.icon, 15)}
            <span class="hl-nav-label">${it.label}</span>
            ${it.badge ? `<span class="hl-nav-badge">${escapeHtml(it.badge)}</span>` : ''}
          </button>`).join('')}
    </nav>
    <div class="hl-rail-foot">
      ${(() => {
        const m = state.metrics;
        const cpuPct = m ? Math.round(m.cpuPercent) : 0;
        const memPct = m ? Math.round(m.memory.percent) : 0;
        const names = m ? Object.keys(m.network || {}) : [];
        const iface = names.includes(state.selectedIface) ? state.selectedIface : names[0] || 'eth0';
        const info = m?.network?.[iface] || { rxBps: 0, txBps: 0 };
        return `
          <div class="hl-rail-telemetry" aria-label="System Resources">
            <div class="hl-rail-stat">
              <span class="hl-rail-stat-label">CPU</span>
              <div class="hl-rail-stat-bar"><div id="rail-cpu-bar" class="hl-rail-stat-fill" style="width:${m ? Math.max(2, cpuPct) : 0}%;background:${cpuPct > 85 ? 'var(--amber)' : 'var(--sky)'}"></div></div>
              <span id="rail-cpu-val" class="hl-rail-stat-val">${m ? `${cpuPct}%` : '—'}</span>
            </div>
            <div class="hl-rail-stat">
              <span class="hl-rail-stat-label">RAM</span>
              <div class="hl-rail-stat-bar"><div id="rail-mem-bar" class="hl-rail-stat-fill" style="width:${m ? Math.max(2, memPct) : 0}%;background:${ringColor(memPct, '#10B981')}"></div></div>
              <span id="rail-mem-val" class="hl-rail-stat-val">${m ? `${memPct}%` : '—'}</span>
            </div>
            <div class="hl-rail-stat net">
              <span class="hl-rail-stat-label">NET</span>
              <span id="rail-net-val" class="hl-rail-stat-val">${m ? `↓${fmtRate(info.rxBps)} ↑${fmtRate(info.txBps)}` : '—'}</span>
            </div>
          </div>`;
      })()}
      <div class="hl-array-mini">
        <span style="display:inline-flex;align-items:center;gap:7px">
          <span class="dot ${state.array.status === 'started' ? (state.array.storageMode === 'parity' ? 'array' : 'ok') : 'stopped'}"></span>
          Storage ${state.array.status === 'started' ? 'Online' : 'Stopped'}
        </span>
        <span class="mono" style="color:var(--text-muted)">${state.disks.length} disks</span>
      </div>
      <div class="hl-array-mini">
        <span>${escapeHtml(modeInfo.shortName)}</span>
        <span class="mono" style="color:var(--text-muted)">${state.metrics ? fmtUptime(state.metrics.uptimeSec) : '—'}</span>
      </div>
    </div>`;
}

function renderTopbar() {
  const bar = document.getElementById('hl-topbar');
  if (!bar) return;
  const unread = state.logs.filter((l) => !l.read).length;
  const safe = state.settings.safeMode !== false;

  bar.innerHTML = `
    <div class="hl-topbar-left">
      <button type="button" class="hl-mobile-toggle" data-action="toggle-rail" aria-label="Toggle Menu">${navIcon('menu', 18)}</button>
      <button type="button" class="hl-cmd-trigger" id="cmd-palette-trigger" data-action="open-cmd">
        ${navIcon('search', 15)}
        <span>Search apps, disks, shares, VMs, or files...</span>
        <span class="hl-kbd">⌘K</span>
      </button>
    </div>
    <div class="hl-topbar-right">
      <button type="button" id="safe-mode-toggle" class="safety-btn ${safe ? 'on' : 'off'}" data-action="toggle-safe-mode" title="${safe ? 'Safe Mode protects critical drives, shares, and services from accidental deletion.' : 'Advanced Mode allows unrestricted edits and deletions.'}">
        ${navIcon('shield', 13)}
        <span class="lbl-full">${safe ? 'Safe Mode ON' : 'Advanced Mode'}</span>
      </button>
      ${state.updates?.updateAvailable ? `<button type="button" class="btn btn-sm" style="border-color:rgba(14,165,233,0.45);color:var(--sky-hover)" data-nav="settings" title="Update available">${navIcon('refresh', 13)} v${escapeHtml(state.updates.latestVersion)}</button>` : ''}
      <button type="button" class="btn btn-sm" id="install-linux-btn" data-action="open-install-modal">${navIcon('download', 13)} Install</button>
      <button type="button" class="hl-avatar-btn" data-nav="settings" title="Customize Badge, Avatar &amp; Appearance">
        ${avatarHtml(state.settings.avatar, 22, state.settings.customAvatars)}
        <span>${escapeHtml(state.auth?.username || state.settings.hostname || 'admin')}</span>
      </button>
      <div class="popover-wrap">
        <button type="button" class="icon-btn" aria-label="Notifications" data-action="toggle-notifs">
          ${navIcon('bell', 16)}
          ${unread ? '<span class="unread-dot"></span>' : ''}
        </button>
        ${state.showNotifs ? `
          <div class="popover-panel">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--border)">
              <strong style="font-size:13px">Activity Journal</strong>
              <div style="display:flex;gap:8px">
                ${unread ? '<button type="button" class="btn btn-sm" data-action="logs-read">Mark read</button>' : ''}
                <button type="button" class="btn btn-sm" data-action="open-logs-tab">All</button>
              </div>
            </div>
            ${state.logs.length === 0 ? '<div style="font-size:12.5px;color:var(--text-muted);text-align:center;padding:12px">No events yet.</div>'
              : state.logs.slice(0, 12).map((l) => `
                <div class="log-row ${l.read ? '' : 'unread'}">
                  <div style="display:flex;align-items:center;gap:6px;margin-bottom:2px">
                    <span class="dot ${escapeHtml(l.severity === 'success' ? 'ok' : l.severity === 'warning' ? 'warning' : l.severity === 'error' ? 'error' : 'running')}"></span>
                    <span class="mono" style="font-size:10.5px;color:var(--text-muted)">${escapeHtml(l.unit)} · ${fmtTime(l.timestamp)}</span>
                  </div>
                  <div>${escapeHtml(l.message)}</div>
                </div>`).join('')}
          </div>` : ''}
      </div>
      ${state.auth.authRequired && state.auth.authenticated ? `<span class="user-chip">${escapeHtml(state.auth.username || 'admin')}</span>` : ''}
      <button type="button" class="icon-btn term-quick" data-nav="terminal" title="Open System Terminal" aria-label="Open System Terminal">&gt;_</button>
      <button type="button" class="icon-btn" data-action="open-power-modal" title="Session, Password &amp; Power" aria-label="Session and Power">${navIcon('power', 16)}</button>
      <span id="live-clock" class="hl-clock-pill">--:--:--</span>
    </div>`;
  updateClock();
}

function renderToast() {
  const el = document.getElementById('toast-root');
  if (!el) return;
  el.innerHTML = state.toast ? `<div class="toast" role="status"><span class="dot ok"></span><span>${escapeHtml(state.toast)}</span></div>` : '';
}

// --- Views ---
function renderView() {
  const el = document.getElementById('hl-content');
  if (!el) return;
  switch (state.view) {
    case 'overview':
      el.innerHTML = overviewHtml();
      updateLiveTelemetry();
      updateBreakdowns();
      applyAppsDensity(state.installedApps.length + getOverviewHostContainers().length + 3);
      break;
    case 'apps': el.innerHTML = appsViewHtml(); break;
    case 'array': el.innerHTML = arrayViewHtml(); break;
    case 'shares': el.innerHTML = sharesViewHtml(); break;
    case 'vms': el.innerHTML = vmsViewHtml(); break;
    case 'services': el.innerHTML = servicesViewHtml(); break;
    case 'terminal':
      el.innerHTML = terminalViewHtml();
      const surf = document.getElementById('term-surface');
      if (surf) surf.scrollTop = surf.scrollHeight;
      break;
    case 'settings': el.innerHTML = settingsViewHtml(); break;
    default: el.innerHTML = overviewHtml();
  }
}

function isMultiNode() {
  return (state.nodes || []).length > 1;
}

function shouldShowNodeStrip() {
  const mode = state.settings.showNodeStrip || 'auto';
  if (mode === 'never') return false;
  if (mode === 'always') return (state.nodes || []).length > 0;
  return (state.nodes || []).length > 1;
}

function shouldShowNodeBadges() {
  const mode = state.settings.showNodeBadges || 'auto';
  if (mode === 'never') return false;
  if (mode === 'always') return (state.nodes || []).length > 0;
  return (state.nodes || []).length > 1;
}

function getLocalNode() {
  return (state.nodes || []).find((n) => n.isLocal) || (state.nodes || [])[0] || null;
}

function getNodeById(nodeId) {
  if (!nodeId) return getLocalNode();
  return (state.nodes || []).find((n) => n.id === nodeId) || getLocalNode();
}

function getAppLaunchUrl(port, webUiPath = '/', nodeId = null) {
  const p = Number(port);
  if (!Number.isInteger(p) || p < 1 || p > 65535) return '';
  const node = nodeId ? getNodeById(nodeId) : null;
  const host = (node && !node.isLocal && node.ip)
    ? String(node.ip).trim()
    : (window.location.hostname || `${state.settings.hostname}.local`);
  const rawPath = String(webUiPath || '/').trim();
  const safePath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  return `http://${host}:${p}${safePath}`;
}

function getAppCardUrl(app) {
  if (state.hostInfo.isCloudPreview || app.status !== 'running') return '';
  if (app.url && /^https?:\/\/[^\s]+$/i.test(String(app.url).trim())) {
    return String(app.url).trim();
  }
  return getAppLaunchUrl(app.hostPort, app.webUiPath, app.nodeId);
}

function exportClientConfigJson() {
  const s = state.settings || {};
  const payload = {
    settings: {
      title: s.title || 'Homelab Command Center',
      showNodeStrip: s.showNodeStrip || 'auto',
      showNodeBadges: s.showNodeBadges || 'auto',
      defaultCategoryOrder: Array.isArray(s.defaultCategoryOrder) && s.defaultCategoryOrder.length
        ? s.defaultCategoryOrder
        : ['Media', 'Downloads', 'Network & Security', 'Smart Home', 'AI & Automation', 'System'],
    },
    hiddenContainers: Array.isArray(state.hiddenContainers) ? state.hiddenContainers : [],
    nodes: (state.nodes || []).map((n) => ({
      id: n.id,
      name: n.name,
      subtitle: n.subtitle || n.hardware || '',
      ip: n.ip || '',
      role: n.role || '',
      healthUrl: n.healthUrl || '',
    })),
    apps: (state.installedApps || []).map((a) => {
      const entry = {
        id: a.id,
        name: a.name,
        url: a.url || '',
        port: Number(a.hostPort) || 80,
        category: a.category || 'Other',
        nodeId: a.nodeId || '',
        icon: a.iconKey || 'container',
        description: a.description || '',
      };
      if (a.containerName) entry.containerName = a.containerName;
      if (a.hidden) entry.hidden = true;
      return entry;
    }),
  };
  return JSON.stringify(payload, null, 2);
}

function matchCatalogStyle(name, image) {
  const hay = `${name || ''} ${image || ''}`.toLowerCase();
  const match = (state.catalog || []).find((c) => {
    const keys = [c.id, c.name, c.iconKey, (c.image || '').split('/').pop()].filter(Boolean);
    return keys.some((k) => k.length >= 3 && hay.includes(String(k).toLowerCase()));
  });
  return match
    ? { iconKey: match.iconKey, accentColor: match.accentColor, category: match.category || 'Containers' }
    : { iconKey: 'docker', accentColor: '#0EA5E9', category: 'Containers' };
}

function getOverviewHostContainers() {
  return [];
}

function hostDockerCardHtml(c) {
  const running = c.state === 'running';
  const { iconKey, accentColor } = matchCatalogStyle(c.name, c.image);
  const localNode = getLocalNode();
  const launchUrl = running && !state.hostInfo.isCloudPreview && c.webPort ? getAppLaunchUrl(c.webPort, '/', localNode?.id) : '';
  const label = c.displayName || c.name.replace(/^[0-9a-f]{12}_/, '');
  const sub = shouldShowNodeBadges() && localNode
    ? `<span class="tile-node-badge">${escapeHtml(localNode.name)}</span> · :${c.webPort}`
    : `:${c.webPort} · Docker`;
  const inner = `
    ${appIconHtml(iconKey, accentColor, 28)}
    <div style="min-width:0">
      <div class="app-name"><span class="dot ${running ? 'running' : 'stopped'}"></span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(label)}</span></div>
      <div class="app-sub">${sub}</div>
    </div>`;
  return `
    <div class="app-card ${running ? '' : 'stopped'}">
      <div class="app-card-top">
        ${launchUrl
          ? `<a class="app-card-open" href="${escapeHtml(launchUrl)}" target="_blank" rel="noopener noreferrer" title="Open ${escapeHtml(label)} (${escapeHtml(launchUrl)})">${inner}</a>`
          : `<button type="button" class="app-card-open" data-nav="apps" data-tab="docker" title="Manage ${escapeHtml(label)} in Host Docker">${inner}</button>`}
        <button type="button" class="icon-btn-flat" aria-label="Manage ${escapeHtml(label)} in Host Docker" title="Manage in Host Docker" data-nav="apps" data-tab="docker">${navIcon('dots', 14)}</button>
      </div>
      <div class="app-sub">${escapeHtml(c.image)}</div>
    </div>`;
}

function clusterNodesStripHtml() {
  if (!shouldShowNodeStrip()) {
    const modeInfo = getStorageModeInfo(state.array.storageMode);
    const healthyDisks = state.disks.filter((d) => d.smart?.status === 'PASSED').length;
    const activeVms = state.vms.filter((v) => v.status === 'running').length;
    const onlineSvcs = state.services.filter((s) => s.status === 'running').length;
    return `
      <section class="card cc-nodes-tile">
        <div class="cc-section-head">
          <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap">
            <h2 class="card-title" style="font-size:13.5px">Host &amp; Storage</h2>
            <span class="pill ${state.array.status === 'started' ? 'ok' : 'warn'}">${escapeHtml(modeInfo.shortName)}</span>
          </div>
          <button type="button" class="btn btn-sm" data-nav="array">Manage Storage →</button>
        </div>
        <div class="sysres-grid">
          <div class="sysres-cell">
            <div class="sysres-cell-head"><span class="sysres-cell-label">Drives</span><span class="sysres-cell-val">${healthyDisks}/${state.disks.length}</span></div>
            <div class="sysres-cell-sub">${state.array.status === 'started' ? 'Storage Online' : 'Storage Stopped'}</div>
          </div>
          <div class="sysres-cell">
            <div class="sysres-cell-head"><span class="sysres-cell-label">File Explorer</span><span class="sysres-cell-val">${state.shares.length}</span></div>
            <div class="sysres-cell-sub">File Explorer &amp; Shared Folders</div>
          </div>
          <div class="sysres-cell">
            <div class="sysres-cell-head"><span class="sysres-cell-label">Virtual Machines</span><span class="sysres-cell-val">${activeVms}/${state.vms.length}</span></div>
            <div class="sysres-cell-sub">Active VMs</div>
          </div>
          <div class="sysres-cell">
            <div class="sysres-cell-head"><span class="sysres-cell-label">Services</span><span class="sysres-cell-val">${onlineSvcs}/${state.services.length}</span></div>
            <div class="sysres-cell-sub">Core system daemons</div>
          </div>
        </div>
      </section>`;
  }
  const nodes = state.nodes || [];
  const onlineCount = nodes.filter((n) => n.status !== 'offline').length;
  const hasHealthUrl = nodes.some((n) => Boolean(n.healthUrl));
  const launcherApps = Array.isArray(state.overviewApps) && state.overviewApps.length ? state.overviewApps : state.installedApps;
  const countByNode = new Map();
  for (const n of nodes) countByNode.set(n.id, 0);
  for (const a of launcherApps) {
    const nid = getNodeById(a.nodeId)?.id;
    if (nid) countByNode.set(nid, (countByNode.get(nid) || 0) + 1);
  }

  return `
    <section class="card cc-nodes-tile">
      <div class="cc-section-head">
        <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap">
          <h2 class="card-title" style="font-size:13.5px">Cluster Nodes</h2>
          <span class="card-meta">${onlineCount}/${nodes.length} online</span>
        </div>
        <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
          ${state.selectedNodeId !== 'all'
            ? `<button type="button" class="node-filter-chip" data-action="select-node" data-id="all">All Nodes ×</button>`
            : `<span class="pill sky">All Nodes</span>`}
          ${hasHealthUrl ? `<button type="button" class="btn btn-sm" data-action="probe-nodes" title="Probe node health URLs">${navIcon('refresh', 12)} Check Health</button>` : ''}
          <button type="button" class="btn btn-sm" data-action="open-add-node">${navIcon('plus', 12)} Add Node</button>
        </div>
      </div>
      <div class="nodes-strip">
        ${nodes.map((n) => {
          const online = n.status !== 'offline';
          const count = countByNode.get(n.id) || 0;
          const active = state.selectedNodeId === n.id;
          return `
            <button type="button" class="node-card ${active ? 'active' : ''} ${online ? '' : 'offline'}" data-action="select-node" data-id="${escapeHtml(n.id)}" aria-pressed="${active ? 'true' : 'false'}" title="Filter App Launcher to ${escapeHtml(n.name)}">
              <div class="node-card-top">
                <span class="node-card-name"><span class="dot ${online ? 'running' : 'stopped'}"></span><span>${escapeHtml(n.name)}</span></span>
                <span class="node-count-pill">${count} ${count === 1 ? 'app' : 'apps'}</span>
              </div>
              <div class="node-card-hw">${escapeHtml(n.subtitle || n.hardware || 'Linux Host')}</div>
              <div class="node-card-foot">
                <span>${escapeHtml(n.ip || 'DHCP')}</span>
                <span>${escapeHtml(n.role || `${n.hostname || 'node'}.local`)}</span>
              </div>
            </button>`;
        }).join('')}
      </div>
    </section>`;
}

const CATEGORY_ORDER = [
  'Media',
  'Downloads',
  'Network & Security',
  'Smart Home',
  'Productivity & Docs',
  'Backups & Sync',
  'AI & Automation',
  'System',
  'Uncategorized',
  'Media Automation',
  'Network',
  'Cloud',
  'AI',
  'Security',
  'Monitoring',
  'Dev Tools',
  'Productivity',
  'Containers',
  'Custom',
  'Other',
];

function getLauncherApps() {
  return Array.isArray(state.overviewApps) ? state.overviewApps : state.installedApps;
}

function overviewAppsGridHtml() {
  const q = state.overviewFilter.trim().toLowerCase();
  const activeNodeId = shouldShowNodeStrip() ? state.selectedNodeId : 'all';
  const sourceApps = getLauncherApps();
  const filteredApps = sourceApps.filter((a) => {
    const node = getNodeById(a.nodeId);
    if (activeNodeId !== 'all' && node?.id !== activeNodeId) return false;
    if (!q) return true;
    return (a.name || '').toLowerCase().includes(q)
      || (a.category || '').toLowerCase().includes(q)
      || (a.description || '').toLowerCase().includes(q)
      || (a.image || '').toLowerCase().includes(q)
      || (a.containerName || '').toLowerCase().includes(q)
      || (node && (node.name.toLowerCase().includes(q) || (node.ip || '').toLowerCase().includes(q)));
  });
  const grouped = new Map();
  const pushItem = (catRaw, html) => {
    const cat = String(catRaw || 'Uncategorized').trim() || 'Uncategorized';
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat).push(html);
  };
  for (const app of filteredApps) {
    pushItem(app.category, appCardHtml(app));
  }

  const prefOrder = Array.isArray(state.settings.defaultCategoryOrder) && state.settings.defaultCategoryOrder.length
    ? state.settings.defaultCategoryOrder
    : CATEGORY_ORDER;
  const orderedCats = Array.from(grouped.keys()).sort((a, b) => {
    const ia = prefOrder.indexOf(a);
    const ib = prefOrder.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    const ja = CATEGORY_ORDER.indexOf(a);
    const jb = CATEGORY_ORDER.indexOf(b);
    if (ja !== -1 && jb !== -1) return ja - jb;
    if (ja !== -1) return -1;
    if (jb !== -1) return 1;
    return a.localeCompare(b);
  });

  const groupsHtml = orderedCats.map((cat) => {
    const cards = grouped.get(cat);
    if (!cards || cards.length === 0) return '';
    return `
      <details class="card app-cat-group" open>
        <summary class="app-cat-head">
          <span class="app-cat-title">${escapeHtml(cat)}</span>
          <span class="app-cat-count">${cards.length}</span>
          <span class="app-cat-chevron" aria-hidden="true">▾</span>
        </summary>
        <div class="app-cat-body">
          <div class="apps-grid density-grid">${cards.join('')}</div>
        </div>
      </details>`;
  }).join('');

  if (!groupsHtml) {
    const activeNode = activeNodeId !== 'all' ? getNodeById(activeNodeId) : null;
    const msg = q
      ? `No apps match “${escapeHtml(state.overviewFilter.trim())}”. <button type="button" class="btn btn-sm" data-action="open-store-search" style="margin-left:8px">Search App Store →</button>`
      : activeNode
        ? `No apps assigned to <strong>${escapeHtml(activeNode.name)}</strong> yet. <button type="button" class="node-filter-chip" data-action="select-node" data-id="all" style="margin-left:6px">All Nodes</button>`
        : 'No apps visible yet. Click <strong>Install App</strong> above to add your first app.';
    return `<div class="empty-box" style="padding:20px">${msg}</div>`;
  }
  return `<div class="app-cat-groups">${groupsHtml}</div>`;
}

function overviewHtml() {
  const launcherApps = getLauncherApps();
  const runningApps = launcherApps.filter((a) => a.status === 'running').length;
  const activeVms = state.vms.filter((v) => v.status === 'running').length;
  const onlineSvcs = state.services.filter((s) => s.status === 'running').length;
  const appsPct = launcherApps.length > 0 ? Math.min(100, Math.round((runningApps / launcherApps.length) * 100)) : 0;
  const m = state.metrics;
  const hasSnap = state.snapshots.length > 0;
  const guideDoneCount = [
    state.disks.every((d) => d.smart.status === 'PASSED'),
    launcherApps.length >= 6,
    state.visitedVault,
    hasSnap,
  ].filter(Boolean).length;
  const names = m ? Object.keys(m.network || {}) : [];
  const iface = names.includes(state.selectedIface) ? state.selectedIface : names[0] || 'eth0';
  const cpuPct = m ? Math.round(m.cpuPercent) : 0;
  const memPct = m ? Math.round(m.memory.percent) : 0;
  const disc = state.dockerDiscovery;
  const isLiveDiscovery = disc?.mode === 'live';
  const showPreviewSub = state.hostInfo.isCloudPreview || (!state.auth.authRequired && !isLiveDiscovery);
  const modeSub = isLiveDiscovery
    ? `Docker Auto-Discovery (${disc.visibleDiscoveredCount} live${disc.hiddenCount ? ` · ${disc.hiddenCount} hidden` : ''})`
    : showPreviewSub
      ? 'Interactive Preview (no login needed)'
      : 'Local-First Server';

  return `
    <div class="page-header cc-header">
      <div>
        <h1 class="page-title">${escapeHtml(state.settings.title || `${state.settings.hostname} Command Center`)}</h1>
        <p class="page-sub">${runningApps} apps running · ${activeVms} VMs active · ${state.shares.length} shared folders · ${escapeHtml(modeSub)}</p>
      </div>
      <div class="header-actions">
        ${disc?.reason === 'permission-denied' ? `<span class="pill warn" title="Mount /var/run/docker.sock readable (:ro) to enable live container discovery">Demo Fallback (docker.sock permission denied)</span>` : ''}
        <button type="button" class="btn btn-sm" data-action="save-snapshot">Save Recovery Point</button>
        <button type="button" class="btn btn-primary btn-sm" data-nav="apps" data-tab="store">${navIcon('plus', 12)} Install App</button>
      </div>
    </div>

    ${!state.settings.onboardingDismissed ? `
      <div class="cc-guide-bar">
        <div class="cc-guide-steps">
          <span style="font-size:12px;font-weight:600;color:var(--text-primary);margin-right:4px">Quick Start (${guideDoneCount}/4)</span>
          <button type="button" class="cc-guide-chip done" data-nav="array">✓ Storage Mode</button>
          <button type="button" class="cc-guide-chip ${launcherApps.length >= 6 ? 'done' : ''}" data-nav="apps" data-tab="store">${launcherApps.length >= 6 ? '✓' : '2.'} Starter Pack</button>
          <button type="button" class="cc-guide-chip ${state.visitedVault ? 'done' : ''}" data-action="browse-share" data-name="documents">${state.visitedVault ? '✓' : '3.'} File Explorer &amp; Shared Folders</button>
          <button type="button" class="cc-guide-chip ${hasSnap ? 'done' : ''}" data-action="save-snapshot">${hasSnap ? '✓' : '4.'} Recovery Point</button>
        </div>
        <button type="button" class="btn btn-sm" style="height:24px;padding:0 9px;font-size:11px" data-action="dismiss-guide">Dismiss</button>
      </div>` : ''}

    <div class="overview-top-grid">
      <section class="card sysres-card">
        <div class="cc-section-head">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <h2 class="card-title" style="font-size:13.5px">System Resources</h2>
            <span class="pill sky">Live</span>
          </div>
          <span id="kpi-net-ts" class="pill sky">${m?.tailscaleIp ? `TS ${escapeHtml(m.tailscaleIp)}` : `${names.length || 1} iface`}</span>
        </div>

        <div class="sysres-grid">
          <div class="sysres-cell">
            <div class="sysres-cell-head">
              <span class="sysres-cell-label">CPU Load</span>
              <span id="kpi-cpu-val" class="sysres-cell-val">${m ? `${cpuPct}%` : '—'}</span>
            </div>
            <div class="sysres-bar"><div id="kpi-cpu-bar" class="sysres-bar-fill" style="width:${m ? Math.max(2, cpuPct) : 0}%;background:${cpuPct > 85 ? 'var(--amber)' : 'var(--sky)'}"></div></div>
            <div class="sysres-cell-sub"><span id="kpi-cpu-load">${m ? `Load ${m.loadAvg[0].toFixed(2)}` : '—'}</span> · <span id="kpi-cpu-sub">${m ? `${m.cpuCores} cores · ${m.cpuTempC}°C` : 'sampling...'}</span></div>
          </div>

          <div class="sysres-cell">
            <div class="sysres-cell-head">
              <span class="sysres-cell-label">Memory</span>
              <span id="kpi-mem-val" class="sysres-cell-val">${m ? `${memPct}%` : '—'}</span>
            </div>
            <div class="sysres-bar"><div id="kpi-mem-bar" class="sysres-bar-fill" style="width:${m ? Math.max(2, memPct) : 0}%;background:${ringColor(memPct, '#10B981')}"></div></div>
            <div class="sysres-cell-sub"><span id="kpi-mem-big">${m ? `${fmtBytes(m.memory.usedBytes)} used` : '—'}</span> · <span id="kpi-mem-sub">${m ? `${fmtBytes(m.memory.freeBytes)} free / ${fmtBytes(m.memory.totalBytes)}` : '—'}</span></div>
          </div>

          <div id="kpi-net-area" class="sysres-cell">
            <div class="sysres-cell-head">
              <span class="sysres-cell-label">Network</span>
              <select id="net-iface-select" class="acl-select" style="height:20px;font-size:10px;padding:0 5px" aria-label="Network interface">${names.map((n) => `<option value="${escapeHtml(n)}" ${n === iface ? 'selected' : ''}>${escapeHtml(n)}</option>`).join('')}</select>
            </div>
            <div class="sysres-net-rates">
              <span id="kpi-net-rx" style="color:var(--sky);font-weight:600">↓ 0 B/s</span>
              <span id="kpi-net-tx" style="color:var(--emerald)">↑ 0 B/s</span>
            </div>
            <svg id="kpi-net-spark" width="100%" height="10" viewBox="0 0 220 32" preserveAspectRatio="none" aria-hidden="true"></svg>
          </div>

          <div class="sysres-cell">
            <div class="sysres-cell-head">
              <span class="sysres-cell-label">Apps &amp; Workloads</span>
              <span class="sysres-cell-val">${appsPct}%</span>
            </div>
            <div class="sysres-bar"><div class="sysres-bar-fill" style="width:${Math.max(2, appsPct)}%;background:var(--sky)"></div></div>
            <div class="sysres-cell-sub">${runningApps}/${launcherApps.length} apps · ${activeVms}/${state.vms.length} VMs · ${onlineSvcs}/${state.services.length} svcs</div>
          </div>
        </div>

        <details class="kpi-expand">
          <summary>Resource Breakdown</summary>
          <div class="kpi-break-body" style="margin-top:8px">
            <div id="kpi-core-bars" class="core-bars" style="margin-bottom:8px"></div>
            <div class="sysres-break-cols">
              <div>
                <div class="kpi-break-head">CPU</div>
                <div id="kpi-cpu-breakdown"><div class="card-meta">Loading containers &amp; processes...</div></div>
              </div>
              <div>
                <div class="kpi-break-head">Memory</div>
                <div id="kpi-mem-breakdown"><div class="card-meta">Loading containers &amp; processes...</div></div>
              </div>
            </div>
            <div id="kpi-net-breakdown" style="margin-top:8px"><div class="card-meta">Loading interfaces...</div></div>
          </div>
        </details>
      </section>

      ${clusterNodesStripHtml()}
    </div>

    <section>
      <div class="card-head" style="margin-bottom:8px">
        <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap">
          <h2 class="card-title" style="font-size:13.5px">App Launcher</h2>
          <input id="overview-app-filter" type="search" class="apps-filter-input" placeholder="Filter apps or search store..." value="${escapeHtml(state.overviewFilter)}" aria-label="Filter apps or search store" />
          ${shouldShowNodeStrip() && state.selectedNodeId !== 'all' ? (() => {
            const activeNode = getNodeById(state.selectedNodeId);
            return activeNode ? `<button type="button" class="node-filter-chip" data-action="select-node" data-id="all">${escapeHtml(activeNode.name)} ×</button>` : '';
          })() : ''}
          ${isLiveDiscovery ? `<span class="pill ok" title="Read-only Docker Engine auto-discovery">Docker Live${disc.readOnly ? ' (RO)' : ''}</span><button type="button" class="btn btn-sm" data-action="refresh-docker" ${state.dockerLoading ? 'disabled' : ''}>${navIcon('refresh', 12)} Refresh</button>` : ''}
        </div>
        <button type="button" class="btn btn-sm" data-nav="apps">Open App Manager →</button>
      </div>
      <div id="overview-apps-groups">${overviewAppsGridHtml()}</div>
    </section>`;
}

function appCardHtml(app) {
  const node = getNodeById(app.nodeId);
  const portLabel = Number(app.hostPort) > 0 ? `:${app.hostPort}` : '';
  const launchUrl = app.status === 'running' && !state.hostInfo.isCloudPreview
    ? (getAppCardUrl(app) || (Number(app.hostPort) > 0 ? getAppLaunchUrl(app.hostPort, app.webUiPath, app.nodeId) : ''))
    : '';
  const statusWord = app.status === 'running' ? 'Online' : 'Stopped';
  const sub = shouldShowNodeBadges() && node
    ? `<span class="tile-node-badge">${escapeHtml(node.name)}</span>${portLabel ? ` · ${portLabel}` : ''}`
    : `${portLabel ? `${portLabel} · ` : ''}${app.source === 'docker' ? 'Docker' : statusWord}`;
  const bottomText = app.description || app.dockerStatus || `${app.image || 'container'}${app.tag ? `:${app.tag}` : ''}`;
  const isPureDiscovered = app.source === 'docker';
  const isLiveDiscovered = app.source === 'docker' || app.source === 'docker+config';
  const canMutateHost = state.settings.safeMode === false && state.dockerCanControl;
  const inner = `
    ${appIconHtml(app.iconKey, app.accentColor, 28)}
    <div style="min-width:0">
      <div class="app-name"><span class="dot ${escapeHtml(app.status)}"></span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(app.name)}</span></div>
      <div class="app-sub">${sub}</div>
    </div>`;
  return `
    <div class="app-card ${app.status === 'stopped' ? 'stopped' : ''}">
      <div class="app-card-top">
        ${launchUrl
          ? `<a class="app-card-open" href="${escapeHtml(launchUrl)}" target="_blank" rel="noopener noreferrer" title="Open ${escapeHtml(app.name)} (${escapeHtml(launchUrl)})">${inner}</a>`
          : isPureDiscovered
            ? `<button type="button" class="app-card-open" data-action="docker-logs" data-name="${escapeHtml(app.containerName || app.name)}" title="View ${escapeHtml(app.name)} logs">${inner}</button>`
            : `<button type="button" class="app-card-open" data-action="open-app-drawer" data-id="${escapeHtml(app.id)}">${inner}</button>`}
        <button type="button" class="icon-btn-flat" aria-label="Actions for ${escapeHtml(app.name)}" data-action="toggle-app-menu" data-id="${escapeHtml(app.id)}">${navIcon('dots', 14)}</button>
      </div>
      <div class="app-sub">${escapeHtml(bottomText)}</div>
      ${state.openMenuAppId === app.id ? (
        isPureDiscovered ? `
        <div class="context-menu">
          ${launchUrl ? `<a href="${escapeHtml(launchUrl)}" target="_blank" rel="noopener noreferrer">Open Web UI ↗</a>` : ''}
          <button type="button" data-action="docker-logs" data-name="${escapeHtml(app.containerName || app.name)}">View Logs</button>
          <button type="button" data-action="toggle-hide-container" data-name="${escapeHtml(app.containerName || app.name)}" data-hidden="1">Hide Container</button>
          <button type="button" data-nav="apps" data-tab="docker">Manage in Host Docker</button>
        </div>`
        : `
        <div class="context-menu">
          ${launchUrl ? `<a href="${escapeHtml(launchUrl)}" target="_blank" rel="noopener noreferrer">Open Web UI ↗</a>` : ''}
          <button type="button" data-action="open-app-drawer" data-id="${escapeHtml(app.id)}">Open Info</button>
          <button type="button" data-action="edit-app" data-id="${escapeHtml(app.id)}">Settings</button>
          <button type="button" data-action="logs-app" data-id="${escapeHtml(app.id)}">View Logs</button>
          ${app.containerName ? `<button type="button" data-action="toggle-hide-container" data-name="${escapeHtml(app.containerName)}" data-hidden="1">Hide Container</button>` : ''}
          ${(!isLiveDiscovered || canMutateHost) ? `
            <button type="button" data-action="app-status" data-id="${escapeHtml(app.id)}" data-status="restarting">Restart</button>
            <button type="button" data-action="app-status" data-id="${escapeHtml(app.id)}" data-status="${app.status === 'running' ? 'stopped' : 'running'}">${app.status === 'running' ? 'Stop' : 'Start'}</button>
            <button type="button" class="danger" data-action="delete-app" data-id="${escapeHtml(app.id)}">Uninstall</button>` : ''}
        </div>`
      ) : ''}
    </div>`;
}

function appsViewHtml() {
  const categories = ['All', ...Array.from(new Set(state.catalog.map((c) => c.category)))];
  const q = state.storeSearch.trim().toLowerCase();
  const catalogFiltered = state.catalog.filter((c) => {
    if (state.storeCategory !== 'All' && c.category !== state.storeCategory) return false;
    return !q || c.name.toLowerCase().includes(q) || c.tagline.toLowerCase().includes(q) || c.category.toLowerCase().includes(q);
  });
  const detail = state.storeDetailId ? state.catalog.find((c) => c.id === state.storeDetailId) : null;
  const installedFiltered = state.installedApps.filter((a) => state.appFilter === 'all' || a.status === state.appFilter);
  const dq = state.dockerSearch.trim().toLowerCase();
  const hostFiltered = (state.dockerContainers || []).filter(
    (c) => !dq
      || c.name.toLowerCase().includes(dq)
      || (c.displayName || '').toLowerCase().includes(dq)
      || (c.category || '').toLowerCase().includes(dq)
      || (c.image || '').toLowerCase().includes(dq)
      || (c.composeProject || '').toLowerCase().includes(dq)
  );
  const hostUrlHost = window.location.hostname || state.settings.hostname;
  const canControlDocker = state.settings.safeMode === false && state.dockerCanControl;
  const discReason = state.dockerDiscovery?.reason || 'missing';

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Apps &amp; Community Store</h1>
        <p class="page-sub">${state.dockerAvailable ? `Live Docker Engine detected${canControlDocker ? ' — manage real host containers and deploy Docker Compose stacks.' : ' (read-only auto-discovery active).'}` : 'One-click apps with automatic port conflict protection.'}</p>
      </div>
      <div class="tabs-bar">
        <button type="button" class="tab-btn ${state.appsTab === 'installed' ? 'active' : ''}" data-action="apps-tab" data-tab="installed">Installed (${state.installedApps.length})</button>
        <button type="button" class="tab-btn ${state.appsTab === 'docker' ? 'active' : ''}" data-action="apps-tab" data-tab="docker">Host Docker (${state.dockerContainers.length})</button>
        <button type="button" class="tab-btn ${state.appsTab === 'store' ? 'active' : ''}" data-action="apps-tab" data-tab="store">App Store (${state.catalog.length})</button>
        <button type="button" class="tab-btn ${state.appsTab === 'custom' ? 'active' : ''}" data-action="apps-tab" data-tab="custom">Custom Compose</button>
      </div>
    </div>

    ${state.installing ? `
      <div class="card" style="border-color:rgba(14,165,233,0.4);background:rgba(14,165,233,0.08)">
        <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:8px"><span>${escapeHtml(state.installing.label)}</span><span class="mono">${state.installing.progress}%</span></div>
        <div class="progress-track"><div class="progress-fill" style="width:${state.installing.progress}%"></div></div>
      </div>` : ''}

    ${state.appsTab === 'docker' ? (
      !state.dockerAvailable ? `
        <div class="helper-banner">
          ${navIcon('apps', 16)}
          <div><strong>Demo / Preview Fallback (${escapeHtml(discReason === 'permission-denied' ? 'permission denied on docker.sock' : discReason === 'preview' ? 'hosted sandbox' : 'socket not mounted')}):</strong> <span class="mono">/var/run/docker.sock</span> is not readable in this environment, so HomeLab stays online with simulated sample apps. To enable read-only auto-discovery in Docker Compose, mount <span class="mono">/var/run/docker.sock:/var/run/docker.sock:ro</span> (see Settings → One-Line Linux Installer).</div>
        </div>`
      : `
        ${!canControlDocker ? `
          <div class="helper-banner" style="border-color:rgba(16,185,129,0.32)">
            ${navIcon('shield', 16)}
            <div><strong>${state.settings.safeMode !== false ? 'Safe Mode ON — Read-Only Discovery:' : 'Read-Only Socket Mode (:ro):'}</strong> ${state.settings.safeMode !== false ? 'Direct Docker socket controls (start, stop, restart, remove) are hidden and blocked while Safe Mode is enabled.' : 'Docker socket is mounted read-only without CLI control access.'} You can still view logs, open web UIs, and hide/unhide containers from the Command Center.</div>
          </div>` : ''}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <input id="docker-search-input" type="search" class="form-input" style="max-width:300px" placeholder="Filter host containers..." value="${escapeHtml(state.dockerSearch)}" />
          <div style="display:flex;align-items:center;gap:8px">
            <span class="pill ok">${hostFiltered.filter((c) => c.state === 'running').length}/${hostFiltered.length} running</span>
            <button type="button" class="btn btn-sm" data-action="refresh-docker" ${state.dockerLoading ? 'disabled' : ''}>${navIcon('refresh', 13)} ${state.dockerLoading ? 'Refreshing...' : 'Refresh'}</button>
          </div>
        </div>
        <section class="card">
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>Container</th><th>Image</th><th>Status</th><th>Ports</th><th style="text-align:right">Actions</th></tr></thead>
            <tbody>
              ${hostFiltered.length === 0 ? '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:20px">No matching Docker containers found on this host.</td></tr>'
                : hostFiltered.map((c) => {
                  const running = c.state === 'running';
                  const isHidden = Boolean(c.hidden);
                  return `
                    <tr>
                      <td>
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                          <span class="dot ${running ? 'ok' : 'stopped'}"></span>
                          <strong style="font-size:13px">${escapeHtml(c.displayName || c.name)}</strong>
                          ${c.displayName && c.displayName.toLowerCase() !== c.name.toLowerCase() ? `<span class="mono" style="font-size:10.5px;color:var(--text-muted)">${escapeHtml(c.name)}</span>` : ''}
                          ${c.category ? `<span class="pill sky">${escapeHtml(c.category)}</span>` : ''}
                          ${isHidden ? `<span class="pill warn">Hidden</span>` : ''}
                          ${c.composeProject ? `<span class="pill">${escapeHtml(c.composeProject)}</span>` : ''}
                        </div>
                      </td>
                      <td class="mono" style="font-size:11.5px;color:var(--text-secondary)">${escapeHtml(c.image)}</td>
                      <td><span class="pill ${running ? 'ok' : 'warn'}">${escapeHtml(c.status || c.state)}</span></td>
                      <td class="mono" style="font-size:11.5px;color:var(--text-muted)">
                        ${c.webPort ? `<a class="btn btn-sm" style="padding:3px 8px;font-size:11px" href="http://${escapeHtml(hostUrlHost)}:${c.webPort}" target="_blank" rel="noopener noreferrer">Open :${c.webPort} ↗</a>` : escapeHtml(c.ports || '—')}
                      </td>
                      <td style="text-align:right">
                        <div style="display:inline-flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
                          <button type="button" class="btn btn-sm" data-action="docker-logs" data-name="${escapeHtml(c.name)}">Logs</button>
                          <button type="button" class="btn btn-sm" data-action="toggle-hide-container" data-name="${escapeHtml(c.name)}" data-hidden="${isHidden ? '0' : '1'}">${isHidden ? 'Unhide' : 'Hide'}</button>
                          ${canControlDocker ? `
                            <button type="button" class="btn btn-sm" data-action="docker-action" data-name="${escapeHtml(c.name)}" data-cmd="${running ? 'stop' : 'start'}">${running ? 'Stop' : 'Start'}</button>
                            <button type="button" class="btn btn-sm" data-action="docker-action" data-name="${escapeHtml(c.name)}" data-cmd="restart">Restart</button>
                            <button type="button" class="btn btn-danger btn-sm" data-action="docker-remove" data-name="${escapeHtml(c.name)}">${navIcon('trash', 13)}</button>` : ''}
                        </div>
                      </td>
                    </tr>`;
                }).join('')}
            </tbody>
          </table></div>
        </section>`
    ) : state.appsTab === 'installed' ? `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <div class="tabs-bar">
          ${['all', 'running', 'stopped'].map((k) => `<button type="button" class="tab-btn ${state.appFilter === k ? 'active' : ''}" data-action="app-filter" data-filter="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-action="apps-tab" data-tab="store">${navIcon('plus', 14)} Browse Store</button>
      </div>
      <div class="apps-grid">${installedFiltered.length ? installedFiltered.map(appCardHtml).join('') : '<div class="empty-box" style="grid-column:1/-1">No apps match this filter.</div>'}</div>`
    : state.appsTab === 'store' ? (
      detail ? `
        <div class="card">
          <button type="button" class="btn btn-sm" style="margin-bottom:16px" data-action="store-back">← Back to Store</button>
          <div style="display:flex;gap:18px;align-items:flex-start;flex-wrap:wrap">
            ${appIconHtml(detail.iconKey, detail.accentColor, 64)}
            <div style="flex:1;min-width:220px">
              <h2 style="margin:0 0 4px;font-family:var(--font-display)">${escapeHtml(detail.name)}</h2>
              <div class="card-meta" style="margin-bottom:10px">${escapeHtml(detail.developer)} · v${escapeHtml(detail.version)} · ${escapeHtml(detail.category)}</div>
              <p style="margin:0 0 14px;color:var(--text-secondary);font-size:14px;line-height:1.55">${escapeHtml(detail.description)}</p>
              <button type="button" class="btn btn-primary" data-action="install-catalog" data-id="${escapeHtml(detail.id)}">${navIcon('plus', 14)} Deploy ${escapeHtml(detail.name)}</button>
            </div>
          </div>
          <div class="vm-specs" style="margin-top:20px">
            <div class="spec-box"><div class="spec-label">Default Port</div><div class="spec-val">:${detail.defaultPort}</div></div>
            <div class="spec-box"><div class="spec-label">Memory</div><div class="spec-val">${detail.memoryMb} MB</div></div>
            <div class="spec-box"><div class="spec-label">Image</div><div class="spec-val" style="font-size:11.5px">${escapeHtml(detail.image)}</div></div>
          </div>
        </div>`
      : `
        ${!q && state.storeCategory === 'All' ? `
          <section>
            <div class="card-head" style="margin-bottom:10px"><h2 class="card-title">1-Click Starter Packs</h2><span class="card-meta">Automatically avoids port conflicts</span></div>
            <div class="packs-grid">
              ${STARTER_PACKS.map((pk) => `
                <div class="pack-card">
                  <div class="pack-title">${escapeHtml(pk.name)}</div>
                  <div class="pack-desc">${escapeHtml(pk.desc)}</div>
                  <div class="pack-apps">${pk.appIds.map((aid) => `<span class="pill sky">${escapeHtml(aid)}</span>`).join('')}</div>
                  <button type="button" class="btn btn-primary btn-sm" style="margin-top:auto" data-action="install-pack" data-pack="${pk.id}">Install Pack</button>
                </div>`).join('')}
            </div>
          </section>` : ''}
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <input id="store-search-input" type="search" class="form-input" style="max-width:300px" placeholder="Search ${state.catalog.length} apps..." value="${escapeHtml(state.storeSearch)}" />
          <div class="tabs-bar">${categories.map((cat) => `<button type="button" class="tab-btn ${state.storeCategory === cat ? 'active' : ''}" data-action="store-cat" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`).join('')}</div>
        </div>
        <div class="apps-grid">${catalogFiltered.map((c) => `
          <div class="app-card">
            <div class="app-card-top" style="align-items:center">
              ${appIconHtml(c.iconKey, c.accentColor, 28)}
              <div style="min-width:0"><div class="app-name">${escapeHtml(c.name)}</div><div class="app-sub">${escapeHtml(c.category)} · :${c.defaultPort}</div></div>
            </div>
            <div class="app-desc">${escapeHtml(c.tagline)}</div>
            <div class="app-foot">
              <button type="button" class="btn btn-sm" data-action="store-detail" data-id="${escapeHtml(c.id)}">Details</button>
              <button type="button" class="btn btn-primary btn-sm" data-action="install-catalog" data-id="${escapeHtml(c.id)}">Install</button>
            </div>
          </div>`).join('')}</div>`
    ) : `
      <form id="custom-compose-form" class="card">
        <div class="card-head">
          <h2 class="card-title">Deploy Custom App</h2>
          <button type="button" class="btn btn-sm" data-action="fill-sample-compose">Load Sample YAML</button>
        </div>
        <div class="form-grid">
          <div class="form-field"><label class="form-label" for="c-name">App Name</label><input id="c-name" class="form-input" value="My Service" /></div>
          <div class="form-field"><label class="form-label" for="c-image">Image</label><input id="c-image" class="form-input" value="nginx" /></div>
          <div class="form-field"><label class="form-label" for="c-tag">Version / Tag</label><input id="c-tag" class="form-input" value="alpine" /></div>
          <div class="form-field"><label class="form-label" for="c-port">Host Port</label><input id="c-port" type="number" class="form-input" value="8090" /></div>
          <div class="form-field"><label class="form-label" for="c-cport">Container Port</label><input id="c-cport" type="number" class="form-input" value="80" /></div>
          <div class="form-field"><label class="form-label" for="c-mem">Memory Limit (MB)</label><input id="c-mem" type="number" class="form-input" value="256" /></div>
          <div class="form-field full">
            <details class="advanced-details">
              <summary>Advanced: Volumes &amp; docker-compose.yml Import</summary>
              <div class="form-field" style="margin-bottom:10px"><label class="form-label" for="custom-yaml">Paste docker-compose.yml</label><textarea id="custom-yaml" class="form-textarea" placeholder="services:\n  whoami:\n    image: traefik/whoami:latest\n    ports:\n      - &quot;8099:80&quot;"></textarea></div>
              <div class="form-field"><label class="form-label" for="c-vols">Volumes (one per line)</label><textarea id="c-vols" class="form-textarea">/mnt/user/appdata/custom:/data</textarea></div>
              <button type="button" class="btn btn-sm" style="margin-top:8px" data-action="parse-custom-yaml">Parse YAML → Form</button>
            </details>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px">
          <button type="submit" class="btn btn-primary">Deploy App</button>
        </div>
      </form>`}
  `;
}

function arrayViewHtml() {
  const tab = state.storageTab === 'pools' ? 'pools' : 'drives';
  const mode = state.array.storageMode || 'parity';
  const modeInfo = getStorageModeInfo(mode);
  const arrDisks = state.disks.filter((d) => d.role === 'parity' || d.role === 'data');
  const allDisks = [...arrDisks, ...state.disks.filter((d) => d.role !== 'parity' && d.role !== 'data')];
  const stats = computePoolStats(mode, arrDisks);
  const hasParity = arrDisks.some((d) => d.role === 'parity');
  const safe = state.settings.safeMode !== false;
  const customPools = state.mergePools || [];

  const findPoolForDisk = (diskId) =>
    customPools.find((p) => Array.isArray(p.diskIds) && p.diskIds.includes(diskId));

  const roleLabels = {
    parity: 'Parity',
    data: 'Data',
    cache: 'Cache',
    pool: 'Pool',
  };

  const unifiedDiskRows = allDisks.map((d) => {
    const pct = d.role === 'parity' ? 100 : d.totalGb > 0 ? Math.min(100, Math.round((d.usedGb / d.totalGb) * 100)) : 0;
    const memberPool = findPoolForDisk(d.id);
    const mirrorProtected = safe && mode === 'mirror' && d.role === 'data' && arrDisks.length <= 2;
    const locked = (safe && d.role === 'parity') || mirrorProtected || (safe && Boolean(memberPool));
    const lockTitle = memberPool
      ? `In merged pool "${memberPool.name}" — unmerge first or turn off Safe Mode`
      : mirrorProtected
        ? 'Protected by Safe Mode (RAID 1 Mirror needs 2+ drives)'
        : 'Protected by Safe Mode';
    return `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:8px;font-weight:600;flex-wrap:wrap">
            <span class="dot ${d.spinState === 'active' ? (d.role === 'parity' ? 'array' : 'ok') : 'standby'}"></span>
            <span>${escapeHtml(d.slot)}</span>
            <span class="pill ${d.role === 'parity' || d.role === 'cache' ? 'orange' : ''}">${escapeHtml(roleLabels[d.role] || d.role)}</span>
            ${memberPool ? `<span class="pill sky">Merged: ${escapeHtml(memberPool.name)}</span>` : ''}
          </div>
        </td>
        <td><div>${escapeHtml(d.name)}</div><div class="mono" style="font-size:11px;color:var(--text-muted)">${escapeHtml(d.device)}</div></td>
        <td><span class="pill ${d.role === 'parity' || d.role === 'cache' ? 'orange' : 'sky'}">${escapeHtml(d.filesystem.toUpperCase())}</span></td>
        <td class="mono" style="color:${d.smart.tempC > 45 ? 'var(--amber)' : 'var(--text-primary)'}">${d.smart.tempC}°C</td>
        <td style="min-width:165px">
          ${d.role === 'parity' ? `<span class="mono" style="color:var(--text-muted)">Parity (${fmtGb(d.totalGb)})</span>`
            : `<div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:4px"><span class="mono">${fmtGb(d.usedGb)}</span><span class="mono" style="color:var(--text-muted)">${fmtGb(d.totalGb)}</span></div><div class="progress-track" style="height:6px"><div class="progress-fill ${d.role === 'cache' ? 'orange' : ''}" style="width:${pct}%"></div></div>`}
        </td>
        <td><button type="button" class="pill ok" style="border:none;cursor:pointer" data-action="open-smart" data-id="${escapeHtml(d.id)}">${escapeHtml(d.smart.status)}</button></td>
        <td style="text-align:right">
          <div style="display:inline-flex;gap:6px">
            <button type="button" class="btn btn-sm" data-action="disk-spin" data-id="${escapeHtml(d.id)}" data-state="${d.spinState === 'active' ? 'standby' : 'active'}">${d.spinState === 'active' ? 'Sleep' : 'Wake'}</button>
            ${locked ? `<span class="pill ok" title="${escapeHtml(lockTitle)}">${navIcon('shield', 12)} Safe</span>` : `<button type="button" class="btn btn-danger btn-sm" data-action="delete-disk" data-id="${escapeHtml(d.id)}">${navIcon('trash', 13)}</button>`}
          </div>
        </td>
      </tr>`;
  }).join('');

  const hostDiskRows = state.hostDisks.map((d) => {
    const parts = [d, ...(Array.isArray(d.children) ? d.children : [])];
    const fsList = Array.from(new Set(parts.map((p) => String(p.fstype || '').trim()).filter(Boolean)));
    const mounts = Array.from(new Set(parts.map((p) => String(p.mountpoint || '').trim()).filter(Boolean)));
    return `
      <tr>
        <td class="mono" style="font-weight:600">${escapeHtml(d.device)}</td>
        <td>${escapeHtml(d.model)}</td>
        <td>
          ${fsList.length
            ? `<div style="display:flex;gap:5px;flex-wrap:wrap">${fsList.map((fsName) => `<span class="pill sky">${escapeHtml(fsName.toUpperCase())}</span>`).join('')}</div>`
            : '<span class="card-meta">Unformatted / Raw</span>'}
        </td>
        <td class="mono">${d.sizeGb} GB</td>
        <td class="mono" style="font-size:12px;color:var(--text-secondary)">${mounts.length ? escapeHtml(mounts.join(', ')) : 'unmounted'}</td>
      </tr>`;
  }).join('');

  const bannerActionHtml = (() => {
    if (mode === 'mergerfs') {
      return `
        <select id="main-merge-policy" class="acl-select" aria-label="MergerFS placement policy">
          ${Object.entries(MERGE_POLICY_LABELS).map(([k, lbl]) => `<option value="${k}" ${state.array.mergePolicy === k ? 'selected' : ''}>${escapeHtml(lbl)}</option>`).join('')}
        </select>
        <button type="button" class="btn btn-sm" data-action="array-cmd" data-cmd="rebalance" ${state.array.rebalancing ? 'disabled' : ''}>${state.array.rebalancing ? `Rebalancing ${state.array.rebalanceProgress}%` : 'Rebalance Pool'}</button>`;
    }
    if (mode === 'parity') {
      return `
        <button type="button" class="btn btn-sm" data-action="array-cmd" data-cmd="mover" ${state.array.moverRunning ? 'disabled' : ''}>${state.array.moverRunning ? `Mover ${state.array.moverProgress}%` : 'Move Cache → Pool'}</button>
        <button type="button" class="btn btn-orange btn-sm" data-action="array-cmd" data-cmd="parity-check" ${state.array.parityChecking ? 'disabled' : ''}>${state.array.parityChecking ? `Checking ${state.array.parityProgress}%` : 'Check Parity'}</button>`;
    }
    const verifyLabel = mode === 'mirror' ? 'Scrub Mirror' : 'Verify Pool';
    return `
      <button type="button" class="btn btn-sm" data-action="array-cmd" data-cmd="mover" ${state.array.moverRunning ? 'disabled' : ''}>${state.array.moverRunning ? `Mover ${state.array.moverProgress}%` : 'Move Cache → Pool'}</button>
      <button type="button" class="btn btn-sm" data-action="array-cmd" data-cmd="rebalance" ${state.array.rebalancing ? 'disabled' : ''}>${state.array.rebalancing ? `Running ${state.array.rebalanceProgress}%` : verifyLabel}</button>`;
  })();

  const activeOp = state.array.parityChecking
    ? { label: 'Parity Synchronization Check', pct: state.array.parityProgress, color: 'orange' }
    : state.array.moverRunning
      ? { label: 'Cache Mover Operation', pct: state.array.moverProgress, color: 'orange' }
      : state.array.rebalancing
        ? { label: mode === 'mirror' ? 'RAID 1 Mirror Scrub' : 'Pool Rebalance & Verification', pct: state.array.rebalanceProgress, color: '' }
        : null;

  const activeOpCard = activeOp ? `
    <div class="card">
      <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:8px">
        <strong>${escapeHtml(activeOp.label)}</strong>
        <span class="mono">${activeOp.pct}%</span>
      </div>
      <div class="progress-track"><div class="progress-fill ${activeOp.color}" style="width:${activeOp.pct}%"></div></div>
    </div>` : '';

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Storage &amp; Drives</h1>
        <p class="page-sub">Read-only hardware monitor + safe virtual merge &amp; pool planner (never formats real disks).</p>
      </div>
      <div class="tabs-bar">
        <button type="button" class="tab-btn ${tab === 'drives' ? 'active' : ''}" data-action="storage-tab" data-tab="drives">My Drives</button>
        <button type="button" class="tab-btn ${tab === 'pools' ? 'active' : ''}" data-action="storage-tab" data-tab="pools">Merge &amp; Pools${customPools.length ? ` (${customPools.length})` : ''}</button>
      </div>
    </div>

    ${tab === 'drives' ? `
      <div class="helper-banner">
        ${navIcon('shield', 16)}
        <div><strong>Read-Only Hardware Protection:</strong> HomeLab displays your server’s real drives with their existing filesystems and <strong>never</strong> formats, wipes, or converts physical disks.</div>
      </div>

      ${state.hostDisks.length ? `
        <section class="card">
          <div class="card-head">
            <div>
              <h2 class="card-title">Your Server Drives</h2>
              <span class="card-meta">Real physical hardware detected on this host with existing formats preserved.</span>
            </div>
            <span class="pill ok">Read-Only · lsblk</span>
          </div>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>Device</th><th>Model</th><th>Format / Partitions</th><th>Size</th><th>Mount Points</th></tr></thead>
            <tbody>${hostDiskRows}</tbody>
          </table></div>
        </section>` : ''}

      <div class="array-banner mode-sky">
        <div>
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;flex-wrap:wrap">
            <span class="dot ${state.array.status === 'started' ? 'ok' : 'stopped'}" style="width:10px;height:10px"></span>
            <strong style="font-family:var(--font-display);font-size:16.5px">Primary Layout: ${escapeHtml(modeInfo.name)}</strong>
            <span class="pill ${mode === 'stripe' ? 'bad' : mode === 'jbod' ? 'warn' : 'ok'}">${escapeHtml(stats.protection)}</span>
          </div>
          <div class="mono" style="font-size:12px;color:var(--text-secondary)">
            ${fmtGb(stats.usedGb)} / ${fmtGb(stats.usableGb)} usable (${fmtGb(stats.rawGb)} raw) · ${customPools.length} custom merged ${customPools.length === 1 ? 'pool' : 'pools'}
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-action="storage-tab" data-tab="pools">Merge &amp; Pool Options →</button>
      </div>

      ${activeOpCard}

      <section class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">Virtual Drive Layout</h2>
            <span class="card-meta">${allDisks.length} drives · Safe dashboard planner (does not modify real disks).</span>
          </div>
          <div class="header-actions">
            <button type="button" class="btn btn-sm" data-action="array-cmd" data-cmd="spin-up">Wake All</button>
            <button type="button" class="btn btn-sm" data-action="array-cmd" data-cmd="spin-down">Sleep All</button>
            <button type="button" class="btn btn-primary btn-sm" data-action="open-add-disk">${navIcon('plus', 14)} Add Drive</button>
          </div>
        </div>
        <div class="table-wrap"><table class="data-table">
          <thead><tr><th>Slot / Role</th><th>Model / Device</th><th>FS</th><th>Temp</th><th>Usage</th><th>Health</th><th style="text-align:right">Actions</th></tr></thead>
          <tbody>${unifiedDiskRows}</tbody>
        </table></div>
      </section>`
    : `
      <div class="helper-banner">
        ${navIcon('shield', 16)}
        <div><strong>Safe Virtual Layout:</strong> Switching merge modes or combining pools updates HomeLab’s virtual configuration only — existing physical drive formats on your server are never modified, and a recovery point is saved automatically.</div>
      </div>

      <div class="array-banner ${mode === 'parity' ? '' : 'mode-sky'}">
        <div>
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;flex-wrap:wrap">
            <span class="dot ${state.array.status === 'started' ? 'ok' : 'stopped'}" style="width:10px;height:10px"></span>
            <strong style="font-family:var(--font-display);font-size:18px">Primary Pool ${state.array.status === 'started' ? 'Online' : 'Stopped'}</strong>
            <span class="pill ${mode === 'parity' ? 'orange' : mode === 'stripe' ? 'warn' : 'sky'}">${escapeHtml(modeInfo.name)}</span>
            <span class="pill ${mode === 'stripe' ? 'bad' : mode === 'jbod' ? 'warn' : 'ok'}">${escapeHtml(stats.protection)}</span>
          </div>
          <div class="mono" style="font-size:12px;color:var(--text-secondary)">
            ${fmtGb(stats.usedGb)} / ${fmtGb(stats.usableGb)} usable (${fmtGb(stats.rawGb)} raw) · Mount ${escapeHtml(state.array.mountPath || '/mnt/user')}${mode === 'parity' ? ` · ${state.array.parityErrors} sync errors · Last check: ${fmtTime(state.array.lastParityCheck)}` : ''}
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          ${bannerActionHtml}
          <button type="button" class="btn btn-sm ${state.array.status === 'started' ? 'btn-danger' : 'btn-primary'}" data-action="${state.array.status === 'started' ? 'confirm-stop-array' : 'array-cmd'}" data-cmd="start">${state.array.status === 'started' ? 'Stop Pool' : 'Start Pool'}</button>
        </div>
      </div>

      ${activeOpCard}

      <section class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">Primary Pool Mode (5 Options)</h2>
            <span class="card-meta">Choose how your virtual primary pool combines drives — a recovery point is saved automatically before switching.</span>
          </div>
        </div>
        <div class="mode-grid">
          ${Object.values(STORAGE_MODES).map((m) => {
            const isCurrent = m.id === mode;
            const preview = computePoolStats(m.id, arrDisks, { previewForNewPool: m.id === 'parity' && !hasParity });
            const badgeClass = isCurrent ? 'ok' : m.risk === 'warn' ? 'warn' : 'sky';
            return `
              <button type="button" class="mode-card ${isCurrent ? 'active' : ''}" ${isCurrent ? 'aria-pressed="true"' : `data-action="open-switch-mode" data-mode="${m.id}"`}>
                <div class="mode-card-head">
                  <span>${escapeHtml(m.name)}</span>
                  <span class="pill ${badgeClass}">${isCurrent ? 'Active' : escapeHtml(m.tag)}</span>
                </div>
                <span class="mode-card-desc">${escapeHtml(m.desc)}</span>
                <div class="mode-card-stat">
                  <span>${fmtGb(preview.usableGb)} usable</span>
                  <span style="color:var(--text-muted)">${escapeHtml(preview.protection)}</span>
                </div>
              </button>`;
          }).join('')}
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">Custom Merged Drive Pools</h2>
            <span class="card-meta">${customPools.length} ${customPools.length === 1 ? 'pool' : 'pools'} · Combine any 2+ virtual drives independently from the primary pool.</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-action="open-merge-modal">${navIcon('merge', 13)} Merge Drives</button>
        </div>
        ${customPools.length === 0 ? `
          <div class="empty-box">
            No custom merged pools yet. Click <strong>Merge Drives</strong> to combine two or more drives using MergerFS, Mirror, JBOD, or Stripe without changing your primary pool.
          </div>`
        : `
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>Pool / Mount</th><th>Mode</th><th>Member Drives</th><th>Usable Space</th><th>Policy</th><th style="text-align:right">Actions</th></tr></thead>
            <tbody>
              ${customPools.map((p) => {
                const pInfo = getStorageModeInfo(p.mode);
                const members = (p.diskIds || []).map((did) => state.disks.find((d) => d.id === did)).filter(Boolean);
                const pStats = computePoolStats(p.mode, members);
                return `
                  <tr>
                    <td>
                      <div style="font-weight:600">${escapeHtml(p.name)}</div>
                      <div class="mono" style="font-size:11px;color:var(--text-muted)">${escapeHtml(p.mountPath)}</div>
                    </td>
                    <td><span class="pill ${p.mode === 'parity' ? 'orange' : p.mode === 'stripe' ? 'warn' : 'sky'}">${escapeHtml(pInfo.shortName)}</span></td>
                    <td>
                      <div style="display:flex;gap:5px;flex-wrap:wrap">
                        ${members.map((md) => `<span class="pill">${escapeHtml(md.slot)} (${fmtGb(md.totalGb)})</span>`).join('') || '<span class="card-meta">—</span>'}
                      </div>
                    </td>
                    <td style="min-width:150px">
                      <div class="mono" style="font-size:12px">${fmtGb(pStats.usableGb)} <span style="color:var(--text-muted)">/ ${fmtGb(pStats.rawGb)}</span></div>
                      <div style="font-size:11px;color:var(--text-muted)">${escapeHtml(pStats.protection)}</div>
                    </td>
                    <td>
                      ${p.mode === 'mergerfs'
                        ? `<select class="acl-select" data-pool-policy="${escapeHtml(p.id)}">${Object.entries(MERGE_POLICY_LABELS).map(([k, lbl]) => `<option value="${k}" ${p.mergePolicy === k ? 'selected' : ''}>${escapeHtml(lbl)}</option>`).join('')}</select>`
                        : `<span class="card-meta">—</span>`}
                    </td>
                    <td style="text-align:right">
                      <button type="button" class="btn btn-danger btn-sm" data-action="delete-pool" data-id="${escapeHtml(p.id)}" data-name="${escapeHtml(p.name)}">Unmerge</button>
                    </td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table></div>`}
      </section>`}
  `;
}

function sharesViewHtml() {
  const safe = state.settings.safeMode !== false;
  const scope = !safe && state.vaultScope === 'root' ? 'root' : 'vault';
  const segs = state.vaultPath.split('/').filter(Boolean);
  const q = state.vaultSearch.trim().toLowerCase();
  const entries = state.vaultEntries.filter((e) => !q || e.name.toLowerCase().includes(q));
  const showSharesAtRoot = scope === 'vault' && state.vaultPath === '/' && !state.vaultEditing;

  const sharedCardsHtml = state.shares
    .filter((sh) => !q || sh.name.toLowerCase().includes(q) || (sh.comment || '').toLowerCase().includes(q))
    .map((sh) => {
      const locked = safe && sh.name === 'appdata';
      return `
        <div class="folder-card">
          <div class="folder-card-top">
            <button type="button" class="folder-card-open" data-action="browse-share" data-name="${escapeHtml(sh.name)}" title="Open /mnt/user/${escapeHtml(sh.name)}">
              <div class="folder-icon-well">${navIcon('shares', 19)}</div>
              <div style="min-width:0">
                <div class="folder-card-title">${escapeHtml(sh.name)}</div>
                <div class="folder-card-path">/mnt/user/${escapeHtml(sh.name)}</div>
              </div>
            </button>
            <span class="mono" style="font-size:11.5px;font-weight:600;color:var(--text-secondary);flex-shrink:0">${fmtGb(sh.usedGb)}</span>
          </div>
          <div class="folder-card-desc">${escapeHtml(sh.comment || 'Network shared folder')}</div>
          <div class="folder-card-badges">
            <span class="pill ${sh.security === 'public' ? 'warn' : sh.security === 'private' ? 'sky' : 'ok'}">${escapeHtml(sh.security)}</span>
            <select class="acl-select" style="font-size:11px;padding:2px 6px" data-share-cache="${escapeHtml(sh.id)}" aria-label="Speed / Cache mode for ${escapeHtml(sh.name)}">${Object.entries(CACHE_LABELS).map(([k, lbl]) => `<option value="${k}" ${sh.cachePolicy === k ? 'selected' : ''}>${escapeHtml(lbl)}</option>`).join('')}</select>
          </div>
          <div class="folder-card-controls">
            <div class="folder-proto-toggles">
              <label class="folder-proto-toggle" title="Windows &amp; Mac (SMB)"><span>SMB</span><label class="switch"><input type="checkbox" data-share-smb="${escapeHtml(sh.id)}" ${sh.smbEnabled ? 'checked' : ''} /><span class="switch-slider"></span></label></label>
              <label class="folder-proto-toggle" title="Linux (NFS)"><span>NFS</span><label class="switch"><input type="checkbox" data-share-nfs="${escapeHtml(sh.id)}" ${sh.nfsEnabled ? 'checked' : ''} /><span class="switch-slider"></span></label></label>
            </div>
            <div style="display:inline-flex;gap:6px;align-items:center">
              <button type="button" class="btn btn-sm" data-action="browse-share" data-name="${escapeHtml(sh.name)}">Open</button>
              ${locked ? `<span class="pill ok" title="Core config share protected by Safe Mode">${navIcon('shield', 11)} Safe</span>` : `<button type="button" class="btn btn-danger btn-sm" data-action="delete-share" data-id="${escapeHtml(sh.id)}" aria-label="Delete ${escapeHtml(sh.name)}">${navIcon('trash', 12)}</button>`}
            </div>
          </div>
        </div>`;
    }).join('');

  const remoteCardsHtml = (state.remoteShares || [])
    .filter((r) => !q || r.mountName.toLowerCase().includes(q) || (r.serverPath || '').toLowerCase().includes(q))
    .map((r) => `
      <div class="folder-card">
        <div class="folder-card-top">
          <button type="button" class="folder-card-open" data-action="browse-vault-path" data-path="${escapeHtml(r.vaultPath)}">
            <div class="folder-icon-well remote">${navIcon('link', 18)}</div>
            <div style="min-width:0">
              <div class="folder-card-title">${escapeHtml(r.mountName)}</div>
              <div class="folder-card-path">${escapeHtml(r.mountPath)}</div>
            </div>
          </button>
          <span class="pill sky">${escapeHtml(r.protocol.toUpperCase())}</span>
        </div>
        <div class="folder-card-desc mono" style="font-size:11px">${escapeHtml(r.serverPath)}</div>
        <div class="folder-card-controls">
          <div style="display:flex;gap:6px;align-items:center">
            <span class="pill">${escapeHtml(r.username || 'guest')}</span>
            ${r.persistFstab ? '<span class="pill ok">Auto-Mount</span>' : '<span class="card-meta">Session</span>'}
          </div>
          <div style="display:inline-flex;gap:6px">
            <button type="button" class="btn btn-sm" data-action="browse-vault-path" data-path="${escapeHtml(r.vaultPath)}">Open</button>
            <button type="button" class="btn btn-danger btn-sm" data-action="unmount-remote-share" data-id="${escapeHtml(r.id)}" data-name="${escapeHtml(r.mountName)}">Unmount</button>
          </div>
        </div>
      </div>`).join('');

  return `
    <div class="page-header">
      <div><h1 class="page-title">File Explorer &amp; Shared Folders</h1><p class="page-sub">Live file browsing in ${escapeHtml(scope === 'root' ? '/ (Host System Root)' : (state.hostInfo.storageRoot || '/srv/homelab'))}, plus SMB/NFS shared folders and remote mounts.</p></div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn btn-sm" data-action="open-mount-share">${navIcon('link', 13)} Mount Remote</button>
        <button type="button" class="btn btn-primary btn-sm" data-action="open-add-share">${navIcon('plus', 13)} New Shared Folder</button>
      </div>
    </div>

    <div class="vault-layout">
      <aside class="vault-side">
        <div class="hl-nav-section" style="padding-top:4px">File Explorer</div>
        <button type="button" class="${scope === 'vault' && state.vaultPath === '/' ? 'active' : ''}" data-action="vault-scope" data-scope="vault" data-path="/">/ (Vault Root)</button>
        <div class="hl-nav-section">Shared Folders</div>
        ${state.shares.map((sh) => `<button type="button" class="${scope === 'vault' && state.vaultPath === `/${sh.name}` ? 'active' : ''}" data-action="vault-scope" data-scope="vault" data-path="/${escapeHtml(sh.name)}">${navIcon('shares', 14)} ${escapeHtml(sh.name)}</button>`).join('')}
        <div class="hl-nav-section">Remote Mounts</div>
        ${(state.remoteShares || []).map((r) => `<button type="button" class="${scope === 'vault' && state.vaultPath === r.vaultPath ? 'active' : ''}" data-action="vault-scope" data-scope="vault" data-path="${escapeHtml(r.vaultPath)}">${navIcon('link', 14)} ${escapeHtml(r.mountName)}</button>`).join('')}
        <button type="button" style="color:var(--sky-hover);margin-top:4px" data-action="open-mount-share">${navIcon('plus', 14)} Mount Share</button>
        <div class="hl-nav-section">Host System</div>
        ${safe
          ? `<button type="button" disabled style="opacity:0.55;cursor:not-allowed" title="Turn off Beginner Safe Mode in Settings to enable sudo root (/) read/write access">${navIcon('shield', 14)} / Root (Safe Mode ON)</button>`
          : `<button type="button" class="${scope === 'root' ? 'active' : ''}" style="color:var(--amber)" data-action="vault-scope" data-scope="root" data-path="/">${navIcon('terminal', 14)} / System Root (sudo)</button>`}
      </aside>
      <div class="vault-main">
        <div class="vault-toolbar">
          <div class="breadcrumbs">
            <button type="button" class="crumb-btn" data-action="vault-cd" data-path="/">${scope === 'root' ? 'root (/)' : 'vault'}</button>
            ${segs.map((seg, i) => `<span style="color:var(--text-muted)">/</span><button type="button" class="crumb-btn" data-action="vault-cd" data-path="/${escapeHtml(segs.slice(0, i + 1).join('/'))}">${escapeHtml(seg)}</button>`).join('')}
          </div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <input id="vault-search" type="search" class="form-input" style="width:130px;padding:5px 8px;height:30px;font-size:12px" placeholder="Filter..." value="${escapeHtml(state.vaultSearch)}" />
            <button type="button" class="btn btn-sm" data-action="vault-mkdir">+ Folder</button>
            <button type="button" class="btn btn-sm" data-action="vault-touch">+ File</button>
            <button type="button" class="btn btn-primary btn-sm" data-action="vault-upload-trigger">${navIcon('upload', 13)} Upload</button>
            <input id="vault-upload-input" type="file" style="display:none" />
            <div class="tabs-bar">
              <button type="button" class="tab-btn ${state.vaultView === 'grid' ? 'active' : ''}" style="padding:4px 9px;font-size:11.5px" data-action="vault-view" data-mode="grid">Grid</button>
              <button type="button" class="tab-btn ${state.vaultView === 'list' ? 'active' : ''}" style="padding:4px 9px;font-size:11.5px" data-action="vault-view" data-mode="list">List</button>
            </div>
          </div>
        </div>
        ${scope === 'root' ? `
          <div class="helper-banner" style="margin:10px 12px 0;border-color:rgba(245,158,11,0.35);background:rgba(245,158,11,0.08)">
            ${navIcon('shield', 15)}
            <div><strong>System Root (/) — Read/Write Enabled (Safe Mode OFF):</strong> Uses host permissions with <span class="mono">sudo -n</span> fallback. Edits or deletions here affect your Ubuntu OS directly.</div>
          </div>` : ''}
        <div class="vault-body">
          ${state.vaultEditing ? `
            <div style="display:flex;flex-direction:column;gap:12px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
                <div><strong class="mono">${escapeHtml(state.vaultEditing.path)}</strong><div class="card-meta">${fmtBytes(state.vaultEditing.sizeBytes)}</div></div>
                <div style="display:flex;gap:8px">
                  <a class="btn btn-sm" href="/api/files/download?path=${encodeURIComponent(state.vaultEditing.path)}&scope=${encodeURIComponent(scope)}">${navIcon('download', 13)} Download</a>
                  <button type="button" class="btn btn-sm" data-action="vault-close-editor">Back</button>
                  ${!state.vaultEditing.isImage ? `<button type="button" class="btn btn-primary btn-sm" data-action="vault-save-editor">Save</button>` : ''}
                </div>
              </div>
              ${state.vaultEditing.isImage
                ? `<img src="${escapeHtml(state.vaultEditing.content)}" alt="${escapeHtml(state.vaultEditing.name)}" style="max-width:100%;max-height:420px;border-radius:10px;margin:auto" />`
                : `<textarea id="vault-editor-ta" class="form-textarea" style="min-height:360px">${escapeHtml(state.vaultEditing.content)}</textarea>`}
            </div>`
          : entries.length === 0 && !showSharesAtRoot
            ? '<div class="empty-box">Empty folder. Upload a file or create a new folder above.</div>'
            : entries.length === 0
              ? ''
              : state.vaultView === 'grid'
                ? `<div class="files-grid">${entries.map((e) => `
                  <div class="file-tile">
                    <button type="button" style="background:transparent;border:none;display:flex;flex-direction:column;align-items:center;gap:8px;width:100%" data-action="vault-open" data-path="${escapeHtml(e.path)}" data-kind="${e.kind}">
                      <div class="file-tile-icon ${e.kind === 'folder' ? 'is-folder' : ''}">${navIcon(e.kind === 'folder' ? 'shares' : 'file', 22)}</div>
                      <span style="font-size:12.5px;font-weight:500;word-break:break-word;line-height:1.3">${escapeHtml(e.name)}</span>
                    </button>
                    <span class="mono" style="font-size:10.5px;color:var(--text-muted)">${e.kind === 'folder' ? 'Folder' : fmtBytes(e.sizeBytes)}</span>
                    <div class="file-tile-actions">
                      ${e.kind === 'file' ? `<a class="btn btn-sm" style="height:22px;padding:0 6px;font-size:10.5px" href="/api/files/download?path=${encodeURIComponent(e.path)}&scope=${encodeURIComponent(scope)}" title="Download">${navIcon('download', 11)}</a>` : ''}
                      <button type="button" class="btn btn-sm" style="height:22px;padding:0 6px;font-size:10.5px" data-action="vault-rename" data-path="${escapeHtml(e.path)}" data-name="${escapeHtml(e.name)}" title="Rename">Rename</button>
                      <button type="button" class="btn btn-danger btn-sm" style="height:22px;padding:0 6px;font-size:10.5px" data-action="vault-delete" data-path="${escapeHtml(e.path)}" title="Delete">${navIcon('trash', 11)}</button>
                    </div>
                  </div>`).join('')}</div>`
                : `<div class="table-wrap"><table class="data-table"><thead><tr><th>Name</th><th>Size</th><th>Modified</th><th style="text-align:right">Actions</th></tr></thead><tbody>
                  ${entries.map((e) => `
                    <tr>
                      <td><button type="button" style="background:transparent;border:none;padding:0;display:inline-flex;align-items:center;gap:8px;font-weight:500" data-action="vault-open" data-path="${escapeHtml(e.path)}" data-kind="${e.kind}">${navIcon(e.kind === 'folder' ? 'shares' : 'file', 16)} ${escapeHtml(e.name)}</button></td>
                      <td class="mono" style="color:var(--text-muted)">${e.kind === 'folder' ? '—' : fmtBytes(e.sizeBytes)}</td>
                      <td class="mono" style="font-size:11.5px;color:var(--text-muted)">${fmtTime(e.modifiedAt)}</td>
                      <td style="text-align:right"><div style="display:inline-flex;gap:6px">
                        ${e.kind === 'file' ? `<a class="btn btn-sm" href="/api/files/download?path=${encodeURIComponent(e.path)}&scope=${encodeURIComponent(scope)}">Save</a>` : ''}
                        <button type="button" class="btn btn-sm" data-action="vault-rename" data-path="${escapeHtml(e.path)}" data-name="${escapeHtml(e.name)}">Rename</button>
                        <button type="button" class="btn btn-danger btn-sm" data-action="vault-delete" data-path="${escapeHtml(e.path)}">Delete</button>
                      </div></td>
                    </tr>`).join('')}
                  </tbody></table></div>`}
          ${showSharesAtRoot ? `
            <div style="display:flex;flex-direction:column;gap:14px;margin-top:18px;padding-top:14px;border-top:1px solid var(--border)">
              <div>
                <div class="cc-section-head" style="margin-bottom:8px">
                  <h2 class="card-title" style="font-size:13px">Shared Folders (${state.shares.length})</h2>
                </div>
                <div class="folders-grid">${sharedCardsHtml || '<div class="empty-box" style="padding:14px">No matching shared folders.</div>'}</div>
              </div>
              ${(state.remoteShares || []).length > 0 ? `
                <div>
                  <div class="cc-section-head" style="margin-bottom:8px">
                    <h2 class="card-title" style="font-size:13px">Remote Network Folders (${state.remoteShares.length})</h2>
                  </div>
                  <div class="folders-grid">${remoteCardsHtml}</div>
                </div>` : ''}
            </div>` : ''}
        </div>
      </div>
    </div>
  `;
}

function vmsViewHtml() {
  const totalVcpu = state.vms.reduce((a, v) => a + v.vcpus, 0);
  const totalRamGb = Math.round(state.vms.reduce((a, v) => a + v.memoryMb, 0) / 1024);
  return `
    <div class="page-header">
      <div><h1 class="page-title">Virtual Machines</h1><p class="page-sub">${state.vms.filter((v) => v.status === 'running').length} active · ${totalVcpu} vCPU · ${totalRamGb} GB RAM allocated</p></div>
      <button type="button" class="btn btn-primary btn-sm" data-action="open-add-vm">${navIcon('plus', 14)} Create VM</button>
    </div>
    <div class="helper-banner">
      ${navIcon('vms', 16)}
      <div><strong>What is a VM?</strong> A virtual machine runs a full separate computer (like Windows 11 or Ubuntu) inside HomeLab. Enable <strong>Autostart</strong> if it should turn back on after a reboot.</div>
    </div>
    <div class="vm-grid">
      ${state.vms.map((vm) => `
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
            <div><div style="font-size:15.5px;font-weight:700;display:flex;align-items:center;gap:8px"><span class="dot ${escapeHtml(vm.status)}"></span>${escapeHtml(vm.name)}</div><div class="card-meta">${escapeHtml(vm.os)} · ${escapeHtml(vm.ip)}</div></div>
            <span class="pill ${vm.status === 'running' ? 'ok' : vm.status === 'paused' ? 'warn' : ''}">${escapeHtml(vm.status)}</span>
          </div>
          <div class="vm-specs">
            <div class="spec-box"><div class="spec-label">vCPUs</div><div class="spec-val">${vm.vcpus}</div></div>
            <div class="spec-box"><div class="spec-label">Memory</div><div class="spec-val">${Math.round(vm.memoryMb / 1024)} GB</div></div>
            <div class="spec-box"><div class="spec-label">vDisk</div><div class="spec-val">${vm.diskGb} GB</div></div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--text-secondary);margin-bottom:12px">
            <span>Device: <span class="mono">${escapeHtml(vm.passthrough)}</span></span>
            <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" data-vm-auto="${escapeHtml(vm.id)}" ${vm.autostart ? 'checked' : ''} /> Autostart</label>
          </div>
          <div style="display:flex;gap:7px;flex-wrap:wrap">
            ${vm.status !== 'running' ? `<button type="button" class="btn btn-primary btn-sm" data-action="vm-status" data-id="${escapeHtml(vm.id)}" data-status="running">Start</button>` : ''}
            ${vm.status === 'running' ? `<button type="button" class="btn btn-sm" data-action="vm-status" data-id="${escapeHtml(vm.id)}" data-status="paused">Pause</button>` : ''}
            ${vm.status !== 'stopped' ? `<button type="button" class="btn btn-sm" data-action="vm-status" data-id="${escapeHtml(vm.id)}" data-status="stopped">Stop</button>` : ''}
            <button type="button" class="btn btn-danger btn-sm" style="margin-left:auto" data-action="delete-vm" data-id="${escapeHtml(vm.id)}">Delete</button>
          </div>
        </div>`).join('')}
    </div>`;
}

function servicesViewHtml() {
  const filteredLogs = state.logs.filter((l) => state.logFilter === 'all' || l.severity === state.logFilter);
  const coreIds = ['svc_docker', 'svc_smart', 'svc_ssh'];
  return `
    <div class="page-header">
      <div><h1 class="page-title">Services &amp; NAS</h1><p class="page-sub">Background file sharing, user accounts, automatic schedules, and event logs.</p></div>
      <div class="tabs-bar">
        <button type="button" class="tab-btn ${state.servicesTab === 'daemons' ? 'active' : ''}" data-action="svc-tab" data-tab="daemons">Services</button>
        <button type="button" class="tab-btn ${state.servicesTab === 'users' ? 'active' : ''}" data-action="svc-tab" data-tab="users">Users (${state.users.length})</button>
        <button type="button" class="tab-btn ${state.servicesTab === 'jobs' ? 'active' : ''}" data-action="svc-tab" data-tab="jobs">Schedules (${state.jobs.length})</button>
        <button type="button" class="tab-btn ${state.servicesTab === 'logs' ? 'active' : ''}" data-action="svc-tab" data-tab="logs">Logs</button>
      </div>
    </div>

    ${state.servicesTab === 'daemons' ? `
      <div class="helper-banner">${navIcon('shield', 16)}<div><strong>Protected services:</strong> In Safe Mode, core daemons (<strong>SSH, S.M.A.R.T., Docker</strong>) stay locked ON so you don't accidentally lose access to your server.</div></div>
      <section class="card"><div class="table-wrap"><table class="data-table">
        <thead><tr><th>Service</th><th>Port</th><th>Status</th><th>What it does</th><th style="text-align:right">Enabled</th></tr></thead>
        <tbody>${state.services.map((s) => {
          const locked = state.settings.safeMode !== false && coreIds.includes(s.id) && s.enabled;
          return `
            <tr>
              <td style="font-weight:600">${escapeHtml(s.name)}</td>
              <td class="mono">${s.port || '—'}</td>
              <td><span class="pill ${s.status === 'running' ? 'ok' : ''}"><span class="dot ${escapeHtml(s.status)}"></span>${escapeHtml(s.status)}</span></td>
              <td style="color:var(--text-secondary)">${escapeHtml(s.description)}</td>
              <td style="text-align:right">${locked ? `<span class="pill ok" title="Protected by Safe Mode">${navIcon('shield', 12)} Core</span>` : `<label class="switch"><input type="checkbox" data-svc-toggle="${escapeHtml(s.id)}" ${s.enabled ? 'checked' : ''} /><span class="switch-slider"></span></label>`}</td>
            </tr>`;
        }).join('')}</tbody>
      </table></div></section>`
    : state.servicesTab === 'users' ? `
      <div style="display:flex;justify-content:flex-end"><button type="button" class="btn btn-primary btn-sm" data-action="open-add-user">${navIcon('plus', 14)} Add User</button></div>
      <section class="card"><div class="table-wrap"><table class="data-table">
        <thead><tr><th>Username</th><th>Role</th><th>Windows/Mac (SMB)</th><th>Remote Shell (SSH)</th><th style="text-align:right">Action</th></tr></thead>
        <tbody>${state.users.map((u) => `
          <tr>
            <td style="font-weight:600">${escapeHtml(u.username)}</td>
            <td><span class="pill ${u.role === 'administrator' ? 'orange' : 'sky'}">${escapeHtml(u.role)}</span></td>
            <td><label class="switch"><input type="checkbox" data-usr-smb="${escapeHtml(u.id)}" ${u.smbEnabled ? 'checked' : ''} /><span class="switch-slider"></span></label></td>
            <td><label class="switch"><input type="checkbox" data-usr-ssh="${escapeHtml(u.id)}" ${u.sshAccess ? 'checked' : ''} /><span class="switch-slider"></span></label></td>
            <td style="text-align:right">${u.username === 'admin' ? '<span class="card-meta">Protected</span>' : `<button type="button" class="btn btn-danger btn-sm" data-action="delete-user" data-id="${escapeHtml(u.id)}">Remove</button>`}</td>
          </tr>`).join('')}</tbody>
      </table></div></section>`
    : state.servicesTab === 'jobs' ? `
      <div style="display:flex;justify-content:flex-end"><button type="button" class="btn btn-primary btn-sm" data-action="open-add-job">${navIcon('plus', 14)} Add Schedule</button></div>
      <section class="card"><div class="table-wrap"><table class="data-table">
        <thead><tr><th>Task</th><th>Schedule</th><th>Command</th><th>Last Run</th><th>Enabled</th><th style="text-align:right">Actions</th></tr></thead>
        <tbody>${state.jobs.map((j) => `
          <tr>
            <td style="font-weight:600">${escapeHtml(j.name)}</td>
            <td class="mono" style="color:var(--sky-hover)">${escapeHtml(j.schedule)}</td>
            <td class="mono" style="font-size:12px;color:var(--text-secondary)">${escapeHtml(j.command)}</td>
            <td class="mono" style="font-size:11.5px;color:var(--text-muted)">${fmtTime(j.lastRun)}</td>
            <td><label class="switch"><input type="checkbox" data-job-toggle="${escapeHtml(j.id)}" ${j.enabled ? 'checked' : ''} /><span class="switch-slider"></span></label></td>
            <td style="text-align:right"><div style="display:inline-flex;gap:6px">
              <button type="button" class="btn btn-sm" data-action="run-job" data-id="${escapeHtml(j.id)}">${navIcon('play', 12)} Run Now</button>
              <button type="button" class="btn btn-danger btn-sm" data-action="delete-job" data-id="${escapeHtml(j.id)}">${navIcon('trash', 13)}</button>
            </div></td>
          </tr>`).join('')}</tbody>
      </table></div></section>`
    : `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <div class="tabs-bar">${['all', 'info', 'success', 'warning', 'error'].map((f) => `<button type="button" class="tab-btn ${state.logFilter === f ? 'active' : ''}" data-action="log-filter" data-filter="${f}">${f[0].toUpperCase() + f.slice(1)}</button>`).join('')}</div>
        <button type="button" class="btn btn-danger btn-sm" data-action="clear-logs">Clear Journal</button>
      </div>
      <section class="card"><div class="table-wrap"><table class="data-table">
        <thead><tr><th>Timestamp</th><th>Level</th><th>Unit</th><th>Message</th></tr></thead>
        <tbody>${filteredLogs.length === 0 ? '<tr><td colspan="4" style="text-align:center;color:var(--text-muted)">No journal entries.</td></tr>'
          : filteredLogs.map((l) => `<tr><td class="mono" style="font-size:11.5px;color:var(--text-muted);white-space:nowrap">${fmtTime(l.timestamp)}</td><td><span class="pill ${l.severity === 'success' ? 'ok' : l.severity === 'warning' ? 'warn' : l.severity === 'error' ? 'bad' : 'sky'}">${escapeHtml(l.severity)}</span></td><td class="mono">${escapeHtml(l.unit)}</td><td>${escapeHtml(l.message)}</td></tr>`).join('')}</tbody>
      </table></div></section>`}
  `;
}

function terminalViewHtml() {
  const hasReal = Boolean(state.hostInfo.terminalAvailable);
  const mode = hasReal && state.terminalMode !== 'safe' ? 'pty' : 'safe';
  const chips = ['neofetch', 'array status', 'lsblk', 'docker ps -a', 'vm list', 'services', 'shares', 'df -h', 'ls'];
  const headerTabs = hasReal ? `
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
      <div class="tabs-bar">
        <button type="button" class="tab-btn ${mode === 'pty' ? 'active' : ''}" data-action="term-mode" data-mode="pty">Real Ubuntu Shell (PTY)</button>
        <button type="button" class="tab-btn ${mode === 'safe' ? 'active' : ''}" data-action="term-mode" data-mode="safe">Safe Command Runner</button>
      </div>
      <a class="btn btn-sm" href="/terminal/" target="_blank" rel="noopener noreferrer">Open Full Tab ↗</a>
    </div>` : '';

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">System Terminal</h1>
        <p class="page-sub">${hasReal
          ? (mode === 'pty' ? 'Live Ubuntu bash PTY via ttyd — protected behind your HomeLab login session.' : 'Safe Command Runner — destructive commands ask for --confirm first.')
          : 'Safe Command Runner (real Ubuntu PTY terminal activates automatically on Linux installs).'}</p>
      </div>
      ${headerTabs}
    </div>
    ${mode === 'pty' ? `
      <div class="terminal-card">
        <div class="terminal-head">
          <span class="mono" style="font-size:12.5px;color:var(--text-secondary)">${escapeHtml(state.settings.hostname)} — Live Ubuntu PTY (ttyd · Auth Protected)</span>
          <span class="pill ok">Live Shell</span>
        </div>
        <iframe class="pty-frame" src="/terminal/" title="Real Ubuntu Terminal"></iframe>
      </div>`
    : `
      <div class="terminal-card">
        <div class="terminal-head">
          <span class="mono" style="font-size:12.5px;color:var(--text-secondary)" id="term-header-label">root@${escapeHtml(state.settings.hostname)}:${escapeHtml(state.termCwd)}</span>
          <div class="terminal-chips">${chips.map((c) => `<button type="button" class="term-chip" data-action="term-chip" data-cmd="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>
        </div>
        <div class="terminal-surface" id="term-surface">
          <div id="term-lines">${state.termLines.map((l) => `<div class="term-line ${l.tone || ''}">${escapeHtml(l.text)}</div>`).join('')}</div>
          <div class="term-input-row">
            <span id="term-prompt-label" style="color:var(--sky-hover)">root@${escapeHtml(state.settings.hostname)}:${escapeHtml(state.termCwd)}#</span>
            <input id="terminal-input" class="term-input" autocomplete="off" spellcheck="false" autofocus />
          </div>
        </div>
      </div>`}`;
}

function appendTerm(text, tone = 'normal') {
  state.termLines.push({ text, tone });
  const box = document.getElementById('term-lines');
  if (box) {
    const div = document.createElement('div');
    div.className = `term-line ${tone}`;
    div.textContent = text;
    box.appendChild(div);
    const surf = document.getElementById('term-surface');
    if (surf) surf.scrollTop = surf.scrollHeight;
  }
}

function settingsViewHtml() {
  const s = state.settings;
  const cmd = installCommand();
  const safe = s.safeMode !== false;
  const tab = state.settingsTab || 'general';

  const generalHtml = `
    <section class="card" style="border-color:rgba(16,185,129,0.28)">
      <div class="card-head">
        <div><h2 class="card-title">Beginner Safe Mode</h2><span class="card-meta">Recommended for everyday use — prevents accidental drive, share, or service removal.</span></div>
        <label class="switch"><input type="checkbox" id="s-safe-mode" ${safe ? 'checked' : ''} /><span class="switch-slider"></span></label>
      </div>
      <div style="font-size:12.5px;color:var(--text-secondary);line-height:1.55">
        When ON: protects your Parity drive, minimum RAID 1 Mirror drives, custom merged pool members, and <span class="mono">appdata</span> share, locks core services (<span class="mono">SSH, SMART, Docker</span>), saves automatic recovery points before removals or mode switches, and blocks risky Docker host-takeover settings.
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h2 class="card-title">HomeLab Badge &amp; Profile Avatar</h2><span class="card-meta">Customize your sidebar emblem and topbar profile avatar.</span></div>
      ${(() => {
        const badgeCats = ['All', ...new Set(BRAND_BADGES.map((b) => b.category))];
        const curBadgeCat = badgeCats.includes(state.badgeCat) ? state.badgeCat : 'All';
        const shownBadges = curBadgeCat === 'All' ? BRAND_BADGES : BRAND_BADGES.filter((b) => b.category === curBadgeCat);
        const avCats = ['All', ...new Set(AVATARS.map((a) => a.category))];
        const curAvCat = avCats.includes(state.avatarCat) ? state.avatarCat : 'All';
        const shownAvatars = curAvCat === 'All' ? AVATARS : AVATARS.filter((a) => a.category === curAvCat);
        const curBadgeId = s.brandBadge || 'dragon';
        const curAvatarId = s.avatar || 'cyber-owl';
        return `
          <div style="margin-bottom:14px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">
              <span class="form-label" style="margin:0">HomeLab Badge</span>
              <div class="tabs-bar">${badgeCats.map((c) => `<button type="button" class="tab-btn ${curBadgeCat === c ? 'active' : ''}" style="padding:3px 8px;font-size:11px" data-action="badge-cat" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>
            </div>
            <div class="identity-grid">
              ${shownBadges.map((b) => `
                <button type="button" class="identity-card ${curBadgeId === b.id ? 'active' : ''}" data-action="set-brand-badge" data-id="${escapeHtml(b.id)}">
                  ${homelabLogoSvg(34, b.id)}
                  <span>${escapeHtml(b.name)}</span>
                  <span class="identity-cat">${escapeHtml(b.category)}</span>
                </button>`).join('')}
            </div>
          </div>
          <div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span class="form-label" style="margin:0">Profile Avatar</span>
                <button type="button" class="btn btn-sm" style="height:24px;padding:0 8px;font-size:11px" data-action="upload-custom-avatar">${navIcon('upload', 11)} Upload</button>
                <button type="button" class="btn btn-sm" style="height:24px;padding:0 8px;font-size:11px" data-action="add-avatar-url">${navIcon('link', 11)} Add URL</button>
                <input id="custom-avatar-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none" />
              </div>
              ${(() => {
                const customAvs = Array.isArray(s.customAvatars) ? s.customAvatars : [];
                const allAvs = [...AVATARS, ...customAvs];
                const cats = ['All', ...new Set(allAvs.map((a) => a.category))];
                const cur = cats.includes(state.avatarCat) ? state.avatarCat : 'All';
                return `<div class="tabs-bar">${cats.map((c) => `<button type="button" class="tab-btn ${cur === c ? 'active' : ''}" style="padding:3px 8px;font-size:11px" data-action="avatar-cat" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>`;
              })()}
            </div>
            <div class="identity-grid">
              ${(() => {
                const customAvs = Array.isArray(s.customAvatars) ? s.customAvatars : [];
                const allAvs = [...AVATARS, ...customAvs];
                const cur = state.avatarCat && state.avatarCat !== 'All' ? allAvs.filter((a) => a.category === state.avatarCat) : allAvs;
                return cur.map((av) => `
                  <div class="identity-card ${curAvatarId === av.id ? 'active' : ''}" style="position:relative">
                    ${av.category === 'Custom' ? `<button type="button" class="icon-btn-flat" style="position:absolute;top:4px;right:4px;padding:2px;color:var(--text-muted)" data-action="delete-custom-asset" data-kind="avatar" data-id="${escapeHtml(av.id)}" title="Remove custom avatar">×</button>` : ''}
                    <button type="button" style="background:transparent;border:none;color:inherit;display:flex;flex-direction:column;align-items:center;gap:6px;width:100%" data-action="set-avatar" data-id="${escapeHtml(av.id)}">
                      ${avatarHtml(av.id, 38, customAvs)}
                      <span>${escapeHtml(av.name)}</span>
                      <span class="identity-cat">${escapeHtml(av.category)}</span>
                    </button>
                  </div>`).join('');
              })()}
            </div>
          </div>`;
      })()}
    </section>

    <section class="card">
      <div class="card-head">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <h2 class="card-title">Backgrounds &amp; Preferences</h2>
          <button type="button" class="btn btn-sm" style="height:24px;padding:0 8px;font-size:11px" data-action="upload-custom-backdrop">${navIcon('upload', 11)} Upload</button>
          <button type="button" class="btn btn-sm" style="height:24px;padding:0 8px;font-size:11px" data-action="add-backdrop-url">${navIcon('link', 11)} Add URL</button>
          <input id="custom-backdrop-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none" />
        </div>
        ${(() => {
          const allWps = [...BACKDROPS, ...(Array.isArray(s.customBackdrops) ? s.customBackdrops : [])];
          const wpCats = ['All', ...new Set(allWps.map((b) => b.category))];
          const curWpCat = wpCats.includes(state.backdropCat) ? state.backdropCat : 'All';
          return `<div class="tabs-bar">${wpCats.map((c) => `<button type="button" class="tab-btn ${curWpCat === c ? 'active' : ''}" style="padding:3px 8px;font-size:11px" data-action="backdrop-cat" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>`;
        })()}
      </div>
      <div class="wallpaper-grid" style="margin-bottom:14px">
        ${[...BACKDROPS, ...(Array.isArray(s.customBackdrops) ? s.customBackdrops : [])]
          .filter((wp) => (state.backdropCat || 'All') === 'All' || wp.category === state.backdropCat)
          .map((wp) => `
          <div class="wp-card ${s.backdrop === wp.id ? 'active' : ''}" style="position:relative">
            ${wp.category === 'Custom' ? `<button type="button" class="icon-btn-flat" style="position:absolute;top:4px;right:4px;z-index:2;padding:2px 5px;background:rgba(0,0,0,0.65);border-radius:999px;color:#fff" data-action="delete-custom-asset" data-kind="backdrop" data-id="${escapeHtml(wp.id)}" title="Remove custom background">×</button>` : ''}
            <button type="button" style="background:transparent;border:none;color:inherit;width:100%;padding:0;text-align:left" data-action="set-backdrop" data-id="${escapeHtml(wp.id)}">
              <div class="wp-preview" style="${wp.url ? `background-image:url('${escapeHtml(wp.url)}')` : wp.gradient ? `background:${wp.gradient}` : 'background:linear-gradient(135deg,#080B10,#151C26)'}"></div>
              <div class="wp-name">${escapeHtml(wp.name)}</div>
            </button>
          </div>`).join('')}
      </div>
      <div class="form-grid">
        <div class="form-field"><label class="form-label" for="s-hostname">Hostname</label><div style="display:flex;gap:8px"><input id="s-hostname" class="form-input" value="${escapeHtml(s.hostname)}" /><button type="button" class="btn btn-sm" data-action="save-hostname">Save</button></div></div>
        <div class="form-field"><label class="form-label" for="s-opacity">Backdrop Visibility (<span id="s-opacity-pct">${Math.round((s.backdropOpacity ?? 0.90) * 100)}</span>%)</label><input id="s-opacity" type="range" min="0.05" max="1.00" step="0.05" value="${s.backdropOpacity ?? 0.90}" /></div>
        <div class="form-field"><label class="form-label" for="s-clock">Clock Format</label><select id="s-clock" class="form-select"><option value="24h" ${s.clockFormat === '24h' ? 'selected' : ''}>24-hour</option><option value="12h" ${s.clockFormat === '12h' ? 'selected' : ''}>12-hour</option></select></div>
        <div class="form-field"><label class="form-label" for="s-search">Web Search Engine</label><select id="s-search" class="form-select">${['google', 'duckduckgo', 'brave', 'bing'].map((e) => `<option value="${e}" ${s.searchEngine === e ? 'selected' : ''}>${e[0].toUpperCase() + e.slice(1)}</option>`).join('')}</select></div>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h2 class="card-title">Account &amp; Password Security</h2></div>
      ${state.auth.authRequired
        ? `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:8px">
            <span>Signed in as <strong>${escapeHtml(state.auth.username || 'admin')}</strong> (local server account)</span>
            <button type="button" class="btn btn-sm" data-action="auth-logout">Lock / Sign Out</button>
          </div>
          <form id="change-pw-form" class="form-grid">
            <div class="form-field"><label class="form-label" for="cp-old">Current Password</label><input id="cp-old" type="password" class="form-input" required /></div>
            <div class="form-field"><label class="form-label" for="cp-new">New Password (8+ chars)</label><input id="cp-new" type="password" class="form-input" minlength="8" required /></div>
            <div class="form-field full"><button type="submit" class="btn btn-primary btn-sm" style="width:fit-content">Update Password</button></div>
          </form>`
        : `
          <div class="helper-banner" style="margin:0">
            ${navIcon('shield', 16)}
            <div><strong>Open Preview Mode:</strong> No login is required on this hosted preview. When you install HomeLab on your own Linux server using the <span class="mono">curl</span> command, it automatically enables a <strong>first-run local admin username &amp; password screen</strong>.</div>
          </div>`}
    </section>`;

  const updatesHtml = (() => {
    const upd = state.updates;
    const curVer = upd?.currentVersion || state.hostInfo.version || '1.5.2';
    const latestVer = upd?.latestVersion || curVer;
    const origin = state.hostInfo.installOrigin || window.location.origin;
    const cmdLocal = upd?.updateCommand || 'sudo homelab-update';
    const cmdCurl = upd?.curlUpdateCommand || `curl -fsSL ${origin}/update.sh | sudo bash`;
    const cmdAuto = upd?.autoUpdateCommand || 'sudo homelab-update --enable-auto';
    const cmdRollback = upd?.rollbackCommand || 'sudo homelab-update --rollback';
    const statusPill = upd?.offline
      ? `<span class="pill warn">Offline</span>`
      : upd?.updateAvailable
        ? `<span class="pill sky">Update v${escapeHtml(latestVer)} Available</span>`
        : `<span class="pill ok">Up to Date</span>`;
    const cmdRow = (label, value) => `
      <div class="form-field">
        <span class="form-label">${label}</span>
        <div class="code-box"><code>${escapeHtml(value)}</code><button type="button" class="btn btn-sm" data-action="copy-cmd" data-cmd="${escapeHtml(value)}">${navIcon('copy', 13)} Copy</button></div>
      </div>`;
    return `
      <section class="card" style="border-color:${upd?.updateAvailable ? 'rgba(14,165,233,0.45)' : 'var(--border)'}">
        <div class="card-head">
          <div>
            <h2 class="card-title">Software Updates <span class="mono" style="font-weight:500;font-size:12px;color:var(--text-muted);margin-left:6px">v${escapeHtml(curVer)}</span></h2>
            <span class="card-meta">SHA-256 verified updates with atomic swap &amp; automatic rollback on failed health checks.</span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            ${statusPill}
            <button type="button" class="btn btn-primary btn-sm" data-action="check-updates" ${state.checkingUpdates ? 'disabled' : ''}>${navIcon('refresh', 13)} ${state.checkingUpdates ? 'Checking...' : 'Check for Updates'}</button>
          </div>
        </div>
        ${upd?.releaseNotes || upd?.sha256 ? `
          <div class="spec-box" style="margin-bottom:14px">
            ${upd?.releaseNotes ? `<div style="font-size:12.5px;color:var(--text-secondary);line-height:1.5">${escapeHtml(upd.releaseNotes)}</div>` : ''}
            ${upd?.sha256 ? `<div class="mono card-meta" style="margin-top:6px">SHA-256: ${escapeHtml(String(upd.sha256).slice(0, 16))}…${upd?.publishedAt ? ` · ${fmtTime(upd.publishedAt)}` : ''}</div>` : ''}
          </div>` : ''}
        ${cmdRow('Update Installed Linux Server', cmdLocal)}
        <details class="advanced-details" style="margin-top:12px">
          <summary>Advanced CLI Update Options (curl, auto-update, rollback)</summary>
          <div style="display:flex;flex-direction:column;gap:10px;margin-top:10px">
            ${cmdRow('One-Line Remote Update (curl)', cmdCurl)}
            ${cmdRow('Enable Automatic Daily Updates (04:00)', cmdAuto)}
            ${cmdRow('Roll Back to Previous Version', cmdRollback)}
          </div>
        </details>
      </section>

      <section class="card" style="border-color:rgba(14,165,233,0.3)">
        <div class="card-head">
          <div><h2 class="card-title">One-Line Linux Installer</h2><span class="card-meta">Standalone systemd service with local admin login enabled automatically.</span></div>
          <a class="btn btn-sm" href="/releases/homelab.tar.gz">${navIcon('download', 13)} Download Tarball</a>
        </div>
        <div class="code-box"><code id="install-cmd-text">${escapeHtml(cmd)}</code><button type="button" class="btn btn-primary btn-sm" data-action="copy-install-cmd">${navIcon('copy', 13)} Copy</button></div>
        <details class="advanced-details" style="margin-top:12px">
          <summary>Docker Compose (Read-Only <code>:ro</code> Auto-Discovery)</summary>
          <p style="margin:6px 0 8px;font-size:12px;color:var(--text-secondary)">Mount <code>/var/run/docker.sock:ro</code> so HomeLab discovers running containers without write access to Docker.</p>
          <div style="position:relative">
            <pre class="mono" style="margin:0;padding:12px;border-radius:10px;background:var(--bg-inset);border:1px solid var(--border);font-size:11.5px;line-height:1.5;overflow-x:auto">${escapeHtml(COMPOSE_RO_SNIPPET)}</pre>
            <button type="button" class="btn btn-sm" style="margin-top:8px" data-action="copy-compose-snippet">${navIcon('copy', 12)} Copy Compose YAML</button>
          </div>
        </details>
      </section>`;
  })();

  const advancedHtml = `
    <section class="card">
      <div class="card-head">
        <div><h2 class="card-title">Recovery Points (Undo Changes)</h2><span class="card-meta">Restore your layout, apps, drives, and shares anytime in one click.</span></div>
        <button type="button" class="btn btn-primary btn-sm" data-action="save-snapshot">Save Recovery Point</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px">
        ${state.snapshots.length === 0
          ? '<div class="empty-box" style="padding:18px">No recovery points yet. Click "Save Recovery Point" or one is created automatically before deleting items.</div>'
          : state.snapshots.map((sn) => `
            <div class="snap-row">
              <div>
                <strong style="font-size:13px">${escapeHtml(sn.label)}</strong>
                <div class="mono card-meta">${fmtTime(sn.createdAt)} · ${sn.appsCount} apps · ${sn.disksCount} disks · ${sn.sharesCount} shares</div>
              </div>
              <button type="button" class="btn btn-sm" data-action="restore-snapshot" data-id="${escapeHtml(sn.id)}" data-label="${escapeHtml(sn.label)}">${navIcon('refresh', 13)} Restore</button>
            </div>`).join('')}
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Cluster Nodes &amp; Display (${(state.nodes || []).length})</h2>
          <span class="card-meta">Configure command center title, node strip visibility, and multi-node health probes.</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${(state.nodes || []).some((n) => Boolean(n.healthUrl)) ? `<button type="button" class="btn btn-sm" data-action="probe-nodes">${navIcon('refresh', 12)} Check Health</button>` : ''}
          ${isMultiNode() ? `<button type="button" class="btn btn-sm" data-action="single-node-mode">Single-Node View</button>` : ''}
          <button type="button" class="btn btn-primary btn-sm" data-action="open-add-node">${navIcon('plus', 12)} Add Node</button>
        </div>
      </div>
      <div class="form-grid" style="margin-bottom:14px">
        <div class="form-field full">
          <label class="form-label" for="s-title">Command Center Title</label>
          <div style="display:flex;gap:8px">
            <input id="s-title" class="form-input" maxlength="80" value="${escapeHtml(s.title || 'Homelab Command Center')}" />
            <button type="button" class="btn btn-sm" data-action="save-title">Save</button>
          </div>
        </div>
        <div class="form-field">
          <label class="form-label" for="s-node-strip">Cluster Nodes Strip</label>
          <select id="s-node-strip" class="form-select">
            <option value="auto" ${(s.showNodeStrip || 'auto') === 'auto' ? 'selected' : ''}>Auto (show when 2+ nodes)</option>
            <option value="always" ${s.showNodeStrip === 'always' ? 'selected' : ''}>Always show</option>
            <option value="never" ${s.showNodeStrip === 'never' ? 'selected' : ''}>Always hide</option>
          </select>
        </div>
        <div class="form-field">
          <label class="form-label" for="s-node-badges">Tile Node Badges</label>
          <select id="s-node-badges" class="form-select">
            <option value="auto" ${(s.showNodeBadges || 'auto') === 'auto' ? 'selected' : ''}>Auto (show when 2+ nodes)</option>
            <option value="always" ${s.showNodeBadges === 'always' ? 'selected' : ''}>Always show</option>
            <option value="never" ${s.showNodeBadges === 'never' ? 'selected' : ''}>Always hide</option>
          </select>
        </div>
      </div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>Node</th><th>Hardware / Role</th><th>Address</th><th>Status</th><th style="text-align:right">Actions</th></tr></thead>
        <tbody>${(state.nodes || []).map((n) => {
          const online = n.status !== 'offline';
          const locked = n.isLocal && state.settings.safeMode !== false;
          return `
            <tr>
              <td><strong style="font-size:12.5px">${escapeHtml(n.name)}</strong>${n.isLocal ? ' <span class="pill sky" style="margin-left:4px">Local</span>' : ''}<div class="mono" style="font-size:10.5px;color:var(--text-muted)">${escapeHtml(n.hostname)}.local</div></td>
              <td style="font-size:12px;color:var(--text-secondary)">
                <div>${escapeHtml(n.subtitle || n.hardware || 'Linux Host')}</div>
                ${n.role ? `<div style="font-size:11px;color:var(--text-muted)">${escapeHtml(n.role)}</div>` : ''}
              </td>
              <td class="mono" style="font-size:11.5px">
                <div>${escapeHtml(n.ip || 'DHCP')}</div>
                ${n.healthUrl ? `<span class="pill sky" style="font-size:10px;padding:1px 6px;margin-top:3px" title="${escapeHtml(n.healthUrl)}">Health URL</span>` : ''}
              </td>
              <td><span class="pill ${online ? 'ok' : ''}"><span class="dot ${online ? 'running' : 'stopped'}"></span>${online ? 'online' : 'offline'}</span></td>
              <td style="text-align:right"><div style="display:inline-flex;gap:6px">
                <button type="button" class="btn btn-sm" data-action="toggle-node-status" data-id="${escapeHtml(n.id)}" data-status="${online ? 'offline' : 'online'}">${online ? 'Set Offline' : 'Set Online'}</button>
                ${(state.nodes || []).length > 1 && !locked ? `<button type="button" class="btn btn-danger btn-sm" data-action="delete-node" data-id="${escapeHtml(n.id)}" data-name="${escapeHtml(n.name)}">Remove</button>` : locked ? `<span class="pill ok" title="Protected by Safe Mode">${navIcon('shield', 11)} Local</span>` : ''}
              </div></td>
            </tr>`;
        }).join('')}</tbody>
      </table></div>
    </section>

    <section class="card">
      <div class="card-head">
        <div><h2 class="card-title">Backup &amp; Declarative Config</h2><span class="card-meta">Export full server backups or edit portable JSON configuration.</span></div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <a class="btn btn-primary btn-sm" href="/api/backup/export">${navIcon('download', 13)} Export JSON Backup</a>
        <button type="button" class="btn btn-sm" data-action="import-backup-trigger">${navIcon('upload', 13)} Restore from JSON</button>
        <input id="import-backup-input" type="file" accept=".json,application/json" style="display:none" />
      </div>
      <details class="advanced-details" style="margin-top:14px">
        <summary>Dashboard JSON Config (<code>dashboard.config.json</code>)</summary>
        <p style="margin:6px 0 8px;font-size:12px;color:var(--text-secondary)">Portable declarative config for title, category order, <code>hiddenContainers</code>, nodes, and app overrides.</p>
        <textarea id="dashboard-config-json" class="form-textarea mono" style="min-height:220px">${escapeHtml(exportClientConfigJson())}</textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
          <button type="button" class="btn btn-primary btn-sm" data-action="apply-dashboard-config">Apply JSON Config</button>
          <button type="button" class="btn btn-sm" data-action="copy-dashboard-config">${navIcon('copy', 12)} Copy JSON</button>
          <a class="btn btn-sm" href="/api/config" download="dashboard.config.json">${navIcon('download', 12)} Download JSON</a>
        </div>
      </details>
    </section>`;

  return `
    <div class="page-header">
      <div><h1 class="page-title">Settings &amp; Safety</h1><p class="page-sub">Safe Mode, appearance, updates, and server backups.</p></div>
      <div class="tabs-bar">
        <button type="button" class="tab-btn ${tab === 'general' ? 'active' : ''}" data-action="settings-tab" data-tab="general">General &amp; Appearance</button>
        <button type="button" class="tab-btn ${tab === 'updates' ? 'active' : ''}" data-action="settings-tab" data-tab="updates">Updates &amp; Install</button>
        <button type="button" class="tab-btn ${tab === 'advanced' ? 'active' : ''}" data-action="settings-tab" data-tab="advanced">Nodes &amp; Backup</button>
      </div>
    </div>
    ${tab === 'updates' ? updatesHtml : tab === 'advanced' ? advancedHtml : generalHtml}
  `;
}

// --- Modals ---
function renderModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  if (!state.modal) { root.innerHTML = ''; return; }
  const m = state.modal;

  if (m.type === 'confirm') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="confirm-modal-form" class="modal-window" style="max-width:460px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">${escapeHtml(m.title)}</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:12px">
            <p style="margin:0;color:var(--text-secondary);font-size:13.5px;line-height:1.55">${escapeHtml(m.message)}</p>
            ${m.requireType ? `
              <div class="form-field">
                <label class="form-label" for="confirm-type-input">Type <span class="mono">${escapeHtml(m.requireType)}</span> to confirm</label>
                <input id="confirm-type-input" class="form-input mono" autocomplete="off" autofocus />
                ${m.typedError ? `<span class="field-error">${escapeHtml(m.typedError)}</span>` : ''}
              </div>` : ''}
          </div>
          <div class="modal-foot">
            <button type="button" class="btn" data-action="close-modal">Cancel</button>
            <button type="submit" class="btn ${m.danger ? 'btn-danger' : 'btn-primary'}">${escapeHtml(m.confirmLabel)}</button>
          </div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'input') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="input-modal-form" class="modal-window" style="max-width:460px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">${escapeHtml(m.title)}</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body">
            <div class="form-field">
              <label class="form-label" for="modal-text-input">${escapeHtml(m.label)}</label>
              <input id="modal-text-input" class="form-input" value="${escapeHtml(m.initialValue)}" placeholder="${escapeHtml(m.placeholder)}" required autofocus />
              ${m.error ? `<span class="field-error">${escapeHtml(m.error)}</span>` : ''}
            </div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn" data-action="close-modal">Cancel</button>
            <button type="submit" class="btn btn-primary">${escapeHtml(m.submitLabel)}</button>
          </div>
        </form>
      </div>`;
    document.getElementById('modal-text-input')?.focus();
    return;
  }

  if (m.type === 'port-conflict') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal-window" style="max-width:480px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Port Already in Use</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body">
            <p style="margin:0;color:var(--text-secondary);font-size:13.5px;line-height:1.55">
              ${escapeHtml(m.message)}<br /><br />
              No problem — HomeLab found an available port for you: <strong class="mono" style="color:var(--sky-hover)">:${m.suggestedPort}</strong>
            </p>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn" data-action="close-modal">Cancel</button>
            <button type="button" class="btn btn-primary" data-action="accept-suggested-port">Use Port :${m.suggestedPort}</button>
          </div>
        </div>
      </div>`;
    return;
  }

  if (m.type === 'cmd') {
    const q = state.cmdQuery.trim().toLowerCase();
    const hits = [];
    for (const a of state.installedApps) {
      if (!q || a.name.toLowerCase().includes(q)) hits.push({ label: a.name, meta: `App · :${a.hostPort}`, action: 'open-app-drawer', id: a.id });
    }
    for (const d of state.disks) {
      if (!q || d.slot.toLowerCase().includes(q) || d.name.toLowerCase().includes(q)) hits.push({ label: `${d.slot} — ${d.name}`, meta: `${d.smart.tempC}°C`, nav: 'array' });
    }
    for (const p of (state.mergePools || [])) {
      if (!q || p.name.toLowerCase().includes(q) || p.mountPath.toLowerCase().includes(q)) {
        hits.push({ label: `${p.name} (${getStorageModeInfo(p.mode).shortName})`, meta: `Pool · ${p.mountPath}`, nav: 'array' });
      }
    }
    for (const sh of state.shares) {
      if (!q || sh.name.toLowerCase().includes(q)) hits.push({ label: `/mnt/user/${sh.name}`, meta: `Share`, action: 'browse-share', name: sh.name });
    }
    for (const r of (state.remoteShares || [])) {
      if (!q || r.mountName.toLowerCase().includes(q) || r.serverPath.toLowerCase().includes(q)) {
        hits.push({ label: `${r.mountPath} (${r.protocol.toUpperCase()})`, meta: `Remote · ${r.serverPath}`, action: 'browse-vault-path', path: r.vaultPath });
      }
    }
    for (const v of state.vms) {
      if (!q || v.name.toLowerCase().includes(q)) hits.push({ label: v.name, meta: `VM · ${v.status}`, nav: 'vms' });
    }
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal-window" role="dialog" aria-modal="true" aria-label="Command Palette">
          <div class="modal-head"><input id="cmd-input" class="form-input" placeholder="Jump to any app, disk, share, VM, or search the web..." value="${escapeHtml(state.cmdQuery)}" autofocus /></div>
          <div class="modal-body" style="padding-top:8px">
            <div class="cmd-list">
              ${hits.slice(0, 12).map((h) => `<button type="button" class="cmd-item" ${h.nav ? `data-nav="${h.nav}"` : `data-action="${h.action}" data-id="${escapeHtml(h.id || '')}" data-name="${escapeHtml(h.name || '')}" data-path="${escapeHtml(h.path || '')}"`}><span>${escapeHtml(h.label)}</span><span class="cmd-meta">${escapeHtml(h.meta)}</span></button>`).join('')}
              ${q ? `<button type="button" class="cmd-item" data-action="cmd-web"><span>Search ${escapeHtml(state.settings.searchEngine)} for “${escapeHtml(state.cmdQuery)}”</span><span class="cmd-meta">Web</span></button>` : ''}
            </div>
          </div>
        </div>
      </div>`;
    document.getElementById('cmd-input')?.focus();
    return;
  }

  if (m.type === 'power') {
    const met = state.metrics;
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal-window" style="max-width:460px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Session &amp; Power</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
            <div class="spec-box">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                <strong>${escapeHtml(state.settings.hostname)}.local</strong>
                <span class="pill ${state.auth.authRequired ? 'ok' : 'sky'}">${state.auth.authRequired ? `Signed in: ${escapeHtml(state.auth.username || 'admin')}` : 'Open Preview Mode'}</span>
              </div>
              <div class="mono card-meta" style="margin-top:6px">
                v${escapeHtml(state.updates?.currentVersion || state.hostInfo.version || '1.1.0')} · ${met ? `${escapeHtml(met.host.kernel)} · Up ${fmtUptime(met.uptimeSec)}${met.tailscaleIp ? ` · TS ${escapeHtml(met.tailscaleIp)}` : ''}` : 'Local-first HomeLab Server'}
              </div>
            </div>
            ${state.auth.authRequired ? `
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="button" class="btn btn-sm" data-action="toggle-power-reset-pw">${state.showPowerResetPw ? 'Hide Password Form' : 'Change Password'}</button>
                <button type="button" class="btn btn-sm" data-action="auth-logout">Lock / Sign Out</button>
              </div>
              ${state.showPowerResetPw ? `
                <form id="power-change-pw-form" class="spec-box" style="display:flex;flex-direction:column;gap:10px">
                  <div class="form-field"><label class="form-label" for="pcp-old">Current Password</label><input id="pcp-old" type="password" class="form-input" autocomplete="current-password" required /></div>
                  <div class="form-field"><label class="form-label" for="pcp-new">New Password (8+ chars)</label><input id="pcp-new" type="password" class="form-input" autocomplete="new-password" minlength="8" required /></div>
                  <button type="submit" class="btn btn-primary btn-sm" style="align-self:flex-end">Save New Password</button>
                </form>` : ''}` : `
              <div class="helper-banner" style="margin:0">
                ${navIcon('shield', 16)}
                <div>Preview mode runs with no login required. Linux installs automatically enable local admin login + 30-day Remember Me.</div>
              </div>`}
          </div>
          <div class="modal-foot" style="justify-content:space-between">
            <button type="button" class="btn" data-action="close-modal">Close</button>
            <button type="button" class="btn btn-danger" data-action="confirm-reboot">${navIcon('power', 14)} Reboot Server</button>
          </div>
        </div>
      </div>`;
    return;
  }

  if (m.type === 'mount-share') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="mount-share-form" class="modal-window" style="max-width:520px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Mount Remote Network Share</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:13px">
            <div class="form-field">
              <label class="form-label" for="ms-proto">Protocol</label>
              <select id="ms-proto" class="form-select">
                <option value="smb">SMB / CIFS (Windows / NAS / Samba)</option>
                <option value="nfs">NFS (Linux / NAS export)</option>
              </select>
            </div>
            <div class="form-field">
              <label class="form-label" for="ms-path">Server Share Path</label>
              <input id="ms-path" class="form-input mono" placeholder="//192.168.1.10/media" required />
            </div>
            <div class="form-field">
              <label class="form-label" for="ms-name">Mount Folder Name (under /mnt/)</label>
              <input id="ms-name" class="form-input mono" placeholder="nas-media" required />
            </div>
            <div id="ms-creds-row" class="form-grid">
              <div class="form-field"><label class="form-label" for="ms-user">Username (optional)</label><input id="ms-user" class="form-input" placeholder="guest if blank" /></div>
              <div class="form-field"><label class="form-label" for="ms-pass">Password (optional)</label><input id="ms-pass" type="password" class="form-input" placeholder="never saved in backups" /></div>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text-secondary);cursor:pointer">
              <input id="ms-persist" type="checkbox" checked />
              <span>Persist in <span class="mono">/etc/fstab</span> (auto-mount on reboot)</span>
            </label>
            <div id="ms-error" class="field-error"></div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn" data-action="close-modal">Cancel</button>
            <button type="submit" class="btn btn-primary">${navIcon('link', 14)} Mount Share</button>
          </div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'install-linux') {
    const cmd = installCommand();
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal-window" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Install HomeLab on Linux</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
            <p style="margin:0;color:var(--text-secondary);font-size:13.5px;line-height:1.55">Run this command on Ubuntu, Debian, Fedora, Arch, or Raspberry Pi OS. On your first visit, HomeLab will guide you through creating your local admin login.</p>
            <div class="code-box"><code>${escapeHtml(cmd)}</code><button type="button" class="btn btn-primary btn-sm" data-action="copy-install-cmd">${navIcon('copy', 13)} Copy</button></div>
            <div class="spec-box"><div class="spec-label" style="margin-bottom:6px">Offline Install from Google Drive Archive</div><div class="mono" style="font-size:12px;color:var(--text-secondary)">sudo bash install.sh --tarball ./HomeLab-v1.0.tar.gz</div></div>
            <details class="advanced-details">
              <summary>Docker Compose (Read-Only <code>:ro</code> Auto-Discovery)</summary>
              <pre class="mono" style="margin:8px 0 6px;padding:10px;border-radius:8px;background:var(--bg-inset);border:1px solid var(--border);font-size:11px;line-height:1.45;overflow-x:auto">${escapeHtml(COMPOSE_RO_SNIPPET)}</pre>
              <button type="button" class="btn btn-sm" data-action="copy-compose-snippet">${navIcon('copy', 12)} Copy Compose YAML</button>
            </details>
          </div>
          <div class="modal-foot"><a class="btn btn-sm" href="/releases/homelab.tar.gz">${navIcon('download', 13)} Download Tarball</a><button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Done</button></div>
        </div>
      </div>`;
    return;
  }

  if (m.type === 'app-drawer') {
    const app = getLauncherApps().find((a) => a.id === m.id) || state.installedApps.find((a) => a.id === m.id);
    if (!app) { root.innerHTML = ''; return; }
    const node = getNodeById(app.nodeId);
    const liveUrl = !state.hostInfo.isCloudPreview
      ? (getAppCardUrl(app) || (Number(app.hostPort) > 0 ? getAppLaunchUrl(app.hostPort, app.webUiPath, app.nodeId) : ''))
      : '';
    const displayUrl = liveUrl || app.url || `http://${(node?.hostname || state.settings.hostname)}.local:${app.hostPort}${app.webUiPath || '/'}`;
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal-window" role="dialog" aria-modal="true">
          <div class="modal-head">
            <div style="display:flex;align-items:center;gap:12px">${appIconHtml(app.iconKey, app.accentColor, 38)}<div><h2 class="modal-title">${escapeHtml(app.name)}</h2><div class="card-meta mono">${liveUrl ? `<a href="${escapeHtml(liveUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--sky-hover);text-decoration:none">${escapeHtml(displayUrl)} ↗</a>` : escapeHtml(displayUrl)}${shouldShowNodeBadges() && node ? ` · ${escapeHtml(node.name)}` : ''}</div></div></div>
            <button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button>
          </div>
          <div class="modal-body">
            ${app.description ? `<p style="margin:0 0 12px;font-size:13px;color:var(--text-secondary);line-height:1.5">${escapeHtml(app.description)}</p>` : ''}
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px">
              <span class="pill ${app.status === 'running' ? 'ok' : ''}"><span class="dot ${escapeHtml(app.status)}"></span>${escapeHtml(app.status.toUpperCase())}</span>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                ${liveUrl && app.status === 'running' ? `<a class="btn btn-primary btn-sm" href="${escapeHtml(liveUrl)}" target="_blank" rel="noopener noreferrer">Open Web UI ↗</a>` : ''}
                <button type="button" class="btn btn-sm" data-action="app-status" data-id="${escapeHtml(app.id)}" data-status="${app.status === 'running' ? 'stopped' : 'running'}">${app.status === 'running' ? 'Stop' : 'Start'}</button>
                <button type="button" class="btn btn-sm" data-action="app-status" data-id="${escapeHtml(app.id)}" data-status="restarting">Restart</button>
                <button type="button" class="btn btn-sm" data-action="edit-app" data-id="${escapeHtml(app.id)}">Settings</button>
                <button type="button" class="btn btn-sm" data-action="logs-app" data-id="${escapeHtml(app.id)}">Logs</button>
              </div>
            </div>
            <div class="vm-specs">
              <div class="spec-box"><div class="spec-label">Image</div><div class="spec-val" style="font-size:11.5px">${escapeHtml(app.image)}:${escapeHtml(app.tag)}</div></div>
              <div class="spec-box"><div class="spec-label">Network</div><div class="spec-val">${escapeHtml(app.networkMode)}</div></div>
              <div class="spec-box"><div class="spec-label">Memory Limit</div><div class="spec-val">${app.memoryLimitMb} MB</div></div>
            </div>
            <div class="spec-box" style="margin-top:10px"><div class="spec-label" style="margin-bottom:6px">Folders Connected</div>${(app.volumes || []).map((v) => `<div class="mono" style="font-size:12px;color:var(--text-secondary)">${escapeHtml(v)}</div>`).join('') || 'None'}</div>
          </div>
        </div>
      </div>`;
    return;
  }

  if (m.type === 'edit-app') {
    const app = state.installedApps.find((a) => a.id === m.id);
    if (!app) { root.innerHTML = ''; return; }
    const activeNodeId = getNodeById(app.nodeId)?.id || '';
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="edit-app-form" data-id="${escapeHtml(app.id)}" class="modal-window">
          <div class="modal-head"><h2 class="modal-title">${escapeHtml(app.name)} — Settings</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
            <div class="form-grid">
              <div class="form-field"><label class="form-label" for="e-port">Port Number</label><input id="e-port" type="number" min="1" max="65535" class="form-input" value="${app.hostPort}" /></div>
              <div class="form-field"><label class="form-label" for="e-restart">Auto-Restart Policy</label><select id="e-restart" class="form-select">${['unless-stopped', 'always', 'on-failure', 'no'].map((p) => `<option value="${p}" ${app.restartPolicy === p ? 'selected' : ''}>${p}</option>`).join('')}</select></div>
              ${isMultiNode() ? `<div class="form-field"><label class="form-label" for="e-node">Cluster Node</label><select id="e-node" class="form-select">${(state.nodes || []).map((n) => `<option value="${escapeHtml(n.id)}" ${n.id === activeNodeId ? 'selected' : ''}>${escapeHtml(n.name)}${n.ip ? ` (${escapeHtml(n.ip)})` : ''}</option>`).join('')}</select></div>` : ''}
              <div class="form-field ${isMultiNode() ? '' : 'full'}"><label class="form-label" for="e-mem">Memory Limit (MB)</label><input id="e-mem" type="number" min="64" max="65536" class="form-input" value="${app.memoryLimitMb}" /></div>
            </div>
            <details class="advanced-details">
              <summary>Advanced: Edit docker-compose.yml</summary>
              <textarea id="e-yaml" class="form-textarea" style="min-height:190px">${escapeHtml(app.composeYaml || generateComposeYaml(app))}</textarea>
            </details>
          </div>
          <div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Save Settings</button></div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'logs') {
    const app = m.id ? state.installedApps.find((a) => a.id === m.id) : null;
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal-window">
          <div class="modal-head"><h2 class="modal-title">${escapeHtml(m.title || app?.name || 'Container')} Logs <span class="pill sky" style="margin-left:8px">${escapeHtml(m.source || 'managed')}</span></h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body"><pre class="mono" style="margin:0;padding:14px;border-radius:10px;background:var(--bg-inset);border:1px solid var(--border);font-size:12px;line-height:1.6;white-space:pre-wrap;max-height:380px;overflow-y:auto">${escapeHtml(m.logs || '')}</pre></div>
        </div>
      </div>`;
    return;
  }

  if (m.type === 'smart') {
    const d = state.disks.find((x) => x.id === m.id);
    if (!d) { root.innerHTML = ''; return; }
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal-window">
          <div class="modal-head"><h2 class="modal-title">Drive Health — ${escapeHtml(d.slot)}</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body">
            <div style="display:flex;justify-content:space-between;margin-bottom:14px"><div><strong>${escapeHtml(d.name)}</strong><div class="mono card-meta">${escapeHtml(d.device)}</div></div><span class="pill ok">SMART ${escapeHtml(d.smart.status)}</span></div>
            <div class="vm-specs">
              <div class="spec-box"><div class="spec-label">Temperature</div><div class="spec-val">${d.smart.tempC}°C</div></div>
              <div class="spec-box"><div class="spec-label">Power-On Hours</div><div class="spec-val">${d.smart.powerOnHours.toLocaleString()} h</div></div>
              <div class="spec-box"><div class="spec-label">Bad Sectors</div><div class="spec-val">${d.smart.reallocatedSectors}</div></div>
            </div>
          </div>
        </div>
      </div>`;
    return;
  }

  if (m.type === 'switch-storage-mode') {
    const curMode = state.array.storageMode || 'parity';
    const curInfo = getStorageModeInfo(curMode);
    const nextInfo = getStorageModeInfo(m.mode);
    const mainDisks = state.disks.filter((d) => d.role === 'data' || d.role === 'parity');
    const dataDisks = mainDisks.filter((d) => d.role === 'data');
    const hasParity = mainDisks.some((d) => d.role === 'parity');
    const curStats = computePoolStats(curMode, mainDisks);
    const nextStats = computePoolStats(m.mode, mainDisks, { previewForNewPool: m.mode === 'parity' && !hasParity });
    const leavingParity = curMode === 'parity' && hasParity && m.mode !== 'parity';
    const enteringParity = m.mode === 'parity' && !hasParity;
    const requireStripeType = m.mode === 'stripe' && state.settings.safeMode !== false;

    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="switch-mode-form" data-mode="${escapeHtml(m.mode)}" class="modal-window" style="max-width:560px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Switch to ${escapeHtml(nextInfo.name)}</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
            <div class="merge-preview-box">
              <div style="font-size:12.5px;color:var(--text-secondary)"><strong>${escapeHtml(curInfo.name)}</strong> → <strong>${escapeHtml(nextInfo.name)}</strong></div>
              <div class="merge-preview-grid">
                <div class="spec-box"><div class="spec-label">Current Usable</div><div class="spec-val">${fmtGb(curStats.usableGb)}</div></div>
                <div class="spec-box"><div class="spec-label">New Usable</div><div class="spec-val" style="color:var(--sky-hover)">${fmtGb(nextStats.usableGb)}</div></div>
                <div class="spec-box"><div class="spec-label">Protection</div><div class="spec-val" style="font-size:11.5px">${escapeHtml(nextStats.protection)}</div></div>
              </div>
              <p class="merge-preview-tip">${escapeHtml(nextInfo.desc)}</p>
            </div>
            ${leavingParity ? `
              <label style="display:flex;gap:9px;align-items:flex-start;font-size:13px;cursor:pointer">
                <input id="sw-convert-parity" type="checkbox" checked style="margin-top:3px" />
                <span>Convert existing <strong>Parity drive</strong> into a regular Data drive (adds its full capacity and resets its parity placeholder usage to 0 GB).</span>
              </label>` : ''}
            ${enteringParity ? `
              <div class="form-field">
                <label class="form-label" for="sw-parity-disk">Select Drive for Parity Protection</label>
                <select id="sw-parity-disk" class="form-select">
                  ${[...dataDisks].sort((a, b) => (b.totalGb || 0) - (a.totalGb || 0)).map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.slot)} — ${escapeHtml(d.name)} (${fmtGb(d.totalGb)})</option>`).join('')}
                </select>
              </div>` : ''}
            ${requireStripeType ? `
              <div class="form-field">
                <label class="form-label" for="sw-type-confirm">Safe Mode: RAID 0 Stripe has no failure protection. Type <span class="mono">STRIPE</span> to confirm</label>
                <input id="sw-type-confirm" class="form-input mono" autocomplete="off" placeholder="STRIPE" />
                ${m.typedError ? `<span class="field-error">${escapeHtml(m.typedError)}</span>` : ''}
              </div>` : ''}
            <div style="font-size:12px;color:var(--text-muted)">Virtual layout only — your server’s real drives and existing filesystems are never formatted or changed. A recovery point is saved automatically first.</div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn" data-action="close-modal">Cancel</button>
            <button type="submit" class="btn ${m.mode === 'stripe' ? 'btn-danger' : 'btn-primary'}">Switch to ${escapeHtml(nextInfo.shortName)}</button>
          </div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'merge-drives') {
    const usedInPool = new Map();
    for (const p of (state.mergePools || [])) {
      for (const did of (p.diskIds || [])) usedInPool.set(did, p.name);
    }
    const availableCount = state.disks.filter((d) => !usedInPool.has(d.id)).length;
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="merge-drives-form" class="modal-window" style="max-width:600px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Merge Drives into a Pool</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
            <div class="form-grid">
              <div class="form-field">
                <label class="form-label" for="mp-name">Pool Name</label>
                <input id="mp-name" class="form-input" placeholder="e.g. Fast Media Pool" required minlength="2" maxlength="40" />
              </div>
              <div class="form-field">
                <label class="form-label" for="mp-mode">Merge Strategy</label>
                <select id="mp-mode" class="form-select">
                  <option value="mergerfs">MergerFS Union (100% Space)</option>
                  <option value="mirror">RAID 1 Mirror (Protected)</option>
                  <option value="jbod">JBOD Span (Combined)</option>
                  <option value="parity">Parity Pool (1-Drive Protection)</option>
                  <option value="stripe">RAID 0 Stripe (Max Speed)</option>
                </select>
              </div>
              <div id="mp-policy-wrap" class="form-field full">
                <label class="form-label" for="mp-policy">MergerFS File Placement Policy</label>
                <select id="mp-policy" class="form-select">
                  ${Object.entries(MERGE_POLICY_LABELS).map(([k, lbl]) => `<option value="${k}">${escapeHtml(lbl)}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="form-field">
              <span class="form-label">Select 2+ Drives to Combine (${availableCount} available)</span>
              <div class="disk-check-list">
                ${state.disks.map((d) => {
                  const poolName = usedInPool.get(d.id);
                  return `
                    <label class="disk-check-item ${poolName ? 'disabled' : ''}">
                      <input type="checkbox" name="mp-disk" value="${escapeHtml(d.id)}" ${poolName ? 'disabled' : ''} />
                      <div class="disk-check-info">
                        <div style="font-size:13px;font-weight:600">${escapeHtml(d.slot)} — ${escapeHtml(d.name)}</div>
                        <div class="mono" style="font-size:11px;color:var(--text-muted)">${escapeHtml(d.device)} · ${escapeHtml(d.role)} · ${escapeHtml(d.filesystem.toUpperCase())}</div>
                      </div>
                      <span class="pill ${poolName ? 'sky' : ''}">${poolName ? `In ${escapeHtml(poolName)}` : fmtGb(d.totalGb)}</span>
                    </label>`;
                }).join('')}
              </div>
            </div>
            <div id="merge-preview-box" class="merge-preview-box"></div>
            <div style="font-size:12px;color:var(--text-muted)">Virtual layout only — your server’s real drives and existing filesystems are never formatted or changed.</div>
            <div id="mp-error" class="field-error"></div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn" data-action="close-modal">Cancel</button>
            <button id="mp-submit-btn" type="submit" class="btn btn-primary" disabled>Create Merged Pool</button>
          </div>
        </form>
      </div>`;
    updateMergePreview();
    return;
  }

  if (m.type === 'add-disk') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="add-disk-form" class="modal-window">
          <div class="modal-head"><h2 class="modal-title">Add Disk / Pool Drive</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:12px"><div class="form-grid">
            <div class="form-field"><label class="form-label" for="d-slot">Slot Label</label><input id="d-slot" class="form-input" value="Disk ${state.disks.filter((d) => d.role === 'data').length + 1}" required /></div>
            <div class="form-field"><label class="form-label" for="d-role">Role</label><select id="d-role" class="form-select"><option value="data">Main Storage Pool</option><option value="parity">Parity Drive (Failure Protection)</option><option value="cache">Fast Cache SSD</option><option value="pool">Extra / Merged Pool Drive</option></select></div>
            <div class="form-field"><label class="form-label" for="d-name">Model</label><input id="d-name" class="form-input" value="WD Red Plus 8TB" required /></div>
            <div class="form-field"><label class="form-label" for="d-dev">Device Path</label><input id="d-dev" class="form-input" value="/dev/sde" required /></div>
            <div class="form-field"><label class="form-label" for="d-fs">Filesystem</label><select id="d-fs" class="form-select"><option value="xfs">XFS (Recommended)</option><option value="btrfs">Btrfs</option><option value="zfs">ZFS</option><option value="ext4">ext4</option></select></div>
            <div class="form-field"><label class="form-label" for="d-size">Capacity (GB)</label><input id="d-size" type="number" class="form-input" value="8000" required /></div>
          </div><div style="font-size:12px;color:var(--text-muted)">Virtual layout only — your server’s real drives and existing filesystems are never formatted or changed.</div></div>
          <div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Assign Drive</button></div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'add-share') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="add-share-form" class="modal-window">
          <div class="modal-head"><h2 class="modal-title">Create Shared Folder</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body"><div class="form-grid">
            <div class="form-field"><label class="form-label" for="sh-name">Folder Name</label><input id="sh-name" class="form-input" placeholder="projects" required /></div>
            <div class="form-field"><label class="form-label" for="sh-cache">Speed / Cache Mode</label><select id="sh-cache" class="form-select">${Object.entries(CACHE_LABELS).map(([k, lbl]) => `<option value="${k}">${escapeHtml(lbl)}</option>`).join('')}</select></div>
            <div class="form-field full"><label class="form-label" for="sh-comment">Description</label><input id="sh-comment" class="form-input" placeholder="Family photos, backups, or work files" /></div>
            <div class="form-field"><label class="form-label" for="sh-sec">Access Level</label><select id="sh-sec" class="form-select"><option value="secure">Secure (Recommended)</option><option value="private">Private</option><option value="public">Public on LAN</option></select></div>
            <div class="form-field" style="justify-content:center;gap:10px">
              <label style="display:flex;gap:8px;align-items:center"><input id="sh-smb" type="checkbox" checked /> Windows &amp; Mac (SMB)</label>
              <label style="display:flex;gap:8px;align-items:center"><input id="sh-nfs" type="checkbox" /> Linux (NFS)</label>
            </div>
          </div></div>
          <div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Create Folder</button></div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'add-vm') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="add-vm-form" class="modal-window">
          <div class="modal-head"><h2 class="modal-title">Create Virtual Machine</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body"><div class="form-grid">
            <div class="form-field"><label class="form-label" for="vm-name">Name</label><input id="vm-name" class="form-input" placeholder="Debian Lab" required /></div>
            <div class="form-field"><label class="form-label" for="vm-os">Operating System</label><input id="vm-os" class="form-input" value="Debian 12 Linux" /></div>
            <div class="form-field"><label class="form-label" for="vm-vcpu">vCPUs</label><input id="vm-vcpu" type="number" min="1" max="64" class="form-input" value="2" /></div>
            <div class="form-field"><label class="form-label" for="vm-ram">Memory (MB)</label><input id="vm-ram" type="number" min="512" class="form-input" value="4096" /></div>
            <div class="form-field"><label class="form-label" for="vm-disk">Disk Size (GB)</label><input id="vm-disk" type="number" min="10" class="form-input" value="64" /></div>
            <div class="form-field"><label class="form-label" for="vm-pass">Hardware Passthrough</label><input id="vm-pass" class="form-input" value="None" /></div>
          </div></div>
          <div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Create VM</button></div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'add-user') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="add-user-form" class="modal-window">
          <div class="modal-head"><h2 class="modal-title">Add Shared Folder User</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body"><div class="form-grid">
            <div class="form-field"><label class="form-label" for="u-name">Username</label><input id="u-name" class="form-input" placeholder="alex" required /></div>
            <div class="form-field"><label class="form-label" for="u-role">Role</label><select id="u-role" class="form-select"><option value="member">Member (Standard)</option><option value="service">Service Account</option><option value="administrator">Administrator</option></select></div>
          </div></div>
          <div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Add User</button></div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'add-job') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="add-job-form" class="modal-window">
          <div class="modal-head"><h2 class="modal-title">Add Scheduled Task</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body"><div class="form-grid">
            <div class="form-field"><label class="form-label" for="j-name">Task Name</label><input id="j-name" class="form-input" placeholder="Nightly Mover" required /></div>
            <div class="form-field"><label class="form-label" for="j-preset">When to Run</label><select id="j-preset" class="form-select">${CRON_PRESETS.map((p) => `<option value="${p.value}">${escapeHtml(p.label)}</option>`).join('')}</select></div>
            <div class="form-field full"><label class="form-label" for="j-sched">Cron Expression</label><input id="j-sched" class="form-input mono" value="0 3 * * *" required /></div>
            <div class="form-field full"><label class="form-label" for="j-cmd">Command</label><input id="j-cmd" class="form-input mono" value="homelab mover start" required /></div>
          </div></div>
          <div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Save Schedule</button></div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'add-node') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="add-node-form" class="modal-window" style="max-width:500px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Add Cluster Node</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body"><div class="form-grid">
            <div class="form-field"><label class="form-label" for="n-name">Node Label</label><input id="n-name" class="form-input" placeholder="Compute Node" required maxlength="48" /></div>
            <div class="form-field"><label class="form-label" for="n-host">Hostname</label><input id="n-host" class="form-input mono" placeholder="compute" maxlength="48" /></div>
            <div class="form-field full"><label class="form-label" for="n-subtitle">Hardware / Subtitle</label><input id="n-subtitle" class="form-input" placeholder="Intel N100 • 16GB RAM" maxlength="80" /></div>
            <div class="form-field"><label class="form-label" for="n-role">Role</label><input id="n-role" class="form-input" placeholder="Containers &amp; Automation" maxlength="64" /></div>
            <div class="form-field"><label class="form-label" for="n-ip">Local IP Address</label><input id="n-ip" class="form-input mono" placeholder="192.168.1.11" maxlength="45" /></div>
            <div class="form-field"><label class="form-label" for="n-health">Health URL (optional)</label><input id="n-health" class="form-input mono" placeholder="http://192.168.1.11:8080/health" maxlength="300" /></div>
            <div class="form-field"><label class="form-label" for="n-status">Status</label><select id="n-status" class="form-select"><option value="online">Online</option><option value="offline">Offline</option></select></div>
          </div></div>
          <div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Add Node</button></div>
        </form>
      </div>`;
    return;
  }
}

function updateMergePreview() {
  const modeEl = document.getElementById('mp-mode');
  const policyWrap = document.getElementById('mp-policy-wrap');
  const previewBox = document.getElementById('merge-preview-box');
  const submitBtn = document.getElementById('mp-submit-btn');
  if (!modeEl || !previewBox) return;

  const mode = modeEl.value || 'mergerfs';
  if (policyWrap) policyWrap.style.display = mode === 'mergerfs' ? '' : 'none';

  const checkedIds = Array.from(document.querySelectorAll('input[name="mp-disk"]:checked')).map((el) => el.value);
  const selectedDisks = checkedIds.map((id) => state.disks.find((d) => d.id === id)).filter(Boolean);
  const info = getStorageModeInfo(mode);
  const preview = computePoolStats(mode, selectedDisks, { previewForNewPool: mode === 'parity' });

  previewBox.innerHTML = `
    <div class="merge-preview-grid">
      <div class="spec-box"><div class="spec-label">Selected Raw</div><div class="spec-val">${fmtGb(preview.rawGb)}</div></div>
      <div class="spec-box"><div class="spec-label">Usable Capacity</div><div class="spec-val" style="color:var(--sky-hover)">${fmtGb(preview.usableGb)}</div></div>
      <div class="spec-box"><div class="spec-label">Protection</div><div class="spec-val" style="font-size:11.5px">${escapeHtml(preview.protection)}</div></div>
    </div>
    <p class="merge-preview-tip">${selectedDisks.length < 2
      ? 'Select at least <strong>2 drives</strong> above to preview your merged pool capacity.'
      : `${escapeHtml(info.desc)}`}</p>
  `;
  if (submitBtn) submitBtn.disabled = selectedDisks.length < 2;
}

// --- Install Helper with Auto Port Conflict Recovery ---
async function tryInstallApp(payload, { autoResolve = false } = {}) {
  try {
    return await api.installApp(payload);
  } catch (err) {
    if (err.status === 409 && err.data?.suggestedPort) {
      if (autoResolve) {
        return await api.installApp({ ...payload, hostPort: err.data.suggestedPort });
      }
      pendingPortFix = async () => {
        const created = await api.installApp({ ...payload, hostPort: err.data.suggestedPort });
        state.modal = null;
        state.appsTab = 'installed';
        await refreshState();
        toast(`${created.name} installed cleanly on port :${created.hostPort}.`);
      };
      state.modal = {
        type: 'port-conflict',
        message: err.message,
        suggestedPort: err.data.suggestedPort,
      };
      renderModal();
      return null;
    }
    throw err;
  }
}

// --- Terminal Runner ---
async function runTerminal(cmd) {
  const clean = String(cmd || '').trim();
  appendTerm(`root@${state.settings.hostname}:${state.termCwd}# ${clean}`, 'prompt');
  if (!clean) return;
  state.termHistory.unshift(clean);
  state.termHistory = state.termHistory.slice(0, 40);
  state.termHistIdx = -1;
  try {
    const res = await api.execTerminal(clean, state.termCwd);
    if (res.clear) {
      state.termLines = [];
      const box = document.getElementById('term-lines');
      if (box) box.innerHTML = '';
      return;
    }
    state.termCwd = res.cwd || state.termCwd;
    const pl = document.getElementById('term-prompt-label');
    if (pl) pl.textContent = `root@${state.settings.hostname}:${state.termCwd}#`;
    const hl = document.getElementById('term-header-label');
    if (hl) hl.textContent = `root@${state.settings.hostname}:${state.termCwd}`;
    if (res.output) appendTerm(res.output, res.tone || 'normal');
    if (/^(array|vm|docker)/.test(clean)) void refreshState(false);
  } catch (err) {
    if (!handleAuthExpired(err)) appendTerm(err.message, 'error');
  }
}

// --- Delegated Clicks ---
document.addEventListener('click', async (e) => {
  const navBtn = e.target.closest('[data-nav]');
  if (navBtn) {
    state.view = navBtn.dataset.nav;
    state.railOpen = false;
    state.modal = null;
    if (navBtn.dataset.tab && state.view === 'apps') state.appsTab = navBtn.dataset.tab;
    renderAll();
    if (state.view === 'shares') {
      state.visitedVault = true;
      void loadVault(state.vaultPath, state.vaultScope);
    }
    if (state.view === 'apps' && state.dockerAvailable) {
      void loadDockerContainers();
    }
    if (state.view === 'array') {
      api.getHostDisks().then((r) => { state.hostDisks = r.devices || []; if (state.view === 'array') renderView(); }).catch(() => {});
    }
    return;
  }

  const target = e.target.closest('[data-action]');
  if (!target) {
    if (state.openMenuAppId || state.showNotifs) {
      if (!e.target.closest('.popover-wrap') && !e.target.closest('.context-menu')) {
        state.openMenuAppId = null;
        state.showNotifs = false;
        renderTopbar();
        renderView();
      }
    }
    return;
  }

  const action = target.dataset.action;
  const id = target.dataset.id;

  try {
    switch (action) {
      case 'toggle-pw': {
        const inp = document.getElementById(target.dataset.target);
        if (inp) {
          inp.type = inp.type === 'password' ? 'text' : 'password';
          target.textContent = inp.type === 'password' ? 'Show' : 'Hide';
        }
        break;
      }
      case 'auth-logout':
        await api.authLogout();
        state.auth.authenticated = false;
        state.auth.username = null;
        state.authError = null;
        state.modal = null;
        state.showPowerResetPw = false;
        renderModal();
        renderAuthGate();
        break;
      case 'toggle-safe-mode': {
        const next = state.settings.safeMode === false;
        await api.updateSettings({ safeMode: next });
        await refreshState();
        toast(next ? 'Safe Mode turned ON — critical items protected.' : 'Advanced Mode active — use caution.');
        break;
      }
      case 'dismiss-guide':
        await api.updateSettings({ onboardingDismissed: true });
        await refreshState();
        break;
      case 'save-snapshot':
        await api.createSnapshot('Manual Recovery Point');
        await refreshState();
        toast('Recovery point saved.');
        break;
      case 'restore-snapshot':
        openConfirmModal({
          title: 'Restore Recovery Point',
          message: `Restore HomeLab back to "${target.dataset.label}"? A safety backup of your current state will be saved automatically first.`,
          confirmLabel: 'Restore Now',
          danger: false,
          onConfirm: async () => {
            await api.restoreSnapshot(id);
            await refreshState();
            toast('Recovery point restored.');
          },
        });
        break;
      case 'accept-suggested-port':
        if (pendingPortFix) {
          const fn = pendingPortFix;
          pendingPortFix = null;
          await fn();
        }
        break;

      case 'toggle-rail': state.railOpen = !state.railOpen; renderRail(); break;
      case 'toggle-notifs': state.showNotifs = !state.showNotifs; renderTopbar(); break;
      case 'logs-read': await api.markLogsRead(); await refreshState(); break;
      case 'open-logs-tab': state.showNotifs = false; state.view = 'services'; state.servicesTab = 'logs'; renderAll(); break;
      case 'open-cmd': state.cmdQuery = ''; state.modal = { type: 'cmd' }; renderModal(); break;
      case 'cmd-web': window.open(`${SEARCH_URLS[state.settings.searchEngine]}${encodeURIComponent(state.cmdQuery)}`, '_blank', 'noopener,noreferrer'); state.modal = null; renderModal(); break;
      case 'open-install-modal': state.modal = { type: 'install-linux' }; renderModal(); break;
      case 'toggle-forgot-hint':
        state.showForgotHint = !state.showForgotHint;
        renderAuthGate();
        break;
      case 'open-power-modal':
        state.showPowerResetPw = false;
        state.modal = { type: 'power' };
        renderModal();
        break;
      case 'toggle-power-reset-pw':
        state.showPowerResetPw = !state.showPowerResetPw;
        renderModal();
        break;
      case 'confirm-reboot':
        openConfirmModal({
          title: 'Reboot Server?',
          message: 'Restarting takes HomeLab and your apps offline briefly until the server boots back up.',
          confirmLabel: 'Send Reboot',
          requireType: state.settings.safeMode !== false ? 'REBOOT' : '',
          onConfirm: async () => {
            const res = await api.rebootSystem();
            await refreshState();
            toast(res.message || 'Reboot request sent.');
          },
        });
        break;
      case 'open-store-search':
        state.view = 'apps';
        state.appsTab = 'store';
        state.storeDetailId = null;
        state.storeCategory = 'All';
        state.storeSearch = state.overviewFilter.trim();
        renderAll();
        break;
      case 'open-mount-share':
        state.modal = { type: 'mount-share' };
        renderModal();
        break;
      case 'browse-vault-path':
        state.view = 'shares';
        state.sharesTab = 'vault';
        state.visitedVault = true;
        state.vaultEditing = null;
        state.modal = null;
        renderAll();
        await loadVault(target.dataset.path || '/');
        break;
      case 'unmount-remote-share': {
        const name = target.dataset.name || 'remote share';
        openConfirmModal({
          title: `Unmount "${name}"?`,
          message: 'This unmounts the remote SMB/NFS share from HomeLab. Files on the remote server stay untouched, and a recovery point is saved automatically first.',
          confirmLabel: 'Unmount Share',
          onConfirm: async () => {
            await api.unmountRemoteShare(id);
            await refreshState();
            toast(`Unmounted remote share "${name}".`);
          },
        });
        break;
      }
      case 'copy-install-cmd':
        await navigator.clipboard?.writeText(installCommand());
        toast('Installer command copied to clipboard!');
        break;
      case 'copy-cmd':
        await navigator.clipboard?.writeText(target.dataset.cmd || '');
        toast('Command copied to clipboard!');
        break;
      case 'check-updates':
        state.checkingUpdates = true;
        renderView();
        await loadUpdates(true);
        state.checkingUpdates = false;
        renderView();
        if (state.updates?.offline) {
          toast('Update server unreachable right now.');
        } else if (state.updates?.updateAvailable) {
          toast(`Update v${state.updates.latestVersion} is available!`);
        } else {
          toast(`HomeLab v${state.updates?.currentVersion || state.hostInfo.version || '1.1.0'} is up to date.`);
        }
        break;
      case 'close-modal-bg': if (e.target === target) { state.modal = null; renderModal(); } break;
      case 'close-modal': state.modal = null; renderModal(); break;

      case 'confirm-stop-array':
        openConfirmModal({
          title: 'Stop Primary Storage Pool?',
          message: 'Stopping the primary pool takes all shared folders offline for every device on your network until you start it again.',
          confirmLabel: 'Stop Pool',
          requireType: state.settings.safeMode !== false ? 'STOP' : '',
          onConfirm: async () => {
            await api.arrayAction('stop');
            await refreshState();
            toast('Primary storage pool stopped.');
          },
        });
        break;
      case 'array-cmd':
        await api.arrayAction(target.dataset.cmd);
        await refreshState();
        toast(`Storage action: ${target.dataset.cmd}`);
        break;
      case 'open-switch-mode':
        state.modal = { type: 'switch-storage-mode', mode: target.dataset.mode, typedError: '' };
        renderModal();
        break;
      case 'open-merge-modal':
        state.modal = { type: 'merge-drives' };
        renderModal();
        break;
      case 'delete-pool': {
        const poolName = target.dataset.name || 'Pool';
        openConfirmModal({
          title: `Unmerge "${poolName}"?`,
          message: 'This removes the merged pool definition. All physical drives remain intact and a recovery point is saved automatically first.',
          confirmLabel: 'Unmerge Pool',
          onConfirm: async () => {
            await api.deletePool(id);
            await refreshState();
            toast(`Pool "${poolName}" unmerged (drives intact).`);
          },
        });
        break;
      }
      case 'disk-spin':
        await api.updateDisk(id, { spinState: target.dataset.state });
        await refreshState();
        break;
      case 'delete-disk': {
        const d = state.disks.find((x) => x.id === id);
        openConfirmModal({
          title: `Remove ${d?.slot || 'Disk'}?`,
          message: `Remove "${d?.name || 'drive'}" from your storage configuration? A recovery point will be saved automatically first.`,
          confirmLabel: 'Remove Disk',
          onConfirm: async () => {
            await api.deleteDisk(id);
            await refreshState();
            toast('Disk removed.');
          },
        });
        break;
      }
      case 'open-smart': state.modal = { type: 'smart', id }; renderModal(); break;
      case 'open-add-disk': state.modal = { type: 'add-disk' }; renderModal(); break;

      case 'storage-tab': state.storageTab = target.dataset.tab; renderView(); break;
      case 'settings-tab': state.settingsTab = target.dataset.tab; renderView(); break;
      case 'apps-tab':
        state.appsTab = target.dataset.tab;
        state.storeDetailId = null;
        renderView();
        if (state.appsTab === 'docker' && state.dockerAvailable) void loadDockerContainers();
        break;
      case 'app-filter': state.appFilter = target.dataset.filter; renderView(); break;
      case 'store-cat': state.storeCategory = target.dataset.cat; renderView(); break;
      case 'store-detail': state.storeDetailId = id; renderView(); break;
      case 'store-back': state.storeDetailId = null; renderView(); break;
      case 'toggle-app-menu': e.stopPropagation(); state.openMenuAppId = state.openMenuAppId === id ? null : id; renderView(); break;
      case 'open-app-drawer': state.openMenuAppId = null; state.modal = { type: 'app-drawer', id }; renderView(); renderModal(); break;
      case 'edit-app': state.openMenuAppId = null; state.modal = { type: 'edit-app', id }; renderView(); renderModal(); break;
      case 'logs-app': {
        state.openMenuAppId = null;
        const r = await api.getAppLogs(id);
        state.modal = { type: 'logs', id, logs: r.logs, source: r.source };
        renderModal();
        break;
      }
      case 'app-status': {
        state.openMenuAppId = null;
        const next = target.dataset.status;
        await api.updateApp(id, { status: next });
        await refreshState();
        toast(`App -> ${next}`);
        if (next === 'restarting') setTimeout(() => api.updateApp(id, { status: 'running' }).then(() => refreshState()), 900);
        break;
      }
      case 'delete-app': {
        const app = state.installedApps.find((a) => a.id === id);
        state.openMenuAppId = null;
        openConfirmModal({
          title: `Uninstall ${app?.name || 'App'}?`,
          message: 'This removes the app from your dashboard. A recovery point will be saved automatically so you can undo it.',
          confirmLabel: 'Uninstall',
          onConfirm: async () => {
            await api.deleteApp(id);
            state.modal = null;
            await refreshState();
            toast('App uninstalled (recovery point saved).');
          },
        });
        break;
      }
      case 'install-catalog': {
        const cat = state.catalog.find((c) => c.id === id);
        if (!cat) break;
        state.installing = { label: `Setting up ${cat.name}...`, progress: 45 };
        renderView();
        const created = await tryInstallApp({
          catalogId: cat.id, name: cat.name, image: cat.image, tag: cat.tag,
          iconKey: cat.iconKey, accentColor: cat.accentColor, category: cat.category,
          hostPort: cat.defaultPort, containerPort: cat.defaultPort, webUiPath: cat.webUiPath,
          memoryLimitMb: cat.memoryMb, volumes: cat.defaultVolumes, envVars: cat.defaultEnv,
        });
        state.installing = null;
        if (created) {
          state.storeDetailId = null;
          state.appsTab = 'installed';
          await refreshState();
          if (created.dockerDeployed) {
            void loadDockerContainers();
            toast(`${created.name} deployed live via Docker Compose on :${created.hostPort}!`);
          } else if (created.deployError) {
            toast(`${created.name} saved (Docker Compose: ${created.deployError})`);
          } else {
            toast(`${created.name} installed on :${created.hostPort}.`);
          }
        } else {
          renderView();
        }
        break;
      }
      case 'install-pack': {
        const pack = STARTER_PACKS.find((p) => p.id === target.dataset.pack);
        if (!pack) break;
        let count = 0;
        for (let i = 0; i < pack.appIds.length; i++) {
          const cat = state.catalog.find((c) => c.id === pack.appIds[i]);
          if (!cat) continue;
          state.installing = { label: `Installing ${pack.name}: ${cat.name} (${i + 1}/${pack.appIds.length})...`, progress: Math.round(((i + 0.5) / pack.appIds.length) * 100) };
          renderView();
          await tryInstallApp({
            catalogId: cat.id, name: cat.name, image: cat.image, tag: cat.tag,
            iconKey: cat.iconKey, accentColor: cat.accentColor, category: cat.category,
            hostPort: cat.defaultPort, containerPort: cat.defaultPort, webUiPath: cat.webUiPath,
            memoryLimitMb: cat.memoryMb, volumes: cat.defaultVolumes, envVars: cat.defaultEnv,
          }, { autoResolve: true });
          count += 1;
        }
        state.installing = null;
        state.appsTab = 'installed';
        await refreshState();
        toast(`${pack.name} installed (${count} apps, free ports auto-assigned).`);
        break;
      }
      case 'fill-sample-compose':
        document.getElementById('custom-yaml').value = `services:\n  whoami:\n    image: traefik/whoami:latest\n    container_name: whoami\n    restart: unless-stopped\n    ports:\n      - "8099:80"`;
        break;
      case 'parse-custom-yaml': {
        const p = parseComposeYaml(document.getElementById('custom-yaml')?.value || '');
        if (p.name) document.getElementById('c-name').value = p.name;
        if (p.image) document.getElementById('c-image').value = p.image;
        if (p.tag) document.getElementById('c-tag').value = p.tag;
        if (p.hostPort) document.getElementById('c-port').value = p.hostPort;
        if (p.containerPort) document.getElementById('c-cport').value = p.containerPort;
        if (p.memoryLimitMb) document.getElementById('c-mem').value = p.memoryLimitMb;
        if (p.volumes) document.getElementById('c-vols').value = p.volumes.join('\n');
        toast('Parsed Compose YAML into form.');
        break;
      }

      case 'shares-tab':
        state.vaultEditing = null;
        state.visitedVault = true;
        renderView();
        void loadVault(state.vaultPath, state.vaultScope);
        break;
      case 'browse-share':
        state.view = 'shares';
        state.vaultScope = 'vault';
        state.visitedVault = true;
        state.vaultEditing = null;
        state.modal = null;
        renderAll();
        await loadVault(`/${target.dataset.name}`, 'vault');
        break;
      case 'vault-scope':
        state.vaultEditing = null;
        await loadVault(target.dataset.path || '/', target.dataset.scope || 'vault');
        break;
      case 'open-add-share': state.modal = { type: 'add-share' }; renderModal(); break;
      case 'delete-share': {
        const sh = state.shares.find((x) => x.id === id);
        openConfirmModal({
          title: `Remove Share "${sh?.name || ''}"?`,
          message: 'This stops sharing the folder over SMB/NFS. Your actual files inside the Vault stay untouched.',
          confirmLabel: 'Remove Share',
          onConfirm: async () => {
            await api.deleteShare(id);
            await refreshState();
            toast('Share removed.');
          },
        });
        break;
      }
      case 'vault-cd': state.vaultEditing = null; await loadVault(target.dataset.path, state.vaultScope); break;
      case 'vault-view': state.vaultView = target.dataset.mode; renderView(); break;
      case 'vault-open':
        if (target.dataset.kind === 'folder') await loadVault(target.dataset.path, state.vaultScope);
        else { state.vaultEditing = await api.readFile(target.dataset.path, state.vaultScope); renderView(); }
        break;
      case 'vault-close-editor': state.vaultEditing = null; renderView(); break;
      case 'vault-save-editor':
        if (state.vaultEditing) {
          const content = document.getElementById('vault-editor-ta')?.value ?? '';
          await api.writeFile(state.vaultEditing.path, content, 'utf8', state.vaultScope);
          state.vaultEditing.content = content;
          toast(`Saved ${state.vaultEditing.name}`);
        }
        break;
      case 'vault-mkdir':
        openInputModal({
          title: 'Create New Folder',
          label: 'Folder name',
          placeholder: 'e.g. Photos',
          submitLabel: 'Create Folder',
          onSubmit: async (name) => {
            const clean = name.replace(/[\\/]+/g, '').trim();
            if (!clean) throw new Error('Please enter a valid folder name.');
            const p = state.vaultPath === '/' ? `/${clean}` : `${state.vaultPath}/${clean}`;
            await api.createFolder(p, state.vaultScope);
            await loadVault(state.vaultPath, state.vaultScope);
            toast(`Created folder ${clean}`);
          },
        });
        break;
      case 'vault-touch':
        openInputModal({
          title: 'Create New File',
          label: 'File name',
          placeholder: 'e.g. notes.md',
          submitLabel: 'Create File',
          onSubmit: async (name) => {
            const clean = name.replace(/[\\/]+/g, '').trim();
            if (!clean) throw new Error('Please enter a valid file name.');
            const p = state.vaultPath === '/' ? `/${clean}` : `${state.vaultPath}/${clean}`;
            await api.writeFile(p, '', 'utf8', state.vaultScope);
            await loadVault(state.vaultPath, state.vaultScope);
            toast(`Created ${clean}`);
          },
        });
        break;
      case 'vault-upload-trigger': document.getElementById('vault-upload-input')?.click(); break;
      case 'vault-rename':
        openInputModal({
          title: 'Rename Item',
          label: 'New name',
          initialValue: target.dataset.name,
          submitLabel: 'Rename',
          onSubmit: async (next) => {
            const clean = next.replace(/[\\/]+/g, '').trim();
            if (!clean) throw new Error('Please enter a valid name.');
            await api.renameFile(target.dataset.path, clean, state.vaultScope);
            await loadVault(state.vaultPath, state.vaultScope);
            toast(`Renamed to ${clean}`);
          },
        });
        break;
      case 'vault-delete':
        openConfirmModal({
          title: state.vaultScope === 'root' ? 'Delete from System Root (/)?' : 'Delete from Vault?',
          message: `Permanently delete "${target.dataset.path}" from disk? This cannot be recovered after deletion.`,
          confirmLabel: 'Delete Permanently',
          danger: true,
          onConfirm: async () => {
            await api.deleteFile(target.dataset.path, state.vaultScope);
            await loadVault(state.vaultPath, state.vaultScope);
            toast('Item deleted.');
          },
        });
        break;

      case 'open-add-vm': state.modal = { type: 'add-vm' }; renderModal(); break;
      case 'vm-status': await api.updateVm(id, { status: target.dataset.status }); await refreshState(); break;
      case 'delete-vm': {
        const vm = state.vms.find((x) => x.id === id);
        openConfirmModal({
          title: `Delete VM "${vm?.name || ''}"?`,
          message: 'Remove this virtual machine configuration? A recovery point will be saved first.',
          confirmLabel: 'Delete VM',
          onConfirm: async () => {
            await api.deleteVm(id);
            await refreshState();
            toast('VM deleted.');
          },
        });
        break;
      }

      case 'svc-tab': state.servicesTab = target.dataset.tab; renderView(); break;
      case 'open-add-user': state.modal = { type: 'add-user' }; renderModal(); break;
      case 'delete-user':
        openConfirmModal({
          title: 'Remove User?',
          message: 'Remove this shared folder user account?',
          confirmLabel: 'Remove',
          onConfirm: async () => {
            await api.deleteUser(id);
            await refreshState();
          },
        });
        break;
      case 'open-add-job': state.modal = { type: 'add-job' }; renderModal(); break;
      case 'run-job': await api.runJob(id); await refreshState(); toast('Scheduled task executed.'); break;
      case 'delete-job': await api.deleteJob(id); await refreshState(); break;
      case 'log-filter': state.logFilter = target.dataset.filter; renderView(); break;
      case 'clear-logs':
        openConfirmModal({
          title: 'Clear Activity Journal?',
          message: 'Clear all recorded log entries from the dashboard journal?',
          confirmLabel: 'Clear Logs',
          onConfirm: async () => {
            await api.clearLogs();
            await refreshState();
          },
        });
        break;

      case 'term-chip': await runTerminal(target.dataset.cmd); break;
      case 'term-mode':
        state.terminalMode = target.dataset.mode === 'safe' ? 'safe' : 'pty';
        renderView();
        break;
      case 'refresh-docker':
        await loadDockerContainers(true);
        toast('Docker auto-discovery refreshed.');
        break;
      case 'toggle-hide-container': {
        const cName = target.dataset.name;
        const hide = target.dataset.hidden !== '0';
        state.openMenuAppId = null;
        await api.setContainerHidden(cName, hide);
        await refreshState();
        toast(hide ? `Hidden "${cName}" from Command Center.` : `Restored "${cName}" to Command Center.`);
        break;
      }
      case 'copy-compose-snippet':
        await navigator.clipboard?.writeText(COMPOSE_RO_SNIPPET);
        toast('Docker Compose (:ro) snippet copied!');
        break;
      case 'docker-action': {
        const name = target.dataset.name;
        const act = target.dataset.cmd;
        await api.dockerContainerAction(name, act);
        await loadDockerContainers(true);
        toast(`${name} -> ${act}`);
        break;
      }
      case 'docker-logs': {
        const name = target.dataset.name;
        const r = await api.getDockerContainerLogs(name);
        state.modal = { type: 'logs', id: null, title: `${name} (Host Docker)`, logs: r.logs || '(no logs yet)', source: 'docker' };
        renderModal();
        break;
      }
      case 'docker-remove': {
        const name = target.dataset.name;
        openConfirmModal({
          title: `Remove Container "${name}"?`,
          message: 'This removes the Docker container from your host. Your mounted data volumes are not deleted.',
          confirmLabel: 'Remove Container',
          onConfirm: async () => {
            await api.dockerContainerAction(name, 'rm');
            await loadDockerContainers(true);
            toast(`Removed container "${name}".`);
          },
        });
        break;
      }

      case 'set-backdrop': await api.updateSettings({ backdrop: id }); await refreshState(); break;
      case 'set-brand-badge': await api.updateSettings({ brandBadge: id }); await refreshState(); break;
      case 'set-avatar': await api.updateSettings({ avatar: id }); await refreshState(); break;
      case 'badge-cat': state.badgeCat = target.dataset.cat; renderView(); break;
      case 'avatar-cat': state.avatarCat = target.dataset.cat; renderView(); break;
      case 'backdrop-cat': state.backdropCat = target.dataset.cat; renderView(); break;
      case 'upload-custom-avatar': document.getElementById('custom-avatar-input')?.click(); break;
      case 'upload-custom-backdrop': document.getElementById('custom-backdrop-input')?.click(); break;
      case 'add-avatar-url':
      case 'add-backdrop-url': {
        const kind = action === 'add-avatar-url' ? 'avatar' : 'backdrop';
        openInputModal({
          title: kind === 'avatar' ? 'Add Custom Avatar URL' : 'Add Custom Background URL',
          label: 'Direct Image URL (https://...)',
          placeholder: 'https://example.com/image.jpg',
          submitLabel: 'Add & Apply',
          onSubmit: async (url) => {
            await api.addCustomAssetUrl(kind, kind === 'avatar' ? 'Custom Avatar' : 'Custom Wallpaper', url.trim());
            await refreshState();
            toast(`Custom ${kind === 'avatar' ? 'avatar' : 'background'} added.`);
          },
        });
        break;
      }
      case 'delete-custom-asset': {
        const kind = target.dataset.kind;
        await api.deleteCustomAsset(kind, id);
        await refreshState();
        toast('Custom item removed.');
        break;
      }
      case 'save-hostname': {
        const h = document.getElementById('s-hostname')?.value?.trim() || 'homelab';
        await api.updateSettings({ hostname: h });
        await refreshState();
        toast(`Hostname set to ${h}.local`);
        break;
      }
      case 'save-title': {
        const title = document.getElementById('s-title')?.value?.trim() || 'Homelab Command Center';
        await api.updateSettings({ title });
        await refreshState();
        toast(`Command Center title updated.`);
        break;
      }
      case 'probe-nodes': {
        const res = await api.probeNodes();
        await refreshState();
        toast(res.simulated
          ? 'Health probe simulated (LAN probes activate on self-hosted installs).'
          : `Probed ${res.probed || 0} node health endpoint${res.probed === 1 ? '' : 's'}.`);
        break;
      }
      case 'apply-dashboard-config': {
        const raw = document.getElementById('dashboard-config-json')?.value || '';
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch (parseErr) {
          toast(`Invalid JSON: ${parseErr.message}`);
          break;
        }
        await api.saveConfig(parsed);
        await refreshState();
        toast('Dashboard JSON config applied (recovery point saved).');
        break;
      }
      case 'copy-dashboard-config': {
        const txt = document.getElementById('dashboard-config-json')?.value || exportClientConfigJson();
        await navigator.clipboard?.writeText(txt);
        toast('dashboard.config.json copied to clipboard!');
        break;
      }
      case 'select-node': {
        if (id === 'all' || state.selectedNodeId === id) {
          state.selectedNodeId = 'all';
        } else {
          state.selectedNodeId = id;
        }
        renderView();
        break;
      }
      case 'open-add-node': state.modal = { type: 'add-node' }; renderModal(); break;
      case 'toggle-node-status': {
        const nextStatus = target.dataset.status === 'offline' ? 'offline' : 'online';
        await api.updateNode(id, { status: nextStatus });
        await refreshState();
        toast(`Node marked ${nextStatus}.`);
        break;
      }
      case 'delete-node': {
        const nodeName = target.dataset.name || 'node';
        openConfirmModal({
          title: `Remove Node "${nodeName}"?`,
          message: 'Any apps assigned to this node will be moved to your primary local node. A recovery point is saved first.',
          confirmLabel: 'Remove Node',
          onConfirm: async () => {
            await api.deleteNode(id);
            await refreshState();
            toast(`Removed node "${nodeName}".`);
          },
        });
        break;
      }
      case 'single-node-mode': {
        const remotes = (state.nodes || []).filter((n) => !n.isLocal);
        if (!remotes.length) break;
        openConfirmModal({
          title: 'Switch to Single-Node View?',
          message: `This removes ${remotes.length} secondary node${remotes.length === 1 ? '' : 's'} and moves their apps to your local primary node. The Cluster Nodes strip hides automatically when only 1 node is configured.`,
          confirmLabel: 'Use Single Node',
          onConfirm: async () => {
            for (const n of remotes) {
              await api.deleteNode(n.id);
            }
            state.selectedNodeId = 'all';
            await refreshState();
            toast('Switched to clean single-node view.');
          },
        });
        break;
      }
      case 'import-backup-trigger': document.getElementById('import-backup-input')?.click(); break;
    }
  } catch (err) {
    if (!handleAuthExpired(err)) toast(err.message || 'Action failed.');
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target;
  try {
    if (t.id === 'net-iface-select') { state.selectedIface = t.value; updateLiveTelemetry(); }
    else if (t.id === 'ms-proto') {
      const row = document.getElementById('ms-creds-row');
      const p = document.getElementById('ms-path');
      if (row) row.style.display = t.value === 'smb' ? 'grid' : 'none';
      if (p) p.placeholder = t.value === 'smb' ? '//192.168.1.10/media' : '192.168.1.10:/export/media';
    }
    else if (t.id === 'main-merge-policy') {
      await api.setStorageMode({ mergePolicy: t.value });
      await refreshState();
      toast(`Merge policy updated to ${MERGE_POLICY_LABELS[t.value] || t.value}.`);
    }
    else if (t.dataset.poolPolicy) {
      await api.updatePool(t.dataset.poolPolicy, { mergePolicy: t.value });
      await refreshState();
      toast('Pool placement policy updated.');
    }
    else if (t.id === 'mp-mode' || t.name === 'mp-disk') {
      updateMergePreview();
    }
    else if (t.id === 's-safe-mode') {
      await api.updateSettings({ safeMode: t.checked });
      await refreshState();
      toast(t.checked ? 'Safe Mode turned ON.' : 'Advanced Mode active.');
    }
    else if (t.id === 'j-preset') {
      const sched = document.getElementById('j-sched');
      if (sched && t.value !== 'custom') sched.value = t.value;
    }
    else if (t.dataset.svcToggle) { await api.toggleService(t.dataset.svcToggle, t.checked); await refreshState(); }
    else if (t.dataset.shareSmb) { await api.updateShare(t.dataset.shareSmb, { smbEnabled: t.checked }); await refreshState(); }
    else if (t.dataset.shareNfs) { await api.updateShare(t.dataset.shareNfs, { nfsEnabled: t.checked }); await refreshState(); }
    else if (t.dataset.shareCache) { await api.updateShare(t.dataset.shareCache, { cachePolicy: t.value }); await refreshState(); }
    else if (t.dataset.vmAuto) { await api.updateVm(t.dataset.vmAuto, { autostart: t.checked }); await refreshState(); }
    else if (t.dataset.usrSmb) { await api.updateUser(t.dataset.usrSmb, { smbEnabled: t.checked }); await refreshState(); }
    else if (t.dataset.usrSsh) { await api.updateUser(t.dataset.usrSsh, { sshAccess: t.checked }); await refreshState(); }
    else if (t.dataset.jobToggle) { await api.updateJob(t.dataset.jobToggle, { enabled: t.checked }); await refreshState(); }
    else if (t.id === 's-clock') { await api.updateSettings({ clockFormat: t.value }); await refreshState(); }
    else if (t.id === 's-search') { await api.updateSettings({ searchEngine: t.value }); await refreshState(); }
    else if (t.id === 's-node-strip') { await api.updateSettings({ showNodeStrip: t.value }); await refreshState(); toast('Node strip visibility updated.'); }
    else if (t.id === 's-node-badges') { await api.updateSettings({ showNodeBadges: t.value }); await refreshState(); toast('Tile node badge visibility updated.'); }
    else if (t.id === 's-opacity') { await api.updateSettings({ backdropOpacity: Number(t.value) }); applyBackdrop(); }
    else if (t.id === 'custom-avatar-input' || t.id === 'custom-backdrop-input') {
      const f = t.files?.[0]; t.value = '';
      if (!f) return;
      const kind = t.id === 'custom-avatar-input' ? 'avatar' : 'backdrop';
      const extMatch = (f.name || '').match(/\.(png|jpe?g|webp|gif)$/i);
      const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '.png';
      const b64 = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || '').split(',')[1] || '');
        r.onerror = () => reject(new Error('Read failed'));
        r.readAsDataURL(f);
      });
      await api.uploadCustomAsset(kind, f.name, b64, ext);
      await refreshState();
      toast(`Uploaded custom ${kind === 'avatar' ? 'avatar' : 'background'}.`);
    }
    else if (t.id === 'vault-upload-input') {
      const f = t.files?.[0]; t.value = '';
      if (!f) return;
      const b64 = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || '').split(',')[1] || '');
        r.onerror = () => reject(new Error('Read failed'));
        r.readAsDataURL(f);
      });
      const dest = state.vaultPath === '/' ? `/${f.name}` : `${state.vaultPath}/${f.name}`;
      await api.writeFile(dest, b64, 'base64', state.vaultScope);
      await loadVault(state.vaultPath, state.vaultScope);
      toast(`Uploaded ${f.name}`);
    } else if (t.id === 'import-backup-input') {
      const f = t.files?.[0]; t.value = '';
      if (!f) return;
      const parsed = JSON.parse(await f.text());
      await api.importBackup(parsed);
      await refreshState();
      toast('Backup restored (previous state saved as a recovery point).');
    }
  } catch (err) {
    if (!handleAuthExpired(err)) {
      toast(err.message);
      await refreshState();
    }
  }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'cmd-input') {
    const pos = t.selectionStart;
    state.cmdQuery = t.value;
    renderModal();
    const n = document.getElementById('cmd-input');
    if (n) { n.focus(); n.setSelectionRange(pos, pos); }
  } else if (t.id === 'store-search-input') {
    const pos = t.selectionStart;
    state.storeSearch = t.value;
    renderView();
    const n = document.getElementById('store-search-input');
    if (n) { n.focus(); n.setSelectionRange(pos, pos); }
  } else if (t.id === 'docker-search-input') {
    const pos = t.selectionStart;
    state.dockerSearch = t.value;
    renderView();
    const n = document.getElementById('docker-search-input');
    if (n) { n.focus(); n.setSelectionRange(pos, pos); }
  } else if (t.id === 'vault-search') {
    const pos = t.selectionStart;
    state.vaultSearch = t.value;
    renderView();
    const n = document.getElementById('vault-search');
    if (n) { n.focus(); n.setSelectionRange(pos, pos); }
  } else if (t.id === 's-opacity') {
    state.settings.backdropOpacity = Number(t.value);
    document.getElementById('s-opacity-pct').textContent = String(Math.round(Number(t.value) * 100));
    applyBackdrop();
  } else if (t.id === 'overview-app-filter') {
    state.overviewFilter = t.value;
    const g = document.getElementById('overview-apps-groups');
    if (g) {
      g.innerHTML = overviewAppsGridHtml();
      applyAppsDensity(state.installedApps.length + getOverviewHostContainers().length + 3);
    }
  }
});

document.addEventListener('submit', async (e) => {
  const f = e.target;
  try {
    if (f.id === 'auth-setup-form') {
      e.preventDefault();
      const username = document.getElementById('auth-user').value.trim();
      const pw = document.getElementById('auth-pass').value;
      const pw2 = document.getElementById('auth-pass2').value;
      const remember = document.getElementById('auth-remember')?.checked !== false;
      if (pw !== pw2) {
        state.authError = 'Passwords do not match.';
        renderAuthGate();
        return;
      }
      state.authBusy = true;
      state.authError = null;
      renderAuthGate();
      try {
        const res = await api.authSetup(username, pw, remember);
        state.auth = { ...state.auth, needsSetup: false, authenticated: true, username: res.username };
        state.authBusy = false;
        await refreshState(true);
        void pollMetrics();
        void loadBreakdown();
        void loadUpdates(false);
      } catch (err) {
        state.authBusy = false;
        state.authError = err.message;
        renderAuthGate();
      }
      return;
    }

    if (f.id === 'auth-login-form') {
      e.preventDefault();
      const username = document.getElementById('auth-user').value.trim();
      const pw = document.getElementById('auth-pass').value;
      const remember = Boolean(document.getElementById('auth-remember')?.checked);
      state.authBusy = true;
      state.authError = null;
      renderAuthGate();
      try {
        const res = await api.authLogin(username, pw, remember);
        state.auth = { ...state.auth, authenticated: true, username: res.username };
        state.authBusy = false;
        await refreshState(true);
        void pollMetrics();
        void loadBreakdown();
        void loadUpdates(false);
      } catch (err) {
        state.authBusy = false;
        state.authError = err.message;
        renderAuthGate();
      }
      return;
    }

    if (f.id === 'change-pw-form') {
      e.preventDefault();
      await api.authChangePassword(
        document.getElementById('cp-old').value,
        document.getElementById('cp-new').value
      );
      f.reset();
      toast('Admin password updated!');
      return;
    }

    if (f.id === 'power-change-pw-form') {
      e.preventDefault();
      await api.authChangePassword(
        document.getElementById('pcp-old').value,
        document.getElementById('pcp-new').value
      );
      f.reset();
      state.showPowerResetPw = false;
      renderModal();
      toast('Admin password updated!');
      return;
    }

    if (f.id === 'mount-share-form') {
      e.preventDefault();
      const errBox = document.getElementById('ms-error');
      if (errBox) errBox.textContent = '';
      const protocol = document.getElementById('ms-proto')?.value || 'smb';
      const serverPath = document.getElementById('ms-path')?.value?.trim() || '';
      const mountName = document.getElementById('ms-name')?.value?.trim() || '';
      const username = document.getElementById('ms-user')?.value?.trim() || '';
      const password = document.getElementById('ms-pass')?.value || '';
      const persist = Boolean(document.getElementById('ms-persist')?.checked);
      try {
        const item = await api.mountRemoteShare({ protocol, serverPath, mountName, username, password, persist });
        state.modal = null;
        state.view = 'shares';
        state.sharesTab = 'vault';
        state.visitedVault = true;
        state.vaultEditing = null;
        await refreshState();
        renderAll();
        if (item?.vaultPath) await loadVault(item.vaultPath);
        toast(`Mounted ${protocol.toUpperCase()} share at ${item?.mountPath || `/mnt/${mountName}`}.`);
      } catch (err) {
        if (errBox) errBox.textContent = err.message || 'Could not mount share.';
        else throw err;
      }
      return;
    }

    if (f.id === 'confirm-modal-form') {
      e.preventDefault();
      if (state.modal?.requireType) {
        const typed = document.getElementById('confirm-type-input')?.value?.trim() || '';
        if (typed !== state.modal.requireType) {
          state.modal.typedError = `Please type "${state.modal.requireType}" exactly to confirm.`;
          renderModal();
          return;
        }
      }
      const fn = pendingConfirmAction;
      pendingConfirmAction = null;
      state.modal = null;
      renderModal();
      if (fn) await fn();
      return;
    }

    if (f.id === 'input-modal-form') {
      e.preventDefault();
      const val = document.getElementById('modal-text-input')?.value || '';
      const fn = pendingInputAction;
      if (fn) {
        try {
          await fn(val);
          pendingInputAction = null;
          state.modal = null;
          renderModal();
        } catch (err) {
          state.modal.error = err.message;
          renderModal();
        }
      }
      return;
    }

    if (f.id === 'custom-compose-form') {
      e.preventDefault();
      const vols = (document.getElementById('c-vols')?.value || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const created = await tryInstallApp({
        name: document.getElementById('c-name').value,
        image: document.getElementById('c-image').value,
        tag: document.getElementById('c-tag').value,
        hostPort: Number(document.getElementById('c-port').value),
        containerPort: Number(document.getElementById('c-cport').value),
        memoryLimitMb: Number(document.getElementById('c-mem').value),
        volumes: vols,
        composeYaml: document.getElementById('custom-yaml')?.value?.trim() || undefined,
      });
      if (created) {
        state.appsTab = 'installed';
        await refreshState();
        if (created.dockerDeployed) {
          void loadDockerContainers();
          toast(`${created.name} deployed live via Docker Compose on :${created.hostPort}!`);
        } else if (created.deployError) {
          toast(`${created.name} saved (Docker Compose: ${created.deployError})`);
        } else {
          toast(`${created.name} deployed on port :${created.hostPort}.`);
        }
      }
    } else if (f.id === 'edit-app-form') {
      e.preventDefault();
      const appId = f.dataset.id;
      const yamlEl = document.getElementById('e-yaml');
      const yaml = yamlEl ? yamlEl.value : undefined;
      const p = yaml ? parseComposeYaml(yaml) : {};
      const nodeEl = document.getElementById('e-node');
      const payload = {
        hostPort: p.hostPort || Number(document.getElementById('e-port').value),
        restartPolicy: p.restartPolicy || document.getElementById('e-restart').value,
        memoryLimitMb: Number(document.getElementById('e-mem').value),
        ...(nodeEl ? { nodeId: nodeEl.value } : {}),
        volumes: p.volumes,
        envVars: p.envVars,
        composeYaml: yaml,
      };
      try {
        await api.updateApp(appId, payload);
        state.modal = null;
        await refreshState();
        toast('App settings saved.');
      } catch (err) {
        if (err.status === 409 && err.data?.suggestedPort) {
          pendingPortFix = async () => {
            await api.updateApp(appId, { ...payload, hostPort: err.data.suggestedPort });
            state.modal = null;
            await refreshState();
            toast(`Saved using available port :${err.data.suggestedPort}.`);
          };
          state.modal = { type: 'port-conflict', message: err.message, suggestedPort: err.data.suggestedPort };
          renderModal();
        } else {
          throw err;
        }
      }
    } else if (f.id === 'add-node-form') {
      e.preventDefault();
      const subtitle = document.getElementById('n-subtitle').value.trim();
      const created = await api.addNode({
        name: document.getElementById('n-name').value.trim(),
        hostname: document.getElementById('n-host').value.trim(),
        subtitle,
        hardware: subtitle,
        role: document.getElementById('n-role').value.trim(),
        ip: document.getElementById('n-ip').value.trim(),
        healthUrl: document.getElementById('n-health').value.trim(),
        status: document.getElementById('n-status').value,
      });
      state.modal = null;
      await refreshState();
      toast(`Added cluster node "${created.name}".`);
    } else if (f.id === 'switch-mode-form') {
      e.preventDefault();
      const targetMode = f.dataset.mode;
      if (targetMode === 'stripe' && state.settings.safeMode !== false) {
        const typed = document.getElementById('sw-type-confirm')?.value?.trim() || '';
        if (typed !== 'STRIPE') {
          state.modal.typedError = 'Please type "STRIPE" exactly to confirm switching to RAID 0 Stripe.';
          renderModal();
          return;
        }
      }
      const convertEl = document.getElementById('sw-convert-parity');
      const parityDiskEl = document.getElementById('sw-parity-disk');
      const payload = {
        storageMode: targetMode,
        ...(convertEl ? { convertParityToData: convertEl.checked } : {}),
        ...(parityDiskEl ? { parityDiskId: parityDiskEl.value } : {}),
      };
      await api.setStorageMode(payload);
      state.modal = null;
      await refreshState();
      toast(`Primary pool switched to ${getStorageModeInfo(targetMode).name}.`);
    } else if (f.id === 'merge-drives-form') {
      e.preventDefault();
      const errBox = document.getElementById('mp-error');
      const name = document.getElementById('mp-name')?.value?.trim() || '';
      const mode = document.getElementById('mp-mode')?.value || 'mergerfs';
      const mergePolicy = document.getElementById('mp-policy')?.value || 'epmfs';
      const diskIds = Array.from(document.querySelectorAll('input[name="mp-disk"]:checked')).map((el) => el.value);
      if (name.length < 2) {
        if (errBox) errBox.textContent = 'Pool name must be at least 2 characters.';
        return;
      }
      if (diskIds.length < 2) {
        if (errBox) errBox.textContent = 'Select at least 2 drives to merge.';
        return;
      }
      try {
        const pool = await api.createPool({ name, mode, mergePolicy, diskIds });
        state.modal = null;
        await refreshState();
        toast(`Merged pool "${pool.name}" created at ${pool.mountPath}.`);
      } catch (err) {
        if (errBox) errBox.textContent = err.message;
        else throw err;
      }
    } else if (f.id === 'add-disk-form') {
      e.preventDefault();
      await api.addDisk({
        slot: document.getElementById('d-slot').value,
        role: document.getElementById('d-role').value,
        name: document.getElementById('d-name').value,
        device: document.getElementById('d-dev').value,
        filesystem: document.getElementById('d-fs').value,
        totalGb: Number(document.getElementById('d-size').value),
      });
      state.modal = null;
      await refreshState();
      toast('Drive assigned to storage pool.');
    } else if (f.id === 'add-share-form') {
      e.preventDefault();
      await api.addShare({
        name: document.getElementById('sh-name').value,
        cachePolicy: document.getElementById('sh-cache').value,
        comment: document.getElementById('sh-comment').value,
        security: document.getElementById('sh-sec').value,
        smbEnabled: document.getElementById('sh-smb').checked,
        nfsEnabled: document.getElementById('sh-nfs').checked,
      });
      state.modal = null;
      await refreshState();
      toast('Shared folder created.');
    } else if (f.id === 'add-vm-form') {
      e.preventDefault();
      await api.addVm({
        name: document.getElementById('vm-name').value,
        os: document.getElementById('vm-os').value,
        vcpus: Number(document.getElementById('vm-vcpu').value),
        memoryMb: Number(document.getElementById('vm-ram').value),
        diskGb: Number(document.getElementById('vm-disk').value),
        passthrough: document.getElementById('vm-pass').value,
      });
      state.modal = null;
      await refreshState();
      toast('Virtual machine created.');
    } else if (f.id === 'add-user-form') {
      e.preventDefault();
      await api.addUser({
        username: document.getElementById('u-name').value,
        role: document.getElementById('u-role').value,
      });
      state.modal = null;
      await refreshState();
      toast('User added.');
    } else if (f.id === 'add-job-form') {
      e.preventDefault();
      await api.addJob({
        name: document.getElementById('j-name').value,
        schedule: document.getElementById('j-sched').value,
        command: document.getElementById('j-cmd').value,
      });
      state.modal = null;
      await refreshState();
      toast('Scheduled task saved.');
    }
  } catch (err) {
    if (!handleAuthExpired(err)) toast(err.message);
  }
});

document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    if (state.auth.authRequired && !state.auth.authenticated) return;
    e.preventDefault();
    state.cmdQuery = '';
    state.modal = { type: 'cmd' };
    renderModal();
  } else if (e.key === 'Escape') {
    state.modal = null;
    state.showNotifs = false;
    state.openMenuAppId = null;
    renderTopbar();
    renderModal();
  } else if (e.target.id === 'terminal-input') {
    if (e.key === 'Enter') {
      const v = e.target.value;
      e.target.value = '';
      void runTerminal(v);
    } else if (e.key === 'ArrowUp' && state.termHistory.length && state.termHistIdx < state.termHistory.length - 1) {
      e.preventDefault();
      state.termHistIdx += 1;
      e.target.value = state.termHistory[state.termHistIdx];
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (state.termHistIdx > 0) { state.termHistIdx -= 1; e.target.value = state.termHistory[state.termHistIdx]; }
      else { state.termHistIdx = -1; e.target.value = ''; }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const hit = TERM_COMMANDS.find((c) => c.startsWith(e.target.value.trim()));
      if (hit) e.target.value = `${hit} `;
    }
  }
});

// --- Boot ---
async function boot() {
  try {
    const status = await api.getAuthStatus();
    state.auth = { checked: true, ...status };
  } catch {
    state.auth = { checked: true, authRequired: false, needsSetup: false, authenticated: true, username: 'preview', previewMode: true };
  }
  renderAll();
  if (!state.auth.authRequired || state.auth.authenticated) {
    await refreshState(true);
    void pollMetrics();
    void loadBreakdown();
    void loadUpdates(false);
    if (state.dockerAvailable) void loadDockerContainers();
  }
}

void boot();
setInterval(updateClock, 1000);
setInterval(() => void pollMetrics(), 2200);
setInterval(() => void loadBreakdown(), 15000);
setInterval(() => {
  if ((!state.auth.authRequired || state.auth.authenticated) && (state.array.parityChecking || state.array.moverRunning || state.array.rebalancing)) {
    void refreshState(true);
  }
}, 1200);
window.addEventListener('resize', () => {
  if (state.view === 'overview') applyAppsDensity(state.installedApps.length + getOverviewHostContainers().length + 3);
});
