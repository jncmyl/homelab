import { api } from './api.js';
import { generateComposeYaml, parseComposeYaml } from './composeParser.js';
import { appIconHtml, AVATARS, avatarHtml, BRAND_BADGES, escapeHtml, homelabLogoSvg, navIcon } from './icons.js';

import {
  BACKDROPS,
  CACHE_LABELS,
  CATEGORY_ORDER,
  COMPOSE_RO_SNIPPET,
  CRON_PRESETS,
  MERGE_POLICY_LABELS,
  SEARCH_URLS,
  STARTER_PACKS,
  STORAGE_MODES,
  TERM_COMMANDS,
} from './backdrops.js';
import {
  computePoolStats,
  fmtBytes,
  fmtGb,
  fmtRate,
  fmtTime,
  fmtUptime,
  getStorageModeInfo,
  ringColor,
  sparkPath,
} from './formatters.js';
import { sharesViewHtml as renderSharesView } from './views/files.js';
import { renderModal as renderModalView } from './views/modals.js';
import {
  clusterNodesStripHtml as renderClusterNodesStrip,
  hostDockerCardHtml as renderHostDockerCard,
  overviewAppsGridHtml as renderOverviewAppsGrid,
  overviewHtml as renderOverviewView,
} from './views/overview.js';
import { settingsViewHtml as renderSettingsView } from './views/settings.js';
import { homeassistantViewHtml as renderHomeAssistantView } from './views/homeassistant.js';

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
    cardOpacity: 0.12,
    highContrast: false,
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

  haTab: 'stacks',
  haOverview: null,
  haEntities: [],
  haEntitiesDemo: false,
  haEntityDomain: 'all',
  haStackFilter: '',
  haYamlKind: 'lovelace',
  haYamlCache: {},
  haRevealedToken: '',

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

// --- Helpers (imported from ./formatters.js) ---
function toast(msg) {
  state.toast = msg;
  clearTimeout(toastTimer);
  renderToast();
  toastTimer = setTimeout(() => { state.toast = null; renderToast(); }, 3400);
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
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--backdrop-opacity', hasVisual ? String(state.settings.backdropOpacity ?? 0.90) : '0');

  const cardAlpha = Math.max(0.08, Math.min(0.85, Number(state.settings.cardOpacity ?? 0.12)));
  const insetAlpha = Math.max(0.06, Math.min(0.75, cardAlpha - 0.02));
  const hoverAlpha = Math.min(0.92, cardAlpha + 0.10);
  const highContrast = Boolean(state.settings.highContrast);
  rootStyle.setProperty('--bg-card', `rgba(10, 15, 24, ${cardAlpha.toFixed(2)})`);
  rootStyle.setProperty('--bg-rail', `rgba(10, 15, 24, ${cardAlpha.toFixed(2)})`);
  rootStyle.setProperty('--bg-topbar', `rgba(10, 15, 24, ${cardAlpha.toFixed(2)})`);
  rootStyle.setProperty('--bg-inset', `rgba(8, 12, 20, ${insetAlpha.toFixed(2)})`);
  rootStyle.setProperty('--bg-card-hover', `rgba(18, 26, 40, ${hoverAlpha.toFixed(2)})`);
  const blurPx = highContrast ? Math.max(8, Math.round(cardAlpha * 16)) : Math.round(3 + (cardAlpha - 0.12) * 14);
  rootStyle.setProperty('--glass-blur', `${Math.max(2, Math.min(16, blurPx))}px`);
  document.documentElement.classList.toggle('hl-high-contrast', highContrast);
}

function arrayTotals() {
  const mainDisks = state.disks.filter((d) => d.role === 'data' || d.role === 'parity');
  const stats = computePoolStats(state.array.storageMode || 'parity', mainDisks);
  const activeCount = state.disks.filter((d) => d.spinState === 'active').length;
  return { totalGb: stats.usableGb, usedGb: stats.usedGb, rawGb: stats.rawGb, pct: stats.pct, activeCount, protection: stats.protection };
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

async function loadHaOverview(rerender = true) {
  if (state.auth.authRequired && !state.auth.authenticated) return;
  try {
    state.haOverview = await api.haOverview();
    if (state.haOverview?.hasHaToken && state.haOverview?.config?.haUrl && state.haEntities.length === 0) {
      void loadHaEntities(false);
    }
  } catch {
    // Ignore transient errors
  }
  if (rerender && (state.view === 'homeassistant' || state.view === 'overview')) {
    renderRail();
    renderView();
  }
}

async function loadHaEntities(rerender = true) {
  if (state.auth.authRequired && !state.auth.authenticated) return;
  try {
    const res = await api.haEntities();
    state.haEntities = Array.isArray(res.entities) ? res.entities : [];
    state.haEntitiesDemo = Boolean(res.demo);
  } catch {
    state.haEntities = [];
  }
  if (rerender && (state.view === 'homeassistant' || state.view === 'overview')) renderView();
}

async function loadHaYaml(kind = state.haYamlKind || 'lovelace') {
  if (state.auth.authRequired && !state.auth.authenticated) return;
  state.haYamlKind = kind;
  try {
    const res = await api.haGenerateYaml(kind);
    state.haYamlCache = { ...state.haYamlCache, [kind]: res.yaml || '' };
  } catch (err) {
    state.haYamlCache = { ...state.haYamlCache, [kind]: `# Error generating YAML: ${err.message}` };
  }
  if (state.view === 'homeassistant' && state.haTab === 'yaml') renderView();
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
    { id: 'homeassistant', label: 'Home Assistant', icon: 'homeassistant', badge: state.haOverview?.counts ? `${state.haOverview.counts.runningStacks}/${state.haOverview.counts.totalStacks}` : undefined },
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
    case 'homeassistant':
      el.innerHTML = renderHomeAssistantView({ state });
      break;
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
  return renderHostDockerCard(c, appIconHtml);
}

function clusterNodesStripHtml() {
  return renderClusterNodesStrip({ state, shouldShowNodeStrip, getNodeById });
}

function getLauncherApps() {
  return Array.isArray(state.overviewApps) ? state.overviewApps : state.installedApps;
}

function overviewAppsGridHtml() {
  return renderOverviewAppsGrid({ state, shouldShowNodeStrip, getLauncherApps, getNodeById, appCardHtml });
}

function overviewHtml() {
  return renderOverviewView({ state, shouldShowNodeStrip, getLauncherApps, getNodeById, appCardHtml });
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
            <button type="button" class="btn btn-sm" data-nav="homeassistant">${navIcon('homeassistant', 12)} HA Stacks</button>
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
  return renderSharesView(state);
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
  return renderSettingsView({ state, installCommand, isMultiNode, exportClientConfigJson });
}

// --- Modals ---
function renderModal() {
  return renderModalView({
    state,
    installCommand,
    getLauncherApps,
    getNodeById,
    getAppCardUrl,
    getAppLaunchUrl,
    isMultiNode,
    shouldShowNodeBadges,
    generateComposeYaml,
    updateMergePreview,
  });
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
    if (state.view === 'homeassistant') {
      void loadHaOverview(true);
      void loadHaEntities(true);
      if (state.haTab === 'yaml') void loadHaYaml(state.haYamlKind);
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
      case 'glass-preset': {
        const preset = target.dataset.preset;
        const map = {
          ultra: { cardOpacity: 0.12, highContrast: false },
          balanced: { cardOpacity: 0.34, highContrast: false },
          contrast: { cardOpacity: 0.62, highContrast: true },
        };
        const chosen = map[preset] || map.ultra;
        await api.updateSettings(chosen);
        await refreshState();
        applyBackdrop();
        toast(`Applied ${preset === 'ultra' ? 'Ultra-Clear' : preset === 'balanced' ? 'Balanced Glass' : 'High Contrast'} preset.`);
        break;
      }
      case 'clear-demo-data': {
        openConfirmModal({
          title: 'Clear Demo Sample Data',
          message: 'Removes sample demo apps, fake disks, sample VMs, and the demo Compute Node. A recovery point is saved automatically first.',
          confirmLabel: 'Clear Demo Data',
          danger: true,
          onConfirm: async () => {
            await api.clearDemoData();
            await refreshState();
            toast('Demo sample data cleared.');
          },
        });
        break;
      }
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
      case 'ha-tab': {
        state.haTab = target.dataset.tab || 'stacks';
        renderView();
        if (state.haTab === 'yaml' && !state.haYamlCache[state.haYamlKind]) {
          void loadHaYaml(state.haYamlKind);
        } else if (state.haTab === 'control' && state.haEntities.length === 0) {
          void loadHaEntities(true);
        }
        break;
      }
      case 'ha-refresh':
        await loadHaOverview(true);
        toast('Home Assistant stacks & telemetry refreshed.');
        break;
      case 'ha-set-mode': {
        const mode = target.dataset.mode || 'normal';
        const res = await api.haSetMode(mode);
        await Promise.all([refreshState(false), loadHaOverview(true)]);
        toast(`Power Mode: ${res.mode?.name || mode} (${res.started?.length || 0} started, ${res.stopped?.length || 0} paused).`);
        break;
      }
      case 'ha-stack-action': {
        const slug = target.dataset.slug || '';
        const cmd = target.dataset.cmd || 'restart';
        const isProt = target.dataset.protected === '1';
        if (isProt && cmd === 'stop') {
          openConfirmModal({
            title: `Stop protected stack "${slug}"?`,
            message: 'This stack is marked protected to prevent remote lockout (e.g. HomeLab, Home Assistant, or Mosquitto). Stop anyway?',
            confirmLabel: 'Stop Anyway',
            danger: true,
            onConfirm: async () => {
              await api.haStackAction(slug, cmd, true);
              await Promise.all([refreshState(false), loadHaOverview(true)]);
              toast(`Stack "${slug}" -> ${cmd}.`);
            },
          });
          break;
        }
        const res = await api.haStackAction(slug, cmd, false);
        await Promise.all([refreshState(false), loadHaOverview(true)]);
        toast(res.simulated ? `Stack "${slug}" -> ${cmd} (managed state).` : `Stack "${slug}" -> ${cmd}.`);
        break;
      }
      case 'ha-toggle-protect': {
        const slug = target.dataset.slug || '';
        const curProtected = Array.isArray(state.haOverview?.config?.protectedStacks)
          ? [...state.haOverview.config.protectedStacks]
          : [];
        const isInList = curProtected.includes(slug);
        const nextProtected = isInList ? curProtected.filter((x) => x !== slug) : [...curProtected, slug];
        await api.haUpdateConfig({ protectedStacks: nextProtected });
        await loadHaOverview(true);
        toast(isInList ? `Removed explicit protection from "${slug}".` : `Protected "${slug}" from remote stop.`);
        break;
      }
      case 'ha-reveal-token': {
        if (state.haRevealedToken) {
          state.haRevealedToken = '';
        } else {
          const res = await api.haGetToken();
          state.haRevealedToken = res.token || '';
        }
        renderView();
        break;
      }
      case 'ha-copy-token': {
        const tok = state.haRevealedToken || (await api.haGetToken()).token;
        await navigator.clipboard?.writeText(tok);
        toast('Home Assistant Bridge token copied to clipboard!');
        break;
      }
      case 'ha-rotate-token': {
        openConfirmModal({
          title: 'Rotate Home Assistant Bridge Token?',
          message: 'Existing Home Assistant integrations and YAML packages using the old token will stop working until updated.',
          confirmLabel: 'Rotate Token',
          danger: true,
          onConfirm: async () => {
            const res = await api.haRotateToken();
            state.haRevealedToken = res.token || '';
            await loadHaOverview(true);
            toast('Bridge token rotated.');
          },
        });
        break;
      }
      case 'ha-mqtt-sync': {
        const res = await api.haMqttSync();
        await loadHaOverview(true);
        toast(res.reconnecting ? 'Reconnecting to MQTT broker...' : `Published ${res.publishedEntities || 0} entities to MQTT Discovery.`);
        break;
      }
      case 'ha-deploy-stack': {
        const res = await api.haDeployStack();
        await Promise.all([refreshState(false), loadHaOverview(true)]);
        toast(res.deployed ? 'Deployed Home Assistant + Mosquitto stack!' : (res.message || 'Home Assistant stack added to HomeLab.'));
        break;
      }
      case 'ha-yaml-kind': {
        const kind = target.dataset.kind || 'lovelace';
        state.haYamlKind = kind;
        renderView();
        await loadHaYaml(kind);
        break;
      }
      case 'ha-reload-yaml':
        await loadHaYaml(state.haYamlKind || 'lovelace');
        toast('Regenerated YAML from live stacks.');
        break;
      case 'ha-copy-yaml': {
        const txt = state.haYamlCache[state.haYamlKind || 'lovelace'] || '';
        await navigator.clipboard?.writeText(txt);
        toast('Generated YAML copied to clipboard!');
        break;
      }
      case 'ha-notify-test': {
        await api.haNotifyTest();
        toast('Test alert sent to Home Assistant!');
        break;
      }
      case 'ha-test-conn': {
        const haUrl = document.getElementById('ha-url-input')?.value?.trim() || undefined;
        const haToken = document.getElementById('ha-token-input')?.value?.trim() || undefined;
        const res = await api.haTestConnection({ haUrl, haToken });
        toast(`Connected to HA${res.version ? ` v${res.version}` : ''}${res.locationName ? ` (${res.locationName})` : ''}!`);
        break;
      }
      case 'ha-refresh-entities':
        await loadHaEntities(true);
        toast('Smart home entities reloaded.');
        break;
      case 'ha-entity-domain':
        state.haEntityDomain = target.dataset.domain || 'all';
        renderView();
        break;
      case 'ha-pin-entity': {
        const entityId = target.dataset.entity || '';
        const curPins = Array.isArray(state.haOverview?.config?.pinnedEntities)
          ? [...state.haOverview.config.pinnedEntities]
          : [];
        const nextPins = curPins.includes(entityId) ? curPins.filter((x) => x !== entityId) : [...curPins, entityId];
        await api.haUpdateConfig({ pinnedEntities: nextPins });
        await Promise.all([loadHaOverview(false), loadHaEntities(true)]);
        toast(curPins.includes(entityId) ? 'Unpinned from Overview.' : 'Pinned to Overview Quick Controls.');
        break;
      }
      case 'ha-entity-toggle': {
        const entityId = target.dataset.entity || '';
        const domain = target.dataset.domain || 'light';
        const isOn = ['on', 'open', 'unlocked', 'playing'].includes(String(target.dataset.state || '').toLowerCase());
        const service = domain === 'lock' ? (isOn ? 'lock' : 'unlock') : domain === 'cover' ? (isOn ? 'close_cover' : 'open_cover') : (isOn ? 'turn_off' : 'turn_on');
        const res = await api.haCallService(domain, service, { entity_id: entityId });
        if (res.simulated) toast(res.message);
        else {
          toast(`${entityId} -> ${service}`);
          await loadHaEntities(true);
        }
        break;
      }
      case 'ha-entity-trigger': {
        const entityId = target.dataset.entity || '';
        const domain = target.dataset.domain || 'scene';
        const res = await api.haCallService(domain, domain === 'automation' ? 'trigger' : 'turn_on', { entity_id: entityId });
        toast(res.simulated ? res.message : `Activated ${entityId}`);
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
      if (!t.checked && state.auth.authRequired) {
        t.checked = true;
        state.modal = { type: 'safe-mode-password', error: '' };
        renderModal();
        return;
      }
      await api.updateSettings({ safeMode: t.checked });
      await refreshState();
      toast(t.checked ? 'Safe Mode turned ON.' : 'Advanced Mode active.');
    }
    else if (t.id === 'ha-bridge-enabled') {
      await api.haUpdateConfig({ bridgeEnabled: t.checked });
      await loadHaOverview(true);
      toast(t.checked ? 'Home Assistant Bridge enabled.' : 'Home Assistant Bridge paused.');
    }
    else if (t.id === 'ha-allow-control') {
      await api.haUpdateConfig({ allowStackControl: t.checked });
      await loadHaOverview(true);
      toast(t.checked ? 'Home Assistant can now control stacks.' : 'Home Assistant Bridge set to read-only.');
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
    else if (t.id === 's-card-opacity') { await api.updateSettings({ cardOpacity: Number(t.value) }); applyBackdrop(); }
    else if (t.id === 's-high-contrast') { await api.updateSettings({ highContrast: t.checked }); applyBackdrop(); }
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
    const el = document.getElementById('s-opacity-pct');
    if (el) el.textContent = String(Math.round(Number(t.value) * 100));
    applyBackdrop();
  } else if (t.id === 's-card-opacity') {
    state.settings.cardOpacity = Number(t.value);
    const el = document.getElementById('s-card-opacity-pct');
    if (el) el.textContent = String(Math.round(Number(t.value) * 100));
    applyBackdrop();
  } else if (t.id === 'overview-app-filter') {
    state.overviewFilter = t.value;
    const g = document.getElementById('overview-apps-groups');
    if (g) {
      g.innerHTML = overviewAppsGridHtml();
      applyAppsDensity(state.installedApps.length + getOverviewHostContainers().length + 3);
    }
  } else if (t.id === 'ha-stack-filter') {
    const pos = t.selectionStart;
    state.haStackFilter = t.value;
    renderView();
    const n = document.getElementById('ha-stack-filter');
    if (n) { n.focus(); n.setSelectionRange(pos, pos); }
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

    if (f.id === 'safe-mode-pw-form') {
      e.preventDefault();
      const pw = document.getElementById('sm-pw-input')?.value || '';
      try {
        await api.updateSettings({ safeMode: false, confirmPassword: pw });
        state.modal = null;
        await refreshState();
        toast('Advanced Mode active (Safe Mode OFF).');
      } catch (err) {
        if (state.modal) {
          state.modal.error = err.message || 'Incorrect password.';
          renderModal();
        }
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

    if (f.id === 'ha-install-component-form') {
      e.preventDefault();
      const targetConfigDir = document.getElementById('ha-config-dir')?.value?.trim() || '';
      const res = await api.haInstallCustomComponent(targetConfigDir);
      await loadHaOverview(true);
      toast(`Installed homelab_docker (${res.filesCopied} files) to ${res.installedPath}. Restart Home Assistant to load it.`);
      return;
    }

    if (f.id === 'ha-mqtt-form') {
      e.preventDefault();
      const mqttPasswordRaw = document.getElementById('ha-mqtt-pass')?.value || '';
      const payload = {
        mqtt: {
          enabled: Boolean(document.getElementById('ha-mqtt-enabled')?.checked),
          host: document.getElementById('ha-mqtt-host')?.value?.trim() || '127.0.0.1',
          port: Number(document.getElementById('ha-mqtt-port')?.value) || 1883,
          username: document.getElementById('ha-mqtt-user')?.value?.trim() || '',
          discoveryPrefix: document.getElementById('ha-mqtt-disc')?.value?.trim() || 'homeassistant',
          topicPrefix: document.getElementById('ha-mqtt-topic')?.value?.trim() || 'homelab',
        },
      };
      if (mqttPasswordRaw) payload.mqttPassword = mqttPasswordRaw;
      await api.haUpdateConfig(payload);
      await loadHaOverview(true);
      toast('MQTT Auto-Discovery settings saved.');
      return;
    }

    if (f.id === 'ha-health-form') {
      e.preventDefault();
      await api.haUpdateConfig({
        notifyService: document.getElementById('ha-notify-svc')?.value?.trim() || 'notify.persistent_notification',
        autoHeal: {
          enabled: Boolean(document.getElementById('ha-heal-enabled')?.checked),
          maxRestartsPer15m: Number(document.getElementById('ha-heal-max')?.value) || 3,
          notifyOnHeal: Boolean(document.getElementById('ha-heal-notify')?.checked),
        },
        alertThresholds: {
          diskPercent: Number(document.getElementById('ha-th-disk')?.value) || 85,
          ramPercent: Number(document.getElementById('ha-th-ram')?.value) || 90,
          cpuTempC: Number(document.getElementById('ha-th-cpu')?.value) || 78,
          driveTempC: Number(document.getElementById('ha-th-drive')?.value) || 50,
          notifyOnAlerts: Boolean(document.getElementById('ha-th-notify')?.checked),
        },
      });
      await loadHaOverview(true);
      toast('Health & self-healing settings saved.');
      return;
    }

    if (f.id === 'ha-connect-form') {
      e.preventDefault();
      const haUrl = document.getElementById('ha-url-input')?.value?.trim() || '';
      const haToken = document.getElementById('ha-token-input')?.value?.trim() || '';
      const payload = { haUrl };
      if (haToken) payload.haToken = haToken;
      await api.haUpdateConfig(payload);
      await Promise.all([loadHaOverview(false), loadHaEntities(true)]);
      toast(haUrl ? 'Home Assistant connection saved.' : 'Home Assistant URL cleared.');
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
        agentUrl: document.getElementById('n-agent-url')?.value.trim() || '',
        agentToken: document.getElementById('n-agent-token')?.value.trim() || '',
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
    void loadHaOverview(false);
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
