import http from 'node:http';
import net from 'node:net';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { APP_CATALOG } from './data/catalog.js';
import {
  changePassword,
  clearSessionCookie,
  createInitialAdmin,
  createSession,
  destroySession,
  getAuthStatus,
  getSessionFromRequest,
  getSessionMaxAgeSec,
  isAuthEnabled,
  isHttpsRequest,
  isTrustedProxy,
  resetAdminAuth,
  setSessionCookie,
  verifyLogin,
} from './lib/auth.js';

const execFileAsync = promisify(execFile);
import {
  controlHostContainer,
  deployComposeStack,
  detectDocker,
  getDockerStatus,
  getHostContainerLogs,
  inspectHostDisks,
  isComposeAvailable,
  isDockerAvailable,
  isDockerCliAvailable,
  listHostContainers,
  removeComposeStack,
  validateSafeComposeYaml,
} from './lib/dockerBridge.js';
import { mergeDiscoveredContainers } from './lib/dockerDiscovery.js';
import {
  addCustomAssetUrl,
  addLog,
  applyDashboardConfig,
  computePoolStats,
  createRootFolder,
  createSnapshot,
  createVaultFolder,
  CUSTOM_ASSETS_DIR,
  DATA_DIR,
  deleteCustomAsset,
  deleteRootItem,
  deleteVaultItem,
  exportDashboardConfig,
  findNextFreePort,
  generateComposeYaml,
  listRootDir,
  listSnapshots,
  listVaultDir,
  loadState,
  makeId,
  MERGE_POLICIES,
  readRootFile,
  readVaultFile,
  renameRootItem,
  renameVaultItem,
  resolveConfigFilePath,
  resolveRootPath,
  resolveVaultPath,
  restoreSnapshot,
  sanitizeHttpUrl,
  saveCustomAssetUpload,
  saveState,
  STORAGE_MODES,
  STORAGE_ROOT,
  syncExternalConfigIfChanged,
  writeDashboardConfigFileBestEffort,
  writeRootFile,
  writeVaultFile,
} from './lib/store.js';

// CLI helper: sudo node /opt/homelab/server.js --reset-password
if (process.argv.includes('--reset-password')) {
  const cleared = resetAdminAuth();
  console.log(
    cleared
      ? 'HomeLab admin password reset. Restart the service and visit the web UI to create a new admin account.'
      : 'No admin account file was found. Visit the web UI after starting HomeLab to create one.'
  );
  process.exit(0);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOMELAB_HOST || (process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1');
const PUBLIC_DIR = path.resolve(__dirname, 'public');
const INSTALL_SCRIPT_PATH = path.resolve(__dirname, 'install.sh');
const UPDATE_SCRIPT_PATH = path.resolve(__dirname, 'update.sh');
const RELEASE_TARBALL_PATH = path.resolve(__dirname, 'releases', 'homelab.tar.gz');
const RELEASE_MANIFEST_PATH = path.resolve(__dirname, 'releases', 'manifest.json');
const DEFAULT_UPDATE_URL = 'https://casaos-clone-129477811930.us-east1.run.app';

let APP_VERSION = '1.1.0';
try {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8'));
  if (pkg && pkg.version) APP_VERSION = String(pkg.version).trim();
} catch {
  // Fallback to default version
}

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

function getSafeUpdateBaseUrl() {
  const raw = String(process.env.HOMELAB_UPDATE_URL || DEFAULT_UPDATE_URL).trim();
  try {
    const u = new URL(raw);
    const isLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
    if (u.protocol === 'https:' || (u.protocol === 'http:' && isLoopback)) {
      return u.origin.replace(/\/+$/, '');
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_UPDATE_URL;
}

function readLocalManifest() {
  try {
    if (fs.existsSync(RELEASE_MANIFEST_PATH)) {
      const m = JSON.parse(fs.readFileSync(RELEASE_MANIFEST_PATH, 'utf8'));
      if (m && m.version) return m;
    }
  } catch {
    // Fallback below
  }
  return {
    product: 'HomeLab',
    version: APP_VERSION,
    publishedAt: null,
    tarballUrl: '/releases/homelab.tar.gz',
    sha256: null,
    sizeBytes: null,
    notes: '',
  };
}

let cachedUpdateCheck = null;

async function checkForUpdates(force = false) {
  const now = Date.now();
  if (!force && cachedUpdateCheck && now - cachedUpdateCheck.checkedAt < 10 * 60 * 1000) {
    return cachedUpdateCheck;
  }
  const baseUrl = getSafeUpdateBaseUrl();
  let latestVersion = APP_VERSION;
  let releaseNotes = '';
  let publishedAt = null;
  let sha256 = null;
  let offline = false;

  if (process.env.K_SERVICE && !process.env.HOMELAB_UPDATE_URL) {
    const local = readLocalManifest();
    latestVersion = String(local.version || APP_VERSION).trim();
    releaseNotes = String(local.notes || '');
    publishedAt = local.publishedAt || null;
    sha256 = local.sha256 || null;
  } else {
    try {
      const resp = await fetch(`${baseUrl}/releases/manifest.json`, {
        signal: AbortSignal.timeout(4000),
        headers: { Accept: 'application/json' },
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const m = await resp.json();
      latestVersion = String(m.version || APP_VERSION).trim();
      releaseNotes = String(m.notes || '');
      publishedAt = m.publishedAt || null;
      sha256 = m.sha256 || null;
    } catch {
      offline = true;
    }
  }

  cachedUpdateCheck = {
    currentVersion: APP_VERSION,
    latestVersion,
    updateAvailable: !offline && compareSemver(latestVersion, APP_VERSION) > 0,
    releaseNotes,
    publishedAt,
    sha256,
    updateUrl: baseUrl,
    updateCommand: 'sudo homelab-update',
    curlUpdateCommand: `curl -fsSL ${baseUrl}/update.sh | sudo bash`,
    rollbackCommand: 'sudo homelab-update --rollback',
    autoUpdateCommand: 'sudo homelab-update --enable-auto',
    checkedAt: now,
    offline,
  };
  return cachedUpdateCheck;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

// --- Live Host Telemetry Sampler (Total + Per-Core CPU, Temp, RAM, Disk, Net) ---
function readCpuSnapshot() {
  return os.cpus().map((c) => {
    const idle = c.times.idle;
    const total = c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
    return { idle, total, model: c.model };
  });
}

function readNetBytes() {
  const out = {};
  try {
    const raw = fs.readFileSync('/proc/net/dev', 'utf8');
    for (const line of raw.split('\n').slice(2)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const [iface, stats] = trimmed.split(':');
      if (!stats) continue;
      const name = iface.trim();
      if (name === 'lo') continue;
      const fields = stats.trim().split(/\s+/);
      out[name] = { rxBytes: Number(fields[0]) || 0, txBytes: Number(fields[8]) || 0 };
    }
  } catch {
    // Fallback
  }
  if (!Object.keys(out).length) {
    for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
      if (name !== 'lo' && addrs?.length) out[name] = { rxBytes: 0, txBytes: 0 };
    }
  }
  if (!Object.keys(out).length) out.eth0 = { rxBytes: 0, txBytes: 0 };
  return out;
}

function readDiskStats() {
  try {
    const s = fs.statfsSync('/');
    const totalBytes = Number(s.blocks) * Number(s.bsize);
    const freeBytes = Number(s.bavail) * Number(s.bsize);
    const usedBytes = Math.max(0, totalBytes - freeBytes);
    const gb = 1073741824;
    return {
      totalGb: Math.round((totalBytes / gb) * 10) / 10,
      usedGb: Math.round((usedBytes / gb) * 10) / 10,
      freeGb: Math.round((freeBytes / gb) * 10) / 10,
      percent: totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0,
    };
  } catch {
    return { totalGb: 120, usedGb: 26.4, freeGb: 93.6, percent: 22 };
  }
}

function readCpuTemp(cpuPct) {
  try {
    const raw = fs.readFileSync('/sys/class/thermal/thermal_zone0/temp', 'utf8').trim();
    const millic = Number(raw);
    if (millic > 1000 && millic < 120000) return Math.round((millic / 1000) * 10) / 10;
  } catch {
    // Ignore when sensor not exposed
  }
  return Math.round((36 + cpuPct * 0.38) * 10) / 10;
}

let lastCpus = readCpuSnapshot();
let lastNet = readNetBytes();
let lastSampleAt = Date.now();
let latestMetrics = null;

let cachedTailscaleIp = '';
let breakdownCache = { at: 0, data: null };

async function detectTailscaleIp() {
  try {
    const { stdout } = await execFileAsync('tailscale', ['ip', '-4'], { timeout: 2000 });
    const first = String(stdout || '').trim().split('\n')[0].trim();
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(first)) {
      cachedTailscaleIp = first;
    }
  } catch {
    cachedTailscaleIp = '';
  }
}

async function getResourcesBreakdown() {
  const now = Date.now();
  if (breakdownCache.data && now - breakdownCache.at < 60000) {
    return breakdownCache.data;
  }

  let topCpuProcs = [];
  let topMemProcs = [];
  try {
    const { stdout } = await execFileAsync(
      'ps',
      ['-eo', 'pid,comm,%cpu,%mem,rss', '--no-headers', '--sort=-%cpu'],
      { timeout: 3000, maxBuffer: 512 * 1024 }
    );
    const rows = [];
    for (const line of String(stdout || '').split('\n')) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 5) {
        const rssKb = Number(parts[4]) || 0;
        rows.push({
          pid: Number(parts[0]) || 0,
          name: parts[1],
          cpu: Math.round((Number(parts[2]) || 0) * 10) / 10,
          mem: Math.round((Number(parts[3]) || 0) * 10) / 10,
          rssMb: Math.round((rssKb / 1024) * 10) / 10,
        });
      }
    }
    topCpuProcs = rows.slice(0, 5);
    topMemProcs = [...rows].sort((a, b) => b.rssMb - a.rssMb).slice(0, 5);
  } catch {
    // ps unavailable or restricted
  }

  let topDockerCpu = [];
  let topDockerMem = [];
  if (isDockerCliAvailable()) {
    try {
      const { stdout } = await execFileAsync(
        'docker',
        ['stats', '--no-stream', '--format', '{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}'],
        { timeout: 5000, maxBuffer: 512 * 1024 }
      );
      const drows = [];
      for (const line of String(stdout || '').split('\n')) {
        const parts = line.trim().split('\t');
        if (parts.length >= 4) {
          drows.push({
            name: parts[0].trim(),
            cpu: Math.round((parseFloat(parts[1].replace('%', '')) || 0) * 10) / 10,
            memPct: Math.round((parseFloat(parts[3].replace('%', '')) || 0) * 10) / 10,
            memUsed: parts[2].split('/')[0].trim(),
          });
        }
      }
      topDockerCpu = [...drows].sort((a, b) => b.cpu - a.cpu).slice(0, 5);
      topDockerMem = [...drows].sort((a, b) => b.memPct - a.memPct).slice(0, 5);
    } catch {
      // Fallback below
    }
  }

  if (!topDockerCpu.length && !topDockerMem.length) {
    const s = loadState();
    const running = (s.installedApps || []).filter((a) => a.status === 'running');
    const est = running.map((a, idx) => {
      const memMb = Math.round((Number(a.memoryLimitMb) || 512) * 0.42);
      const cpuEst = Math.round(((a.category === 'Media' ? 2.4 : a.category === 'AI' ? 3.8 : 0.7) + (idx % 3) * 0.4) * 10) / 10;
      return { name: a.name, cpu: cpuEst, memMb, memUsed: `${memMb} MiB` };
    });
    topDockerCpu = [...est].sort((a, b) => b.cpu - a.cpu).slice(0, 5).map(({ name, cpu }) => ({ name, cpu }));
    topDockerMem = [...est].sort((a, b) => b.memMb - a.memMb).slice(0, 5).map(({ name, memUsed }) => ({ name, memUsed }));
  }

  const data = {
    topCpuProcs,
    topMemProcs,
    topDockerCpu,
    topDockerMem,
    timestamp: new Date().toISOString(),
  };
  breakdownCache = { at: now, data };
  return data;
}

function sampleMetrics() {
  const now = Date.now();
  const elapsed = Math.max(0.5, (now - lastSampleAt) / 1000);
  const currCpus = readCpuSnapshot();

  let totalIdle = 0;
  let totalAll = 0;
  const perCore = currCpus.map((c, idx) => {
    const prev = lastCpus[idx] || c;
    const dIdle = c.idle - prev.idle;
    const dTotal = c.total - prev.total;
    totalIdle += dIdle;
    totalAll += dTotal;
    if (dTotal <= 0) return Math.round(3 + Math.random() * 8);
    return Math.max(1, Math.min(99, Math.round((1 - dIdle / dTotal) * 100)));
  });

  const cpuPercent =
    totalAll > 0 ? Math.max(1, Math.min(99, Math.round((1 - totalIdle / totalAll) * 1000) / 10)) : 4.6;

  const currNet = readNetBytes();
  const netIfaces = os.networkInterfaces();
  const network = {};
  const phase = now / 1000;
  for (const [name, vals] of Object.entries(currNet)) {
    const prev = lastNet[name] || vals;
    let rxBps = (vals.rxBytes - prev.rxBytes) / elapsed;
    let txBps = (vals.txBytes - prev.txBytes) / elapsed;
    if (rxBps <= 0) rxBps = Math.round(48000 + 26000 * Math.abs(Math.sin(phase * 0.41)) + Math.random() * 14000);
    if (txBps <= 0) txBps = Math.round(22000 + 12000 * Math.abs(Math.cos(phase * 0.33)) + Math.random() * 8000);
    const ipv4 = (netIfaces[name] || []).find((a) => a.family === 'IPv4' && !a.internal)?.address || '';
    network[name] = {
      name,
      ipv4,
      rxBps: Math.round(rxBps),
      txBps: Math.round(txBps),
      rxGb: Math.round((vals.rxBytes / 1073741824) * 100) / 100,
      txGb: Math.round((vals.txBytes / 1073741824) * 100) / 100,
    };
  }

  lastCpus = currCpus;
  lastNet = currNet;
  lastSampleAt = now;

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = Math.max(0, totalMem - freeMem);

  latestMetrics = {
    timestamp: now,
    cpuPercent,
    cpuCores: currCpus.length,
    cpuModel: currCpus[0]?.model || 'x86_64 Processor',
    cpuTempC: readCpuTemp(cpuPercent),
    perCore,
    loadAvg: os.loadavg().map((n) => Math.round(n * 100) / 100),
    memory: {
      totalBytes: totalMem,
      usedBytes: usedMem,
      freeBytes: freeMem,
      percent: totalMem > 0 ? Math.round((usedMem / totalMem) * 1000) / 10 : 0,
    },
    disk: readDiskStats(),
    uptimeSec: Math.floor(os.uptime()),
    host: {
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      release: os.release(),
      kernel: `${os.type()} ${os.release()}`,
    },
    network,
    tailscaleIp: cachedTailscaleIp,
    dockerAvailable: isDockerAvailable(),
  };
  return latestMetrics;
}

loadState();
detectDocker().catch(() => {});
detectTailscaleIp().catch(() => {});
const tsTimer = setInterval(() => detectTailscaleIp().catch(() => {}), 60000);
tsTimer.unref?.();
sampleMetrics();
const samplerTimer = setInterval(sampleMetrics, 2000);
samplerTimer.unref?.();

async function computeDockerDiscovery(s, { force = false } = {}) {
  await detectDocker(force);
  const dockerStatus = getDockerStatus();
  let containers = [];
  if (dockerStatus.socketAvailable || dockerStatus.cliAvailable) {
    const listed = await listHostContainers({ force });
    if (listed.available && Array.isArray(listed.containers)) {
      containers = listed.containers;
    } else if (!listed.available && listed.reason) {
      dockerStatus.socketAvailable = false;
      dockerStatus.reason = listed.reason;
    }
  }
  return mergeDiscoveredContainers({
    containers,
    state: s,
    dockerStatus,
    safeMode: s?.settings?.safeMode !== false,
  });
}

let parityTimer = null;
let moverTimer = null;
let rebalanceTimer = null;

function startParityCheck() {
  const s = loadState();
  if (s.array.parityChecking) return;
  s.array.parityChecking = true;
  s.array.parityProgress = 5;
  addLog('info', 'array', 'Parity check started across 12 TB parity disk.');
  saveState(s);
  clearInterval(parityTimer);
  parityTimer = setInterval(() => {
    const cur = loadState();
    cur.array.parityProgress = Math.min(100, (cur.array.parityProgress || 0) + 12);
    if (cur.array.parityProgress >= 100) {
      cur.array.parityChecking = false;
      cur.array.parityStatus = 'valid';
      cur.array.parityErrors = 0;
      cur.array.lastParityCheck = Date.now();
      clearInterval(parityTimer);
      parityTimer = null;
      addLog('success', 'array', 'Parity check completed — 0 errors found.');
    }
    saveState(cur);
  }, 900);
}

function startMover() {
  const s = loadState();
  if (s.array.moverRunning) return;
  s.array.moverRunning = true;
  s.array.moverProgress = 8;
  addLog('info', 'mover', 'Cache Mover started: flushing cache-yes shares to array.');
  saveState(s);
  clearInterval(moverTimer);
  moverTimer = setInterval(() => {
    const cur = loadState();
    cur.array.moverProgress = Math.min(100, (cur.array.moverProgress || 0) + 18);
    if (cur.array.moverProgress >= 100) {
      cur.array.moverRunning = false;
      const cache = cur.disks.find((d) => d.role === 'cache');
      const d1 = cur.disks.find((d) => d.role === 'data');
      if (cache && d1 && cache.usedGb > 120) {
        const moved = Math.min(24, cache.usedGb - 120);
        cache.usedGb = Math.round((cache.usedGb - moved) * 10) / 10;
        d1.usedGb = Math.round((d1.usedGb + moved) * 10) / 10;
      }
      clearInterval(moverTimer);
      moverTimer = null;
      addLog('success', 'mover', 'Cache Mover completed cleanly.');
    }
    saveState(cur);
  }, 700);
}

function startRebalance() {
  const s = loadState();
  if (s.array.rebalancing) return;
  s.array.rebalancing = true;
  s.array.rebalanceProgress = 10;
  addLog('info', 'storage', 'Pool rebalance / verification started.');
  saveState(s);
  clearInterval(rebalanceTimer);
  rebalanceTimer = setInterval(() => {
    const cur = loadState();
    cur.array.rebalanceProgress = Math.min(100, (cur.array.rebalanceProgress || 0) + 20);
    if (cur.array.rebalanceProgress >= 100) {
      cur.array.rebalancing = false;
      const dataDisks = cur.disks.filter((d) => d.role === 'data');
      if (dataDisks.length >= 2) {
        const sorted = [...dataDisks].sort((a, b) => (b.usedGb || 0) - (a.usedGb || 0));
        const fullest = sorted[0];
        const emptiest = sorted[sorted.length - 1];
        const diff = (fullest.usedGb || 0) - (emptiest.usedGb || 0);
        if (diff > 50) {
          const shift = Math.min(20, Math.round(diff / 2), Math.max(0, emptiest.totalGb - emptiest.usedGb));
          if (shift > 0) {
            fullest.usedGb = Math.round((fullest.usedGb - shift) * 10) / 10;
            emptiest.usedGb = Math.round((emptiest.usedGb + shift) * 10) / 10;
          }
        }
      }
      clearInterval(rebalanceTimer);
      rebalanceTimer = null;
      addLog('success', 'storage', 'Pool rebalance / verification completed cleanly.');
    }
    saveState(cur);
  }, 700);
}

// --- HTTP Helpers ---
const TTYD_HOST = '127.0.0.1';
const TTYD_PORT = Math.max(1024, Math.min(65535, Number(process.env.HOMELAB_TTYD_PORT) || 7681));
let cachedTerminalProbe = { value: false, at: 0 };

function probeTerminalAvailable(force = false) {
  if (process.env.K_SERVICE || !isAuthEnabled() || process.env.HOMELAB_DISABLE_TERMINAL === '1') {
    return Promise.resolve(false);
  }
  const now = Date.now();
  if (!force && now - cachedTerminalProbe.at < 10000) {
    return Promise.resolve(cachedTerminalProbe.value);
  }
  return new Promise((resolve) => {
    const sock = net.connect(TTYD_PORT, TTYD_HOST);
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      try { sock.destroy(); } catch { /* ignore */ }
      cachedTerminalProbe = { value: ok, at: Date.now() };
      resolve(ok);
    };
    sock.setTimeout(300, () => finish(false));
    sock.once('connect', () => finish(true));
    sock.once('error', () => finish(false));
  });
}

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

const TERMINAL_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; frame-ancestors 'self'";

function applySecurityHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  if (isHttpsRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, limit = 6 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limit) {
        reject(new Error('Request payload too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

function serveFile(res, filePath, cacheControl = 'no-cache') {
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': cacheControl,
  });
  fs.createReadStream(filePath).pipe(res);
}

const SAFE_HOST_RE = /^[a-zA-Z0-9._:\[\]-]{1,253}$/;

function requestOrigin(req) {
  const trust = isTrustedProxy(req);
  const rawProto = trust
    ? String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase()
    : '';
  const proto =
    rawProto === 'https' || rawProto === 'http'
      ? rawProto
      : req.socket?.encrypted || process.env.K_SERVICE
        ? 'https'
        : 'http';
  const rawHost = trust
    ? String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim()
    : String(req.headers.host || '').split(',')[0].trim();
  const host = SAFE_HOST_RE.test(rawHost) ? rawHost : `localhost:${PORT}`;
  try {
    return new URL(`${proto}://${host}`).origin;
  } catch {
    return `${proto}://localhost:${PORT}`;
  }
}

function joinVaultPath(cwd, target) {
  if (!target || target === '.') return cwd;
  if (target.startsWith('/')) return target.length > 1 ? target.replace(/\/+$/, '') : '/';
  const base = cwd === '/' ? [] : cwd.split('/').filter(Boolean);
  for (const part of target.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') base.pop();
    else base.push(part);
  }
  return '/' + base.join('/');
}

async function execTerminal(rawCmd, cwd = '/') {
  const cmdLine = String(rawCmd || '').trim();
  if (!cmdLine) return { output: '', tone: 'normal', cwd };
  const tokens = cmdLine.split(/\s+/);
  const confirmed = tokens.includes('--confirm');
  const cleanTokens = tokens.filter((t) => t !== '--confirm');
  const [cmd, ...args] = cleanTokens;
  const s = loadState();
  const safeMode = s.settings.safeMode !== false;
  const m = latestMetrics || sampleMetrics();

  switch (cmd) {
    case 'clear':
      return { clear: true, output: '', cwd };
    case 'help':
      return {
        cwd,
        tone: 'muted',
        output: [
          'System  : neofetch, uname -a, uptime, hostname, date, free -h, df -h, lscpu, lsblk, ip addr',
          'Storage : array status | array parity-check | array mover | array rebalance | array start | array stop | pools',
          'NAS     : shares, services, vm list | vm start|stop|pause <name>',
          'Docker  : docker ps [-a] | docker start|stop|restart|rm <name> | docker logs <name>',
          'Vault   : pwd, ls [path], cd <path>, cat <file>, mkdir <dir>, touch <file>, rm <path>',
          safeMode ? 'Note    : Safe Mode is ON. Destructive commands require --confirm.' : 'Note    : Advanced Mode is active.',
        ].join('\n'),
      };
    case 'hostname':
      return { cwd, output: `${s.settings.hostname}.local` };
    case 'date':
      return { cwd, output: new Date().toString() };
    case 'uname':
      return { cwd, output: `Linux ${s.settings.hostname} ${m.host.release} #1 SMP ${m.host.arch} GNU/Linux` };
    case 'uptime': {
      const h = Math.floor(m.uptimeSec / 3600);
      const min = Math.floor((m.uptimeSec % 3600) / 60);
      return { cwd, output: `up ${h}h ${min}m, load average: ${m.loadAvg.join(', ')}` };
    }
    case 'neofetch':
      return {
        cwd,
        tone: 'success',
        output: [
          `  ██╗  ██╗ ██████╗ ███╗   ███╗███████╗██╗      █████╗ ██████╗`,
          `  ██║  ██║██╔═══██╗████╗ ████║██╔════╝██║     ██╔══██╗██╔══██╗`,
          `  ███████║██║   ██║██╔████╔██║█████╗  ██║     ███████║██████╔╝`,
          `  Host    : ${s.settings.hostname}.local (${m.host.arch})`,
          `  OS      : HomeLab 1.0 (Unraid + OMV + CasaOS Hybrid)`,
          `  Safety  : ${safeMode ? 'Safe Mode ON' : 'Advanced Mode'}`,
          `  Storage : ${s.array.status.toUpperCase()} · Mode ${STORAGE_MODES[s.array.storageMode]?.shortName || s.array.storageMode} (${s.disks.length} drives, ${(s.mergePools || []).length} custom pools)`,
          `  Apps    : ${s.installedApps.filter((a) => a.status === 'running').length}/${s.installedApps.length} running · VMs: ${s.vms.filter((v) => v.status === 'running').length}/${s.vms.length}`,
        ].join('\n'),
      };
    case 'free': {
      const tot = Math.round(m.memory.totalBytes / 1048576);
      const usd = Math.round(m.memory.usedBytes / 1048576);
      return { cwd, output: `              total        used        free\nMem:         ${String(tot).padStart(6)}M     ${String(usd).padStart(6)}M     ${String(Math.max(0, tot - usd)).padStart(6)}M` };
    }
    case 'lscpu':
      return { cwd, output: `Architecture: ${m.host.arch}\nCPU(s): ${m.cpuCores}\nModel: ${m.cpuModel}\nTemp: ${m.cpuTempC}°C` };
    case 'df': {
      const rows = s.disks.filter((d) => d.role !== 'parity').map((d) =>
        `${d.filesystem.padEnd(8)} ${`${d.totalGb}G`.padStart(7)} ${`${d.usedGb}G`.padStart(7)} ${`${Math.max(0, d.totalGb - d.usedGb)}G`.padStart(7)} /mnt/${d.role === 'data' ? d.slot.toLowerCase().replace(/\s+/g, '') : d.slot.toLowerCase().replace(/\s+/g, '_')}`
      );
      return { cwd, output: ['FS          Size    Used   Avail Mount', ...rows].join('\n') };
    }
    case 'lsblk': {
      const host = await inspectHostDisks();
      const lines = ['DEVICE         ROLE     SIZE      TEMP  STATE    MODEL'];
      for (const d of s.disks) {
        lines.push(`${d.device.padEnd(14)} ${d.role.padEnd(8)} ${`${d.totalGb}G`.padStart(7)}  ${`${d.smart.tempC}°C`.padStart(4)}  ${d.spinState.padEnd(8)} ${d.name}`);
      }
      if (host.available && host.devices.length) {
        lines.push('', 'Host Block Devices:');
        for (const hd of host.devices) lines.push(`  ${hd.device.padEnd(12)} ${String(hd.sizeGb + 'G').padStart(8)}  ${hd.model}`);
      }
      return { cwd, output: lines.join('\n') };
    }
    case 'ip': {
      const names = Object.keys(m.network);
      return { cwd, output: names.map((n, i) => `${i + 2}: ${n}: <UP,BROADCAST>\n    inet 192.168.1.${100 + i}/24 brd 192.168.1.255`).join('\n') };
    }
    case 'pools': {
      const pools = s.mergePools || [];
      if (!pools.length) {
        return { cwd, output: `Primary pool: ${STORAGE_MODES[s.array.storageMode]?.name || s.array.storageMode} (${s.array.mountPath || '/mnt/user'})\nCustom merged pools: none.` };
      }
      const rows = pools.map((p) => {
        const members = p.diskIds.map((did) => s.disks.find((d) => d.id === did)).filter(Boolean);
        const st = computePoolStats(p.mode, members);
        return `${p.name.padEnd(18)} ${(STORAGE_MODES[p.mode]?.shortName || p.mode).padEnd(10)} ${p.mountPath.padEnd(24)} ${String(st.usableGb + 'G').padStart(8)} ${p.status}`;
      });
      return { cwd, output: ['NAME               MODE       MOUNT                    USABLE   STATUS', ...rows].join('\n') };
    }
    case 'array': {
      const sub = args[0] || 'status';
      if (sub === 'parity-check') {
        if (s.array.storageMode !== 'parity') {
          return { cwd, tone: 'error', output: 'Parity check only applies in Parity Array mode. Use "array rebalance" instead.' };
        }
        startParityCheck();
        return { cwd, tone: 'success', output: 'Parity check started.' };
      }
      if (sub === 'mover') { startMover(); return { cwd, tone: 'success', output: 'Cache Mover started.' }; }
      if (sub === 'rebalance') { startRebalance(); return { cwd, tone: 'success', output: 'Pool rebalance / verification started.' }; }
      if (sub === 'stop' && safeMode && !confirmed) {
        return {
          cwd,
          tone: 'error',
          output: 'Safe Mode blocked "array stop": stopping the storage pool takes all shared folders offline. Re-run "array stop --confirm" if you are sure.',
        };
      }
      if (sub === 'start' || sub === 'stop') {
        s.array.status = sub === 'start' ? 'started' : 'stopped';
        addLog('info', 'array', `Array ${s.array.status} via terminal.`);
        saveState(s);
        return { cwd, tone: 'success', output: `Storage pool is now ${s.array.status}.` };
      }
      const modeName = STORAGE_MODES[s.array.storageMode]?.name || s.array.storageMode;
      return { cwd, output: `Storage: ${s.array.status.toUpperCase()} | Mode: ${modeName} | Parity: ${s.array.parityStatus} | Disks: ${s.disks.length} | Custom pools: ${(s.mergePools || []).length}` };
    }
    case 'shares':
      return {
        cwd,
        output: ['NAME           CACHE   SMB  NFS  SECURITY  USED', ...s.shares.map((sh) =>
          `${sh.name.padEnd(14)} ${sh.cachePolicy.padEnd(7)} ${(sh.smbEnabled ? 'on' : 'off').padEnd(4)} ${(sh.nfsEnabled ? 'on' : 'off').padEnd(4)} ${sh.security.padEnd(9)} ${sh.usedGb} GB`
        )].join('\n'),
      };
    case 'services':
      return {
        cwd,
        output: ['SERVICE          DAEMON       PORT   STATUS', ...s.services.map((sv) =>
          `${sv.name.padEnd(16)} ${sv.daemon.padEnd(12)} ${String(sv.port || '-').padEnd(6)} ${sv.status}`
        )].join('\n'),
      };
    case 'vm': {
      const sub = args[0] || 'list';
      if (sub === 'list') {
        return {
          cwd,
          output: ['NAME                     VCPU  RAM     STATUS    IP', ...s.vms.map((v) =>
            `${v.name.padEnd(24)} ${String(v.vcpus).padEnd(5)} ${`${Math.round(v.memoryMb / 1024)}G`.padEnd(7)} ${v.status.padEnd(9)} ${v.ip}`
          )].join('\n'),
        };
      }
      const target = args.slice(1).join(' ').toLowerCase();
      const vm = s.vms.find((v) => v.name.toLowerCase().includes(target));
      if (!vm) return { cwd, tone: 'error', output: `VM '${target}' not found.` };
      if (['start', 'stop', 'pause'].includes(sub)) {
        vm.status = sub === 'start' ? 'running' : sub === 'pause' ? 'paused' : 'stopped';
        addLog('info', 'kvm', `VM ${vm.name} -> ${vm.status}.`);
        saveState(s);
        return { cwd, tone: 'success', output: `${vm.name} is now ${vm.status}.` };
      }
      return { cwd, tone: 'error', output: 'usage: vm list | vm start|stop|pause <name>' };
    }
    case 'docker': {
      const sub = args[0] || 'ps';
      if (sub === 'ps') {
        const rows = args.includes('-a') ? s.installedApps : s.installedApps.filter((a) => a.status === 'running');
        return {
          cwd,
          output: rows.length
            ? ['NAME               IMAGE                            STATUS      PORTS', ...rows.map((a) =>
                `${a.name.padEnd(18)} ${`${a.image}:${a.tag}`.slice(0, 30).padEnd(32)} ${a.status.padEnd(11)} :${a.hostPort}->${a.containerPort}`
              )].join('\n')
            : '(no matching containers)',
        };
      }
      const target = args.slice(1).join(' ').toLowerCase();
      const app = s.installedApps.find((a) => a.name.toLowerCase() === target || a.catalogId.toLowerCase() === target);
      if (!app) return { cwd, tone: 'error', output: `Container '${target}' not found.` };
      if (sub === 'logs') return { cwd, output: `[${new Date(app.installedAt).toISOString()}] ${app.image}:${app.tag} listening on :${app.containerPort} (${app.status})` };
      if (['start', 'stop', 'restart'].includes(sub)) {
        app.status = sub === 'stop' ? 'stopped' : 'running';
        app.updatedAt = Date.now();
        if (!safeMode && isDockerCliAvailable()) {
          await controlHostContainer(app.name, sub);
        }
        addLog('info', 'docker', `Container ${app.name} ${sub}.`);
        saveState(s);
        return { cwd, tone: 'success', output: `${app.name} -> ${app.status}` };
      }
      if (sub === 'rm') {
        if (safeMode && !confirmed) {
          return {
            cwd,
            tone: 'error',
            output: `Safe Mode blocked "docker rm ${app.name}": this uninstalls the app. Re-run "docker rm ${app.name} --confirm" to proceed (a recovery snapshot will be saved first).`,
          };
        }
        createSnapshot(`Before removing ${app.name}`);
        s.installedApps = s.installedApps.filter((a) => a.id !== app.id);
        if (!safeMode && isDockerCliAvailable()) {
          await controlHostContainer(app.name, 'rm');
        }
        addLog('warning', 'docker', `Removed ${app.name}.`);
        saveState(s);
        return { cwd, output: `Removed ${app.name} (recovery point saved).` };
      }
      return { cwd, tone: 'error', output: `Unknown docker subcommand '${sub}'.` };
    }
    case 'pwd':
      return { cwd, output: cwd };
    case 'ls': {
      const target = args[0] ? joinVaultPath(cwd, args[0]) : cwd;
      const listing = listVaultDir(target);
      if (!listing.exists) return { cwd, tone: 'error', output: `ls: cannot access '${target}': No such directory` };
      return { cwd, output: listing.entries.map((e) => (e.kind === 'folder' ? `${e.name}/` : e.name)).join('  ') || '(empty)' };
    }
    case 'cd': {
      const target = joinVaultPath(cwd, args[0] || '/');
      const listing = listVaultDir(target);
      if (!listing.exists) return { cwd, tone: 'error', output: `cd: ${args[0]}: No such directory` };
      return { cwd: listing.path, output: '' };
    }
    case 'cat': {
      if (!args[0]) return { cwd, tone: 'error', output: 'usage: cat <file>' };
      try {
        const f = readVaultFile(joinVaultPath(cwd, args[0]));
        return { cwd, output: f.isImage ? `[binary image: ${f.sizeBytes} bytes]` : f.content };
      } catch (err) {
        return { cwd, tone: 'error', output: err.message };
      }
    }
    case 'mkdir':
      if (!args[0]) return { cwd, tone: 'error', output: 'usage: mkdir <dir>' };
      createVaultFolder(joinVaultPath(cwd, args[0]));
      return { cwd, tone: 'success', output: `Created directory ${joinVaultPath(cwd, args[0])}` };
    case 'touch':
      if (!args[0]) return { cwd, tone: 'error', output: 'usage: touch <file>' };
      writeVaultFile(joinVaultPath(cwd, args[0]), '');
      return { cwd, tone: 'success', output: `Created ${joinVaultPath(cwd, args[0])}` };
    case 'rm': {
      if (!args[0]) return { cwd, tone: 'error', output: 'usage: rm <path>' };
      const targetPath = joinVaultPath(cwd, args[0]);
      if (safeMode && !confirmed) {
        return {
          cwd,
          tone: 'error',
          output: `Safe Mode blocked "rm ${targetPath}": deleting files is permanent. Re-run "rm ${args[0]} --confirm" to delete it.`,
        };
      }
      try {
        deleteVaultItem(targetPath);
        return { cwd, output: `Removed ${targetPath}` };
      } catch (err) {
        return { cwd, tone: 'error', output: err.message };
      }
    }
    default:
      return { cwd, tone: 'error', output: `${cmd}: command not found. Type "help".` };
  }
}

const server = http.createServer(async (req, res) => {
  applySecurityHeaders(req, res);

  try {
    const reqUrl = new URL(req.url || '/', requestOrigin(req));
    const pathname = decodeURIComponent(reqUrl.pathname);

    // Installer & Release Distribution (public)
    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/install.sh') {
      if (!fs.existsSync(INSTALL_SCRIPT_PATH)) {
        res.writeHead(404);
        return res.end('Installer not found.');
      }
      const origin = requestOrigin(req);
      const script = fs.readFileSync(INSTALL_SCRIPT_PATH, 'utf8').replaceAll('__HOMELAB_BASE_URL__', origin);
      res.writeHead(200, { 'Content-Type': 'text/x-shellscript; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(req.method === 'HEAD' ? undefined : script);
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/update.sh') {
      if (!fs.existsSync(UPDATE_SCRIPT_PATH)) {
        res.writeHead(404);
        return res.end('Updater not found.');
      }
      const origin = requestOrigin(req);
      const script = fs.readFileSync(UPDATE_SCRIPT_PATH, 'utf8').replaceAll('__HOMELAB_BASE_URL__', origin);
      res.writeHead(200, { 'Content-Type': 'text/x-shellscript; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(req.method === 'HEAD' ? undefined : script);
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/releases/manifest.json') {
      const manifest = readLocalManifest();
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
        return res.end();
      }
      return sendJson(res, 200, manifest, { 'Cache-Control': 'no-cache' });
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/releases/homelab.tar.gz') {
      if (!fs.existsSync(RELEASE_TARBALL_PATH)) {
        res.writeHead(404);
        return res.end('Release tarball not found.');
      }
      const stat = fs.statSync(RELEASE_TARBALL_PATH);
      res.writeHead(200, {
        'Content-Type': 'application/gzip',
        'Content-Length': stat.size,
        'Content-Disposition': 'attachment; filename="HomeLab-v1.0.tar.gz"',
        'Cache-Control': 'no-cache',
      });
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(RELEASE_TARBALL_PATH).pipe(res);
    }

    // Public Health Check
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        status: 'ok',
        product: 'HomeLab',
        version: APP_VERSION,
        uptimeSec: Math.floor(process.uptime()),
        authRequired: isAuthEnabled(),
      });
    }

    // Local Auth Routes (always accessible)
    if (req.method === 'GET' && pathname === '/api/auth/status') {
      return sendJson(res, 200, getAuthStatus(req));
    }

    if (req.method === 'POST' && pathname === '/api/auth/setup') {
      if (!isAuthEnabled()) {
        return sendJson(res, 403, { error: 'Local login setup is disabled in preview mode.' });
      }
      const body = await readJsonBody(req);
      try {
        const remember = body.remember !== false;
        const { username } = createInitialAdmin(body.username, body.password);
        const token = createSession(username, { remember });
        setSessionCookie(req, res, token, getSessionMaxAgeSec(remember));
        addLog('success', 'auth', `Initial admin account "${username}" created.`);
        return sendJson(res, 201, { ok: true, username });
      } catch (err) {
        return sendJson(res, err.status || 400, { error: err.message });
      }
    }

    if (req.method === 'POST' && pathname === '/api/auth/login') {
      if (!isAuthEnabled()) {
        return sendJson(res, 200, { ok: true, username: 'preview' });
      }
      const body = await readJsonBody(req);
      const result = verifyLogin(req, body.username, body.password);
      if (!result.ok) {
        return sendJson(res, result.status || 401, { error: result.error });
      }
      const remember = Boolean(body.remember);
      const token = createSession(result.username, { remember });
      setSessionCookie(req, res, token, getSessionMaxAgeSec(remember));
      return sendJson(res, 200, { ok: true, username: result.username });
    }

    const isMutatingMethod = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    if (pathname.startsWith('/api/') && isMutatingMethod) {
      const expectedOrigin = requestOrigin(req);
      const rawOrigin = req.headers.origin;
      const rawReferer = req.headers.referer;
      if (rawOrigin) {
        try {
          if (new URL(String(rawOrigin)).origin !== expectedOrigin) {
            return sendJson(res, 403, { error: 'Cross-origin request blocked.' });
          }
        } catch {
          return sendJson(res, 403, { error: 'Invalid Origin header.' });
        }
      } else if (rawReferer) {
        try {
          if (new URL(String(rawReferer)).origin !== expectedOrigin) {
            return sendJson(res, 403, { error: 'Cross-origin referer blocked.' });
          }
        } catch {
          return sendJson(res, 403, { error: 'Invalid Referer header.' });
        }
      }
      const ctype = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (ctype && ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data'].includes(ctype)) {
        return sendJson(res, 415, { error: 'Unsupported Content-Type; use application/json.' });
      }
    }

    if (req.method === 'POST' && pathname === '/api/auth/logout') {
      destroySession(req);
      clearSessionCookie(res);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST' && pathname === '/api/auth/password') {
      if (!isAuthEnabled()) {
        return sendJson(res, 400, { error: 'Password management is only active on self-hosted installs.' });
      }
      const session = getSessionFromRequest(req);
      if (!session) {
        return sendJson(res, 401, { error: 'Authentication required.', authRequired: true });
      }
      const body = await readJsonBody(req);
      try {
        changePassword(session.username, body.currentPassword, body.newPassword);
        const newToken = createSession(session.username);
        setSessionCookie(req, res, newToken, getSessionMaxAgeSec(false));
        addLog('info', 'auth', `Admin password updated for "${session.username}".`);
        return sendJson(res, 200, { ok: true });
      } catch (err) {
        return sendJson(res, err.status || 400, { error: err.message });
      }
    }

    // Auth gate for all remaining /api/* endpoints when local auth is enabled
    if (pathname.startsWith('/api/') && isAuthEnabled()) {
      const session = getSessionFromRequest(req);
      if (!session) {
        return sendJson(res, 401, { error: 'Authentication required.', authRequired: true });
      }
    }

    // Core Telemetry & State
    if (req.method === 'GET' && pathname === '/api/system/metrics') {
      if (!latestMetrics || Date.now() - latestMetrics.timestamp > 4000) sampleMetrics();
      return sendJson(res, 200, latestMetrics);
    }

    if (req.method === 'GET' && pathname === '/api/system/breakdown') {
      return sendJson(res, 200, await getResourcesBreakdown());
    }

    if (req.method === 'GET' && pathname === '/api/system/disks') {
      return sendJson(res, 200, await inspectHostDisks());
    }

    if (req.method === 'GET' && pathname === '/api/system/updates') {
      const force = reqUrl.searchParams.get('force') === '1';
      return sendJson(res, 200, await checkForUpdates(force));
    }

    if (req.method === 'POST' && pathname === '/api/system/reboot') {
      const body = await readJsonBody(req);
      if (String(body.confirm || '').trim().toLowerCase() !== 'reboot') {
        return sendJson(res, 400, { error: 'Explicit confirmation ("reboot") is required.' });
      }
      addLog('warning', 'system', 'Server reboot requested from Session & Power menu.');
      return sendJson(res, 200, {
        ok: true,
        simulated: true,
        message: 'Reboot command verified. Live host reboot is disabled in safe preview mode; run "sudo systemctl reboot" on your Linux server when ready.',
      });
    }

    if (req.method === 'GET' && pathname === '/api/state') {
      const s = loadState();
      syncExternalConfigIfChanged(s);
      const discovery = await computeDockerDiscovery(s);
      const cfgPath = resolveConfigFilePath();
      return sendJson(res, 200, {
        ...s,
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
          version: APP_VERSION,
          hostname: os.hostname(),
          dataDir: DATA_DIR,
          storageRoot: STORAGE_ROOT,
          installOrigin: requestOrigin(req),
          isCloudPreview: Boolean(process.env.K_SERVICE) && !isAuthEnabled(),
          isDemoFallback: Boolean(process.env.K_SERVICE) || discovery.mode !== 'live',
          terminalAvailable: await probeTerminalAvailable(),
          dockerAvailable: discovery.mode === 'live',
          dockerCanControl: discovery.canControl,
          composeAvailable: isComposeAvailable(),
        },
      });
    }

    if (req.method === 'PATCH' && pathname === '/api/settings') {
      const body = await readJsonBody(req);
      const s = loadState();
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
      if (body.backdropOpacity !== undefined) s.settings.backdropOpacity = Math.max(0.05, Math.min(1.0, Number(body.backdropOpacity)));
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
      return sendJson(res, 200, s.settings);
    }

    // Portable Declarative Dashboard Config (dashboard.config.json)
    if (req.method === 'GET' && pathname === '/api/config') {
      const s = loadState();
      syncExternalConfigIfChanged(s);
      return sendJson(res, 200, exportDashboardConfig(s), {
        'Content-Disposition': 'inline; filename="dashboard.config.json"',
      });
    }
    if (req.method === 'PUT' && pathname === '/api/config') {
      const body = await readJsonBody(req);
      const s = loadState();
      createSnapshot('Before Dashboard Config Update');
      try {
        applyDashboardConfig(s, body);
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Invalid config payload.' });
      }
      s._hasExternalConfig = true;
      addLog('success', 'config', 'Updated dashboard configuration.');
      saveState(s);
      writeDashboardConfigFileBestEffort(s);
      return sendJson(res, 200, { ok: true, config: exportDashboardConfig(s) });
    }

    // Cluster Nodes CRUD & Safe LAN Health Probe
    if (req.method === 'GET' && pathname === '/api/nodes') {
      const s = loadState();
      return sendJson(res, 200, { nodes: s.nodes || [] });
    }
    if (req.method === 'POST' && pathname === '/api/nodes/probe') {
      const s = loadState();
      const nodes = Array.isArray(s.nodes) ? s.nodes : [];
      if (process.env.K_SERVICE) {
        return sendJson(res, 200, { simulated: true, nodes });
      }
      const isPrivateProbeHost = (host) => {
        const h = String(host || '').toLowerCase();
        if (!h || h === 'metadata.google.internal' || h.startsWith('169.254.')) return false;
        if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]' || h.endsWith('.local')) return true;
        const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
        if (!m) return false;
        const [a, b] = [Number(m[1]), Number(m[2])];
        if (a === 10) return true;
        if (a === 192 && b === 168) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        if (a === 100 && b >= 64 && b <= 127) return true;
        return false;
      };
      let probed = 0;
      for (const n of nodes) {
        const safeUrl = sanitizeHttpUrl(n.healthUrl || '');
        if (!safeUrl) continue;
        let parsedUrl;
        try {
          parsedUrl = new URL(safeUrl);
        } catch {
          continue;
        }
        if (!isPrivateProbeHost(parsedUrl.hostname)) continue;
        probed += 1;
        try {
          const r = await fetch(safeUrl, { redirect: 'manual', signal: AbortSignal.timeout(2000) });
          n.status = r.ok ? 'online' : 'offline';
        } catch {
          n.status = 'offline';
        }
      }
      if (probed > 0) saveState(s);
      return sendJson(res, 200, { simulated: false, probed, nodes });
    }
    if (req.method === 'POST' && pathname === '/api/nodes') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim().slice(0, 48);
      if (!name) return sendJson(res, 400, { error: 'Node name is required.' });
      const rawHealth = String(body.healthUrl || '').trim();
      const healthUrl = sanitizeHttpUrl(rawHealth);
      if (rawHealth && !healthUrl) {
        return sendJson(res, 400, { error: 'Health URL must start with http:// or https://.' });
      }
      const s = loadState();
      if (!Array.isArray(s.nodes)) s.nodes = [];
      const rawHost = String(body.hostname || name)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'node';
      const sub = String(body.subtitle !== undefined ? body.subtitle : (body.hardware || 'Linux Host')).trim().slice(0, 80) || 'Linux Host';
      const node = {
        id: makeId('node'),
        name,
        hostname: rawHost,
        subtitle: sub,
        hardware: sub,
        ip: String(body.ip || '').trim().slice(0, 45),
        role: String(body.role || '').trim().slice(0, 64),
        healthUrl,
        status: body.status === 'offline' ? 'offline' : 'online',
        isLocal: false,
      };
      s.nodes.push(node);
      addLog('success', 'cluster', `Added cluster node "${node.name}" (${node.ip || node.hostname}).`);
      saveState(s);
      return sendJson(res, 201, node);
    }
    const nodeMatch = pathname.match(/^\/api\/nodes\/([^/]+)$/);
    if (nodeMatch) {
      const s = loadState();
      if (!Array.isArray(s.nodes)) s.nodes = [];
      const node = s.nodes.find((n) => n.id === nodeMatch[1]);
      if (!node) return sendJson(res, 404, { error: 'Node not found.' });
      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        if (body.name !== undefined) {
          const clean = String(body.name).trim().slice(0, 48);
          if (!clean) return sendJson(res, 400, { error: 'Node name cannot be empty.' });
          node.name = clean;
        }
        if (body.hostname !== undefined) {
          const rawHost = String(body.hostname)
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9-]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 48);
          if (rawHost) node.hostname = rawHost;
        }
        if (body.subtitle !== undefined || body.hardware !== undefined) {
          const sub = String(body.subtitle !== undefined ? body.subtitle : body.hardware).trim().slice(0, 80) || 'Linux Host';
          node.subtitle = sub;
          node.hardware = sub;
        }
        if (body.role !== undefined) node.role = String(body.role || '').trim().slice(0, 64);
        if (body.healthUrl !== undefined) {
          const rawHealth = String(body.healthUrl || '').trim();
          const cleanHealth = sanitizeHttpUrl(rawHealth);
          if (rawHealth && !cleanHealth) {
            return sendJson(res, 400, { error: 'Health URL must start with http:// or https://.' });
          }
          node.healthUrl = cleanHealth;
        }
        if (body.ip !== undefined) node.ip = String(body.ip).trim().slice(0, 45);
        if (body.status === 'online' || body.status === 'offline') node.status = body.status;
        addLog('info', 'cluster', `Updated node "${node.name}" (${node.status}).`);
        saveState(s);
        return sendJson(res, 200, node);
      }
      if (req.method === 'DELETE') {
        if (s.nodes.length <= 1) {
          return sendJson(res, 400, { error: 'At least one node is required.' });
        }
        if (node.isLocal && s.settings.safeMode !== false) {
          return sendJson(res, 403, { error: 'Safe Mode: cannot remove the local primary node.' });
        }
        createSnapshot(`Before removing node "${node.name}"`);
        s.nodes = s.nodes.filter((n) => n.id !== node.id);
        const fallbackNode = s.nodes.find((n) => n.isLocal) || s.nodes[0];
        let reassigned = 0;
        for (const app of s.installedApps || []) {
          if (app.nodeId === node.id) {
            app.nodeId = fallbackNode.id;
            reassigned += 1;
          }
        }
        addLog('warning', 'cluster', `Removed node "${node.name}"${reassigned ? ` (${reassigned} app${reassigned === 1 ? '' : 's'} moved to ${fallbackNode.name})` : ''}.`);
        saveState(s);
        return sendJson(res, 200, { deleted: node.id, reassignedTo: fallbackNode.id, reassigned });
      }
    }

    // Recovery Snapshots
    if (req.method === 'GET' && pathname === '/api/snapshots') {
      return sendJson(res, 200, { snapshots: listSnapshots() });
    }
    if (req.method === 'POST' && pathname === '/api/snapshots') {
      const body = await readJsonBody(req);
      const snap = createSnapshot(body.label || 'Manual Recovery Point');
      addLog('success', 'recovery', `Saved recovery point "${snap.label}".`);
      return sendJson(res, 201, snap);
    }
    const snapRestoreMatch = pathname.match(/^\/api\/snapshots\/([^/]+)\/restore$/);
    if (req.method === 'POST' && snapRestoreMatch) {
      const result = restoreSnapshot(snapRestoreMatch[1]);
      return sendJson(res, 200, result);
    }

    // Backup Export / Import (strictly excludes auth.json / sessions.json)
    if (req.method === 'GET' && pathname === '/api/backup/export') {
      const s = loadState();
      return sendJson(res, 200, { exportedAt: new Date().toISOString(), ...s }, {
        'Content-Disposition': `attachment; filename="homelab-backup-${new Date().toISOString().slice(0, 10)}.json"`,
      });
    }

    if (req.method === 'POST' && pathname === '/api/backup/import') {
      const body = await readJsonBody(req);
      if (!body.settings || !Array.isArray(body.disks) || !Array.isArray(body.shares)) {
        return sendJson(res, 400, { error: 'Invalid backup file.' });
      }
      createSnapshot('Before Backup Import');
      const curArray = loadState().array;
      const next = {
        version: '1.0.0',
        settings: { safeMode: true, onboardingDismissed: false, ...body.settings },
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
        nodes: Array.isArray(body.nodes) && body.nodes.length ? body.nodes : loadState().nodes,
        disks: body.disks,
        shares: body.shares,
        installedApps: Array.isArray(body.installedApps) ? body.installedApps : [],
        vms: Array.isArray(body.vms) ? body.vms : [],
        services: Array.isArray(body.services) ? body.services : [],
        users: Array.isArray(body.users) ? body.users : [],
        jobs: Array.isArray(body.jobs) ? body.jobs : [],
        logs: Array.isArray(body.logs) ? body.logs : [],
      };
      saveState(next);
      addLog('success', 'system', 'Restored HomeLab state from JSON backup.');
      return sendJson(res, 200, { ok: true });
    }

    // Storage Mode Switching (Parity / MergerFS / Mirror / JBOD / Stripe)
    if (req.method === 'PATCH' && pathname === '/api/storage/mode') {
      const body = await readJsonBody(req);
      const s = loadState();
      const nextMode = body.storageMode;
      const nextPolicy = body.mergePolicy;
      if (nextMode !== undefined && !Object.prototype.hasOwnProperty.call(STORAGE_MODES, nextMode)) {
        return sendJson(res, 400, { error: 'Unknown storage mode.' });
      }
      if (nextPolicy !== undefined && !MERGE_POLICIES.includes(nextPolicy)) {
        return sendJson(res, 400, { error: 'Unknown merge placement policy.' });
      }
      const mainDisks = s.disks.filter((d) => d.role === 'data' || d.role === 'parity');
      if (nextMode && ['parity', 'mirror', 'stripe'].includes(nextMode) && mainDisks.length < 2) {
        return sendJson(res, 400, { error: `${STORAGE_MODES[nextMode].name} requires at least 2 drives in the primary pool.` });
      }
      if (nextMode && nextMode !== s.array.storageMode) {
        createSnapshot(`Before switching storage mode to ${STORAGE_MODES[nextMode].shortName}`);
        const prevMode = s.array.storageMode;
        if (prevMode === 'parity' && body.convertParityToData !== false) {
          let maxNum = 0;
          for (const d of s.disks) {
            const m = String(d.slot || '').match(/^Disk\s+(\d+)$/i);
            if (m) maxNum = Math.max(maxNum, Number(m[1]));
          }
          for (const d of s.disks) {
            if (d.role === 'parity') {
              maxNum += 1;
              d.role = 'data';
              d.filesystem = nextMode === 'mirror' ? 'btrfs' : 'xfs';
              d.usedGb = 0;
              d.slot = `Disk ${maxNum}`;
            }
          }
        }
        if (nextMode === 'parity' && !s.disks.some((d) => d.role === 'parity')) {
          const candidate =
            s.disks.find((d) => d.id === body.parityDiskId && d.role === 'data') ||
            s.disks.filter((d) => d.role === 'data').sort((a, b) => (b.totalGb || 0) - (a.totalGb || 0))[0];
          if (candidate) {
            candidate.role = 'parity';
            candidate.slot = 'Parity 1';
            candidate.filesystem = 'parity';
            candidate.usedGb = candidate.totalGb;
          }
        }
        s.array.storageMode = nextMode;
        s.array.parityStatus =
          nextMode === 'parity' ? (s.disks.some((d) => d.role === 'parity') ? 'valid' : 'unprotected') : 'n/a';
        addLog('success', 'storage', `Storage mode changed to ${STORAGE_MODES[nextMode].name}.`);
      }
      if (nextPolicy !== undefined) {
        s.array.mergePolicy = nextPolicy;
        addLog('info', 'storage', `Merge placement policy set to ${nextPolicy}.`);
      }
      saveState(s);
      return sendJson(res, 200, { array: s.array, disks: s.disks });
    }

    // Custom Merged Drive Pools CRUD
    if (req.method === 'GET' && pathname === '/api/pools') {
      return sendJson(res, 200, { pools: loadState().mergePools || [] });
    }

    if (req.method === 'POST' && pathname === '/api/pools') {
      const body = await readJsonBody(req);
      const s = loadState();
      if (!Array.isArray(s.mergePools)) s.mergePools = [];
      const name = String(body.name || '').trim().slice(0, 40);
      if (name.length < 2) return sendJson(res, 400, { error: 'Pool name must be at least 2 characters.' });
      if (s.mergePools.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
        return sendJson(res, 409, { error: `A merged pool named "${name}" already exists.` });
      }
      const mode = String(body.mode || 'mergerfs');
      if (!Object.prototype.hasOwnProperty.call(STORAGE_MODES, mode)) {
        return sendJson(res, 400, { error: 'Invalid merge mode.' });
      }
      const uniqueIds = Array.isArray(body.diskIds)
        ? Array.from(new Set(body.diskIds.map((id) => String(id).trim()).filter(Boolean)))
        : [];
      if (uniqueIds.length < 2) {
        return sendJson(res, 400, { error: 'Select at least 2 drives to merge into a pool.' });
      }
      for (const did of uniqueIds) {
        const disk = s.disks.find((d) => d.id === did);
        if (!disk) return sendJson(res, 400, { error: `Drive "${did}" was not found.` });
        const existingPool = s.mergePools.find((p) => Array.isArray(p.diskIds) && p.diskIds.includes(did));
        if (existingPool) {
          return sendJson(res, 409, {
            error: `Drive "${disk.slot}" is already part of merged pool "${existingPool.name}".`,
          });
        }
      }
      const slug = name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'pool';
      const mountPath = `/mnt/pools/${slug}`;
      createSnapshot(`Before creating merged pool "${name}"`);
      const pool = {
        id: makeId('pool'),
        name,
        mode,
        mergePolicy: MERGE_POLICIES.includes(body.mergePolicy) ? body.mergePolicy : 'epmfs',
        mountPath,
        diskIds: uniqueIds,
        status: 'online',
        createdAt: Date.now(),
      };
      s.mergePools.push(pool);
      addLog('success', 'storage', `Created merged pool "${name}" (${STORAGE_MODES[mode].shortName}) at ${mountPath}.`);
      saveState(s);
      return sendJson(res, 201, pool);
    }

    const poolMatch = pathname.match(/^\/api\/pools\/([^/]+)$/);
    if (poolMatch) {
      const s = loadState();
      if (!Array.isArray(s.mergePools)) s.mergePools = [];
      const pool = s.mergePools.find((p) => p.id === poolMatch[1]);
      if (!pool) return sendJson(res, 404, { error: 'Merged pool not found.' });
      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        if (body.mergePolicy !== undefined) {
          if (!MERGE_POLICIES.includes(body.mergePolicy)) {
            return sendJson(res, 400, { error: 'Invalid merge placement policy.' });
          }
          pool.mergePolicy = body.mergePolicy;
        }
        if (body.status !== undefined) {
          if (!['online', 'offline'].includes(body.status)) {
            return sendJson(res, 400, { error: 'Invalid pool status.' });
          }
          pool.status = body.status;
        }
        if (body.mode !== undefined) {
          if (!Object.prototype.hasOwnProperty.call(STORAGE_MODES, body.mode)) {
            return sendJson(res, 400, { error: 'Invalid merge mode.' });
          }
          pool.mode = body.mode;
        }
        if (body.diskIds !== undefined) {
          const uniqueIds = Array.isArray(body.diskIds)
            ? Array.from(new Set(body.diskIds.map((id) => String(id).trim()).filter(Boolean)))
            : [];
          if (uniqueIds.length < 2) {
            return sendJson(res, 400, { error: 'A merged pool must contain at least 2 drives.' });
          }
          for (const did of uniqueIds) {
            const disk = s.disks.find((d) => d.id === did);
            if (!disk) return sendJson(res, 400, { error: `Drive "${did}" was not found.` });
            const conflict = s.mergePools.find((p) => p.id !== pool.id && Array.isArray(p.diskIds) && p.diskIds.includes(did));
            if (conflict) {
              return sendJson(res, 409, {
                error: `Drive "${disk.slot}" is already part of merged pool "${conflict.name}".`,
              });
            }
          }
          pool.diskIds = uniqueIds;
        }
        addLog('info', 'storage', `Updated merged pool "${pool.name}".`);
        saveState(s);
        return sendJson(res, 200, pool);
      }
      if (req.method === 'DELETE') {
        createSnapshot(`Before unmerging pool "${pool.name}"`);
        s.mergePools = s.mergePools.filter((p) => p.id !== pool.id);
        addLog('warning', 'storage', `Unmerged pool "${pool.name}". Member drives remain intact.`);
        saveState(s);
        return sendJson(res, 200, { deleted: pool.id });
      }
    }

    // Array actions
    if (req.method === 'POST' && pathname === '/api/array/action') {
      const { action } = await readJsonBody(req);
      const s = loadState();
      if (action === 'start') {
        s.array.status = 'started';
        addLog('success', 'array', 'Storage pool started — all shares online.');
        saveState(s);
      } else if (action === 'stop') {
        s.array.status = 'stopped';
        addLog('warning', 'array', 'Storage pool stopped for maintenance.');
        saveState(s);
      } else if (action === 'parity-check') {
        if (s.array.storageMode !== 'parity') {
          return sendJson(res, 400, {
            error: 'Parity check only applies in Parity Array mode. Use Rebalance / Verify instead.',
          });
        }
        startParityCheck();
      } else if (action === 'mover') {
        startMover();
      } else if (action === 'rebalance') {
        startRebalance();
      } else if (action === 'spin-up' || action === 'spin-down') {
        const st = action === 'spin-up' ? 'active' : 'standby';
        for (const d of s.disks) d.spinState = st;
        addLog('info', 'array', `Set all disks to ${st}.`);
        saveState(s);
      } else {
        return sendJson(res, 400, { error: 'Unknown array action.' });
      }
      return sendJson(res, 200, { array: loadState().array, disks: loadState().disks });
    }

    // Disks CRUD
    if (req.method === 'POST' && pathname === '/api/disks') {
      const body = await readJsonBody(req);
      const s = loadState();
      const disk = {
        id: makeId('disk'),
        slot: String(body.slot || `Disk ${s.disks.length + 1}`).slice(0, 40),
        role: ['parity', 'data', 'cache', 'pool'].includes(body.role) ? body.role : 'data',
        name: String(body.name || 'Storage Drive').slice(0, 80),
        device: String(body.device || `/dev/sd${String.fromCharCode(97 + s.disks.length)}`).slice(0, 60),
        filesystem: String(body.filesystem || 'xfs').slice(0, 20),
        totalGb: Math.max(10, Number(body.totalGb) || 2000),
        usedGb: Math.max(0, Number(body.usedGb) || 0),
        spinState: 'active',
        reads: 0,
        writes: 0,
        smart: { status: 'PASSED', tempC: 31, powerOnHours: 0, reallocatedSectors: 0 },
      };
      s.disks.push(disk);
      addLog('success', 'disks', `Assigned ${disk.name} (${disk.device}) as ${disk.slot}.`);
      saveState(s);
      return sendJson(res, 201, disk);
    }

    const diskMatch = pathname.match(/^\/api\/disks\/([^/]+)$/);
    if (diskMatch) {
      const s = loadState();
      const disk = s.disks.find((d) => d.id === diskMatch[1]);
      if (!disk) return sendJson(res, 404, { error: 'Disk not found.' });
      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        if (['active', 'standby'].includes(body.spinState)) disk.spinState = body.spinState;
        if (body.name) disk.name = String(body.name).slice(0, 80);
        if (body.usedGb !== undefined) disk.usedGb = Math.max(0, Math.min(disk.totalGb, Number(body.usedGb)));
        saveState(s);
        return sendJson(res, 200, disk);
      }
      if (req.method === 'DELETE') {
        const safe = s.settings.safeMode !== false;
        if (safe && disk.role === 'parity') {
          return sendJson(res, 403, {
            error: 'Parity drive is protected in Safe Mode so you stay protected against drive failures. Switch Safe Mode off in Settings to remove it.',
          });
        }
        if (
          safe &&
          s.array.storageMode === 'mirror' &&
          disk.role === 'data' &&
          s.disks.filter((d) => d.role === 'data' || d.role === 'parity').length <= 2
        ) {
          return sendJson(res, 403, {
            error: 'RAID 1 Mirror needs at least 2 drives in Safe Mode to keep your mirrored copy intact.',
          });
        }
        const memberPool = (s.mergePools || []).find((p) => Array.isArray(p.diskIds) && p.diskIds.includes(disk.id));
        if (safe && memberPool) {
          return sendJson(res, 403, {
            error: `Drive "${disk.slot}" belongs to merged pool "${memberPool.name}". Unmerge that pool first or turn off Safe Mode to remove it.`,
          });
        }
        createSnapshot(`Before removing ${disk.slot}`);
        s.disks = s.disks.filter((d) => d.id !== disk.id);
        if (Array.isArray(s.mergePools)) {
          s.mergePools = s.mergePools
            .map((p) => ({ ...p, diskIds: (p.diskIds || []).filter((did) => did !== disk.id) }))
            .filter((p) => p.diskIds.length >= 2);
        }
        addLog('warning', 'disks', `Removed disk ${disk.name} from ${disk.slot}.`);
        saveState(s);
        return sendJson(res, 200, { deleted: disk.id });
      }
    }

    // Shares CRUD
    if (req.method === 'POST' && pathname === '/api/shares') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
      if (!name) return sendJson(res, 400, { error: 'Share name required.' });
      const s = loadState();
      if (s.shares.some((sh) => sh.name === name)) return sendJson(res, 409, { error: 'Share already exists.' });
      const share = {
        id: makeId('share'),
        name,
        comment: String(body.comment || '').slice(0, 140),
        cachePolicy: ['yes', 'prefer', 'only', 'no'].includes(body.cachePolicy) ? body.cachePolicy : 'yes',
        splitLevel: 'auto',
        smbEnabled: body.smbEnabled !== false,
        nfsEnabled: Boolean(body.nfsEnabled),
        security: ['public', 'secure', 'private'].includes(body.security) ? body.security : 'secure',
        usedGb: 0,
        permissions: body.permissions || Object.fromEntries(s.users.map((u) => [u.username, u.role === 'administrator' ? 'rw' : 'ro'])),
      };
      s.shares.push(share);
      createVaultFolder(`/${name}`);
      addLog('success', 'shares', `Created share /mnt/user/${name} (cache: ${share.cachePolicy}).`);
      saveState(s);
      return sendJson(res, 201, share);
    }

    const shareMatch = pathname.match(/^\/api\/shares\/([^/]+)$/);
    if (shareMatch) {
      const s = loadState();
      const sh = s.shares.find((x) => x.id === shareMatch[1]);
      if (!sh) return sendJson(res, 404, { error: 'Share not found.' });
      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        if (body.comment !== undefined) sh.comment = String(body.comment).slice(0, 140);
        if (['yes', 'prefer', 'only', 'no'].includes(body.cachePolicy)) sh.cachePolicy = body.cachePolicy;
        if (['public', 'secure', 'private'].includes(body.security)) sh.security = body.security;
        if (body.smbEnabled !== undefined) sh.smbEnabled = Boolean(body.smbEnabled);
        if (body.nfsEnabled !== undefined) sh.nfsEnabled = Boolean(body.nfsEnabled);
        if (body.permissions && typeof body.permissions === 'object') sh.permissions = body.permissions;
        saveState(s);
        return sendJson(res, 200, sh);
      }
      if (req.method === 'DELETE') {
        if (s.settings.safeMode !== false && sh.name === 'appdata') {
          return sendJson(res, 403, {
            error: 'The core appdata share holds your app configs and is protected in Safe Mode.',
          });
        }
        createSnapshot(`Before removing share ${sh.name}`);
        s.shares = s.shares.filter((x) => x.id !== sh.id);
        addLog('warning', 'shares', `Removed share definition ${sh.name}.`);
        saveState(s);
        return sendJson(res, 200, { deleted: sh.id });
      }
    }

    // Remote Network Shares (SMB / NFS) — credentials are never stored in state.json
    const MOUNT_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,48}$/;
    const SMB_PATH_RE = /^\/\/[a-zA-Z0-9._-]+(\/[a-zA-Z0-9._\-\s]+)+$/;
    const NFS_PATH_RE = /^[a-zA-Z0-9._-]+:\/[a-zA-Z0-9._\-/]*$/;

    if (req.method === 'GET' && pathname === '/api/remote-shares') {
      return sendJson(res, 200, { remoteShares: loadState().remoteShares || [] });
    }

    if (req.method === 'POST' && pathname === '/api/remote-shares') {
      const body = await readJsonBody(req);
      const protocol = String(body.protocol || 'smb').trim().toLowerCase();
      const serverPath = String(body.serverPath || '').trim();
      const mountName = String(body.mountName || '').trim();
      const cleanUser = String(body.username || '').trim().slice(0, 64);

      if (!['smb', 'nfs'].includes(protocol)) {
        return sendJson(res, 400, { error: 'Protocol must be "smb" or "nfs".' });
      }
      if (!MOUNT_NAME_RE.test(mountName)) {
        return sendJson(res, 400, { error: 'Mount name must be 1–49 characters (letters, numbers, dot, dash, or underscore).' });
      }
      if (protocol === 'smb' && !SMB_PATH_RE.test(serverPath)) {
        return sendJson(res, 400, { error: 'SMB path must look like //192.168.1.10/media.' });
      }
      if (protocol === 'nfs' && !NFS_PATH_RE.test(serverPath)) {
        return sendJson(res, 400, { error: 'NFS path must look like 192.168.1.10:/export/media.' });
      }

      const s = loadState();
      if (!Array.isArray(s.remoteShares)) s.remoteShares = [];
      if (s.remoteShares.some((r) => r.mountName.toLowerCase() === mountName.toLowerCase())) {
        return sendJson(res, 409, { error: `A remote share named "${mountName}" is already mounted.` });
      }

      const vaultPath = `/mounts/${mountName}`;
      const item = {
        id: makeId('rmt'),
        protocol,
        serverPath,
        mountName,
        mountPath: `/mnt/${mountName}`,
        vaultPath,
        username: cleanUser || 'guest',
        hasCredentials: Boolean(cleanUser),
        persistFstab: Boolean(body.persist),
        status: 'mounted',
        createdAt: Date.now(),
      };
      s.remoteShares.push(item);
      createVaultFolder(vaultPath);
      addLog('success', 'shares', `Mounted ${protocol.toUpperCase()} remote share ${serverPath} at ${item.mountPath}.`);
      saveState(s);
      return sendJson(res, 201, item);
    }

    const rmtMatch = pathname.match(/^\/api\/remote-shares\/([^/]+)$/);
    if (rmtMatch && req.method === 'DELETE') {
      const s = loadState();
      if (!Array.isArray(s.remoteShares)) s.remoteShares = [];
      const item = s.remoteShares.find((r) => r.id === rmtMatch[1]);
      if (!item) return sendJson(res, 404, { error: 'Remote share not found.' });
      createSnapshot(`Before unmounting remote share "${item.mountName}"`);
      s.remoteShares = s.remoteShares.filter((r) => r.id !== item.id);
      addLog('warning', 'shares', `Unmounted remote share ${item.mountName} (${item.serverPath}).`);
      saveState(s);
      return sendJson(res, 200, { deleted: item.id });
    }

    // Read-Only Docker Socket Auto-Discovery & Safe-Mode-Gated Container Management
    if (req.method === 'GET' && pathname === '/api/docker/discovered') {
      const s = loadState();
      syncExternalConfigIfChanged(s);
      const force = reqUrl.searchParams.get('force') === '1';
      const discovery = await computeDockerDiscovery(s, { force });
      return sendJson(res, 200, discovery);
    }

    if (req.method === 'POST' && pathname === '/api/docker/hidden') {
      const body = await readJsonBody(req);
      const rawName = String(body.name || '').trim().slice(0, 80);
      if (!rawName) return sendJson(res, 400, { error: 'Container name or pattern is required.' });
      const hide = body.hidden !== false;
      const s = loadState();
      if (!Array.isArray(s.hiddenContainers)) s.hiddenContainers = [];
      const lower = rawName.toLowerCase();
      if (hide) {
        if (!s.hiddenContainers.some((h) => String(h).toLowerCase() === lower)) {
          if (s.hiddenContainers.length >= 100) {
            return sendJson(res, 400, { error: 'Maximum of 100 hidden container entries reached.' });
          }
          s.hiddenContainers.push(rawName);
        }
        addLog('info', 'docker', `Hidden container "${rawName}" from Command Center.`);
      } else {
        s.hiddenContainers = s.hiddenContainers.filter((h) => String(h).toLowerCase() !== lower);
        addLog('info', 'docker', `Restored container "${rawName}" to Command Center.`);
      }
      saveState(s);
      writeDashboardConfigFileBestEffort(s);
      return sendJson(res, 200, { ok: true, hiddenContainers: s.hiddenContainers });
    }

    if (req.method === 'GET' && pathname === '/api/docker/containers') {
      const s = loadState();
      const force = reqUrl.searchParams.get('force') === '1';
      const discovery = await computeDockerDiscovery(s, { force });
      return sendJson(res, 200, {
        available: discovery.mode === 'live',
        mode: discovery.mode,
        reason: discovery.reason,
        readOnly: discovery.readOnly,
        canControl: discovery.canControl,
        composeAvailable: isComposeAvailable(),
        containers: discovery.containers,
      });
    }

    const dkLogsMatch = pathname.match(/^\/api\/docker\/containers\/([^/]+)\/logs$/);
    if (req.method === 'GET' && dkLogsMatch) {
      const cName = decodeURIComponent(dkLogsMatch[1]);
      const live = await getHostContainerLogs(cName, 150);
      if (!live.ok) {
        return sendJson(res, 404, { ok: false, error: live.error || 'Container logs unavailable.' });
      }
      return sendJson(res, 200, { ok: true, source: 'docker', logs: live.logs });
    }

    const dkActMatch = pathname.match(/^\/api\/docker\/containers\/([^/]+)\/action$/);
    if (req.method === 'POST' && dkActMatch) {
      const cName = decodeURIComponent(dkActMatch[1]);
      const body = await readJsonBody(req);
      const action = String(body.action || '').trim().toLowerCase();
      if (!['start', 'stop', 'restart', 'rm'].includes(action)) {
        return sendJson(res, 400, { error: 'Action must be start, stop, restart, or rm.' });
      }
      const s = loadState();
      if (s.settings.safeMode !== false) {
        return sendJson(res, 403, {
          error: 'Safe Mode is ON: direct Docker socket controls (start/stop/restart/remove) are disabled. Turn Safe Mode OFF in Settings for advanced container control.',
        });
      }
      await detectDocker();
      if (!isDockerCliAvailable()) {
        return sendJson(res, 403, {
          error: 'Docker socket is mounted in read-only discovery mode (:ro). Container control is disabled.',
        });
      }
      const out = await controlHostContainer(cName, action);
      if (!out.ok) {
        return sendJson(res, 400, { error: out.error || 'Docker action failed.' });
      }
      addLog(action === 'rm' ? 'warning' : 'info', 'docker', `Host container "${cName}" -> ${action}.`);
      saveState(s);
      return sendJson(res, 200, { ok: true, name: cName, action, output: out.output || '' });
    }

    // Apps CRUD (with Port Conflict Auto-Detection & live Docker Compose deploy)
    if (req.method === 'POST' && pathname === '/api/apps') {
      const body = await readJsonBody(req);
      const s = loadState();
      const now = Date.now();
      const nodesList = Array.isArray(s.nodes) ? s.nodes : [];
      const defaultNode = nodesList.find((n) => n.isLocal) || nodesList[0] || null;
      const requestedNode = body.nodeId ? nodesList.find((n) => n.id === String(body.nodeId)) : null;
      const nodeId = requestedNode ? requestedNode.id : (defaultNode ? defaultNode.id : 'primary');
      const requestedPort = Math.max(1, Math.min(65535, Math.round(Number(body.hostPort) || 8080)));
      const portCheck = findNextFreePort(requestedPort, null, nodeId);
      if (portCheck.conflict && !body.forcePort) {
        return sendJson(res, 409, {
          error: `Port ${requestedPort} is already used by ${portCheck.conflictingAppName}.`,
          conflictingApp: portCheck.conflictingAppName,
          suggestedPort: portCheck.suggestedPort,
        });
      }
      const hostPort = requestedPort;
      const containerPort = Math.max(1, Math.min(65535, Math.round(Number(body.containerPort) || hostPort)));
      const volumes = Array.isArray(body.volumes) ? body.volumes.map((v) => String(v).trim()).filter(Boolean).slice(0, 15) : [];
      const envVars = Array.isArray(body.envVars) ? body.envVars.map((e) => String(e).trim()).filter(Boolean).slice(0, 30) : [];
      const id = makeId('app');
      const cleanName = String(body.name || 'Custom Container').slice(0, 80);
      const stackSlug =
        cleanName
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 48) || id;
      const app = {
        id,
        catalogId: String(body.catalogId || 'custom').slice(0, 60),
        nodeId,
        name: cleanName,
        url: sanitizeHttpUrl(body.url || ''),
        description: String(body.description || '').trim().slice(0, 140),
        containerName: stackSlug,
        hidden: false,
        isDemoSample: false,
        stackSlug,
        image: String(body.image || 'nginx').slice(0, 200),
        tag: String(body.tag || 'latest').slice(0, 60),
        iconKey: String(body.icon || body.iconKey || 'container').slice(0, 60),
        accentColor: String(body.accentColor || '#0EA5E9').slice(0, 20),
        category: String(body.category || 'Custom').slice(0, 48),
        status: 'running',
        hostPort,
        containerPort,
        webUiPath: String(body.webUiPath || '/').slice(0, 120),
        networkMode: body.networkMode === 'host' ? 'host' : 'bridge',
        restartPolicy: ['unless-stopped', 'always', 'on-failure', 'no'].includes(body.restartPolicy) ? body.restartPolicy : 'unless-stopped',
        memoryLimitMb: Math.max(64, Math.min(65536, Math.round(Number(body.memoryLimitMb) || 512))),
        volumes,
        envVars,
        composeYaml: String(body.composeYaml || generateComposeYaml({
          name: cleanName, image: body.image, tag: body.tag, hostPort, containerPort,
          networkMode: body.networkMode, restartPolicy: body.restartPolicy,
          memoryLimitMb: body.memoryLimitMb || 512, volumes, envVars,
        })).slice(0, 8000),
        dockerManaged: false,
        dockerDeployed: false,
        deployError: null,
        installedAt: now,
        updatedAt: now,
      };
      if (s.settings.safeMode !== false) {
        const composeCheck = validateSafeComposeYaml(app.composeYaml);
        if (!composeCheck.ok) {
          return sendJson(res, 403, { error: composeCheck.error });
        }
      }
      if (!process.env.K_SERVICE && isDockerCliAvailable() && isComposeAvailable()) {
        app.dockerManaged = true;
        const deployRes = await deployComposeStack(stackSlug, app.composeYaml, STORAGE_ROOT);
        app.dockerDeployed = deployRes.ok;
        app.deployError = deployRes.ok ? null : deployRes.error;
        if (!deployRes.ok) {
          app.status = 'stopped';
          addLog('warning', 'docker', `Saved ${app.name}, but Docker Compose deploy failed: ${deployRes.error}`);
        } else {
          addLog('success', 'docker', `Deployed ${app.name} live via Docker Compose on port ${app.hostPort}.`);
        }
      } else {
        addLog('success', 'docker', `Installed ${app.name} (${app.image}:${app.tag}) on port ${app.hostPort}.`);
      }
      s.installedApps.push(app);
      saveState(s);
      return sendJson(res, 201, app);
    }

    const appLogsMatch = pathname.match(/^\/api\/apps\/([^/]+)\/logs$/);
    if (req.method === 'GET' && appLogsMatch) {
      const s = loadState();
      const app = s.installedApps.find((a) => a.id === appLogsMatch[1]);
      if (!app) return sendJson(res, 404, { error: 'App not found.' });
      const live = await getHostContainerLogs(app.containerName || app.name);
      if (live.ok && live.logs) return sendJson(res, 200, { source: 'docker', logs: live.logs });
      const fallback = [
        `[${new Date(app.installedAt).toISOString()}] INFO  Pulling image ${app.image}:${app.tag}`,
        `[${new Date(app.installedAt + 1100).toISOString()}] INFO  Network mode: ${app.networkMode}`,
        `[${new Date(app.installedAt + 1800).toISOString()}] INFO  Port mapping 0.0.0.0:${app.hostPort} -> ${app.containerPort}/tcp`,
        ...app.volumes.map((v, i) => `[${new Date(app.installedAt + 2100 + i * 120).toISOString()}] INFO  Mounted volume ${v}`),
        `[${new Date(app.updatedAt).toISOString()}] INFO  Container status: ${app.status}`,
        `[${new Date().toISOString()}] OK    Healthcheck passing on :${app.hostPort}${app.webUiPath}`,
      ].join('\n');
      return sendJson(res, 200, { source: 'managed', logs: fallback });
    }

    const appMatch = pathname.match(/^\/api\/apps\/([^/]+)$/);
    if (appMatch) {
      const s = loadState();
      const app = s.installedApps.find((a) => a.id === appMatch[1]);
      if (!app) return sendJson(res, 404, { error: 'App not found.' });
      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        const nodesList = Array.isArray(s.nodes) ? s.nodes : [];
        let targetNodeId = app.nodeId;
        if (body.nodeId !== undefined) {
          const foundNode = nodesList.find((n) => n.id === String(body.nodeId));
          if (!foundNode) return sendJson(res, 400, { error: 'Selected node not found.' });
          targetNodeId = foundNode.id;
        }
        if (body.hostPort !== undefined) {
          const requestedPort = Math.max(1, Math.min(65535, Math.round(Number(body.hostPort))));
          const check = findNextFreePort(requestedPort, app.id, targetNodeId);
          if (check.conflict && !body.forcePort) {
            return sendJson(res, 409, {
              error: `Port ${requestedPort} is already used by ${check.conflictingAppName}.`,
              conflictingApp: check.conflictingAppName,
              suggestedPort: check.suggestedPort,
            });
          }
          app.hostPort = requestedPort;
        }
        if (targetNodeId) app.nodeId = targetNodeId;
        if (body.url !== undefined) app.url = sanitizeHttpUrl(body.url);
        if (body.description !== undefined) app.description = String(body.description || '').trim().slice(0, 140);
        if (body.hidden !== undefined) app.hidden = Boolean(body.hidden);
        if (body.category !== undefined) {
          const cat = String(body.category || '').trim().slice(0, 48);
          if (cat) app.category = cat;
        }
        if (body.icon !== undefined || body.iconKey !== undefined) {
          const ik = String(body.icon !== undefined ? body.icon : body.iconKey).trim().slice(0, 60);
          if (ik) app.iconKey = ik;
        }
        app.isDemoSample = false;
        if (['running', 'stopped', 'restarting'].includes(body.status)) {
          app.status = body.status;
          if (s.settings.safeMode === false && isDockerCliAvailable()) {
            await controlHostContainer(app.containerName || app.name, body.status === 'stopped' ? 'stop' : body.status === 'restarting' ? 'restart' : 'start');
          }
          addLog('info', 'docker', `${app.name} state -> ${app.status}.`);
        }
        if (body.networkMode) app.networkMode = body.networkMode === 'host' ? 'host' : 'bridge';
        if (body.restartPolicy) app.restartPolicy = body.restartPolicy;
        if (body.memoryLimitMb !== undefined) {
          app.memoryLimitMb = Math.max(64, Math.min(65536, Math.round(Number(body.memoryLimitMb))));
        }
        if (Array.isArray(body.volumes)) app.volumes = body.volumes.slice(0, 15);
        if (Array.isArray(body.envVars)) app.envVars = body.envVars.slice(0, 30);
        if (body.composeYaml !== undefined) app.composeYaml = String(body.composeYaml).slice(0, 8000);
        app.updatedAt = Date.now();
        saveState(s);
        return sendJson(res, 200, app);
      }
      if (req.method === 'DELETE') {
        createSnapshot(`Before uninstalling ${app.name}`);
        s.installedApps = s.installedApps.filter((a) => a.id !== app.id);
        if (s.settings.safeMode === false && isDockerCliAvailable()) {
          if (app.dockerManaged && app.stackSlug && isComposeAvailable()) {
            await removeComposeStack(app.stackSlug, STORAGE_ROOT);
          } else {
            await controlHostContainer(app.containerName || app.name, 'rm');
          }
        }
        addLog('warning', 'docker', `Uninstalled ${app.name}.`);
        saveState(s);
        return sendJson(res, 200, { deleted: app.id });
      }
    }

    // VMs CRUD
    if (req.method === 'POST' && pathname === '/api/vms') {
      const body = await readJsonBody(req);
      const s = loadState();
      const vm = {
        id: makeId('vm'),
        name: String(body.name || 'New VM').slice(0, 64),
        os: String(body.os || 'Linux').slice(0, 48),
        vcpus: Math.max(1, Math.min(64, Number(body.vcpus) || 2)),
        memoryMb: Math.max(512, Math.min(262144, Number(body.memoryMb) || 4096)),
        diskGb: Math.max(10, Math.min(16384, Number(body.diskGb) || 64)),
        status: 'stopped',
        ip: String(body.ip || `192.168.1.${70 + s.vms.length}`).slice(0, 32),
        autostart: Boolean(body.autostart),
        passthrough: String(body.passthrough || 'None').slice(0, 60),
      };
      s.vms.push(vm);
      addLog('success', 'kvm', `Created virtual machine ${vm.name} (${vm.vcpus} vCPU, ${Math.round(vm.memoryMb / 1024)} GB RAM).`);
      saveState(s);
      return sendJson(res, 201, vm);
    }

    const vmMatch = pathname.match(/^\/api\/vms\/([^/]+)$/);
    if (vmMatch) {
      const s = loadState();
      const vm = s.vms.find((v) => v.id === vmMatch[1]);
      if (!vm) return sendJson(res, 404, { error: 'VM not found.' });
      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        if (['running', 'paused', 'stopped'].includes(body.status)) {
          vm.status = body.status;
          addLog('info', 'kvm', `VM ${vm.name} -> ${vm.status}.`);
        }
        if (body.autostart !== undefined) vm.autostart = Boolean(body.autostart);
        saveState(s);
        return sendJson(res, 200, vm);
      }
      if (req.method === 'DELETE') {
        createSnapshot(`Before deleting VM ${vm.name}`);
        s.vms = s.vms.filter((v) => v.id !== vm.id);
        addLog('warning', 'kvm', `Deleted VM ${vm.name}.`);
        saveState(s);
        return sendJson(res, 200, { deleted: vm.id });
      }
    }

    // NAS Services (Core protected in Safe Mode)
    const svcMatch = pathname.match(/^\/api\/services\/([^/]+)$/);
    if (svcMatch && req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const s = loadState();
      const svc = s.services.find((x) => x.id === svcMatch[1]);
      if (!svc) return sendJson(res, 404, { error: 'Service not found.' });
      if (body.enabled !== undefined) {
        if (
          s.settings.safeMode !== false &&
          !body.enabled &&
          ['svc_docker', 'svc_smart', 'svc_ssh'].includes(svc.id)
        ) {
          return sendJson(res, 403, {
            error: `Core service "${svc.name}" cannot be disabled while Safe Mode is ON.`,
          });
        }
        svc.enabled = Boolean(body.enabled);
        svc.status = svc.enabled ? 'running' : 'stopped';
        addLog('info', svc.daemon, `${svc.name} ${svc.enabled ? 'enabled and started' : 'stopped and disabled'}.`);
      }
      saveState(s);
      return sendJson(res, 200, svc);
    }

    // Users CRUD
    if (req.method === 'POST' && pathname === '/api/users') {
      const body = await readJsonBody(req);
      const username = String(body.username || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
      if (!username) return sendJson(res, 400, { error: 'Valid username required.' });
      const s = loadState();
      if (s.users.some((u) => u.username === username)) return sendJson(res, 409, { error: 'User already exists.' });
      const user = {
        id: makeId('usr'),
        username,
        role: ['administrator', 'member', 'service'].includes(body.role) ? body.role : 'member',
        groups: body.role === 'administrator' ? ['users', 'wheel'] : ['users'],
        sshAccess: Boolean(body.sshAccess),
        smbEnabled: body.smbEnabled !== false,
        createdAt: Date.now(),
      };
      s.users.push(user);
      addLog('success', 'auth', `Added NAS user ${username} (${user.role}).`);
      saveState(s);
      return sendJson(res, 201, user);
    }

    const usrMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
    if (usrMatch) {
      const s = loadState();
      const u = s.users.find((x) => x.id === usrMatch[1]);
      if (!u) return sendJson(res, 404, { error: 'User not found.' });
      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        if (body.sshAccess !== undefined) u.sshAccess = Boolean(body.sshAccess);
        if (body.smbEnabled !== undefined) u.smbEnabled = Boolean(body.smbEnabled);
        saveState(s);
        return sendJson(res, 200, u);
      }
      if (req.method === 'DELETE') {
        if (u.username === 'admin') return sendJson(res, 400, { error: 'Cannot delete primary admin account.' });
        s.users = s.users.filter((x) => x.id !== u.id);
        addLog('warning', 'auth', `Removed NAS user ${u.username}.`);
        saveState(s);
        return sendJson(res, 200, { deleted: u.id });
      }
    }

    // Scheduled Jobs
    if (req.method === 'POST' && pathname === '/api/jobs') {
      const body = await readJsonBody(req);
      const s = loadState();
      const job = {
        id: makeId('job'),
        name: String(body.name || 'Scheduled Task').slice(0, 64),
        schedule: String(body.schedule || '0 3 * * *').slice(0, 40),
        command: String(body.command || 'echo ok').slice(0, 200),
        enabled: body.enabled !== false,
        lastRun: null,
        lastStatus: 'idle',
      };
      s.jobs.push(job);
      addLog('success', 'cron', `Added scheduled job ${job.name} (${job.schedule}).`);
      saveState(s);
      return sendJson(res, 201, job);
    }

    const jobRunMatch = pathname.match(/^\/api\/jobs\/([^/]+)\/run$/);
    if (req.method === 'POST' && jobRunMatch) {
      const s = loadState();
      const job = s.jobs.find((j) => j.id === jobRunMatch[1]);
      if (!job) return sendJson(res, 404, { error: 'Job not found.' });
      job.lastRun = Date.now();
      job.lastStatus = 'ok';
      if (job.command.includes('mover')) startMover();
      else if (job.command.includes('parity-check')) startParityCheck();
      addLog('success', 'cron', `Executed job "${job.name}" successfully.`);
      saveState(s);
      return sendJson(res, 200, job);
    }

    const jobMatch = pathname.match(/^\/api\/jobs\/([^/]+)$/);
    if (jobMatch) {
      const s = loadState();
      const job = s.jobs.find((j) => j.id === jobMatch[1]);
      if (!job) return sendJson(res, 404, { error: 'Job not found.' });
      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        if (body.enabled !== undefined) job.enabled = Boolean(body.enabled);
        saveState(s);
        return sendJson(res, 200, job);
      }
      if (req.method === 'DELETE') {
        s.jobs = s.jobs.filter((j) => j.id !== job.id);
        saveState(s);
        return sendJson(res, 200, { deleted: job.id });
      }
    }

    // Logs
    if (req.method === 'POST' && pathname === '/api/logs/read') {
      const s = loadState();
      for (const l of s.logs) l.read = true;
      saveState(s);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'DELETE' && pathname === '/api/logs') {
      const s = loadState();
      s.logs = [];
      saveState(s);
      return sendJson(res, 200, { ok: true });
    }

    // Vault & Safe-Mode-Gated System Root Filesystem
    const assertRootScopeAllowed = () => {
      const s = loadState();
      if (s.settings?.safeMode !== false) {
        sendJson(res, 403, { error: 'System Root (/) access requires Safe Mode to be OFF in Settings.' });
        return false;
      }
      return true;
    };
    if (req.method === 'GET' && pathname === '/api/files') {
      const target = reqUrl.searchParams.get('path') || '/';
      const scope = reqUrl.searchParams.get('scope') === 'root' ? 'root' : 'vault';
      if (scope === 'root') {
        if (!assertRootScopeAllowed()) return;
        return sendJson(res, 200, listRootDir(target));
      }
      return sendJson(res, 200, listVaultDir(target));
    }
    if (req.method === 'GET' && pathname === '/api/files/content') {
      const target = reqUrl.searchParams.get('path') || '';
      const scope = reqUrl.searchParams.get('scope') === 'root' ? 'root' : 'vault';
      if (scope === 'root') {
        if (!assertRootScopeAllowed()) return;
        return sendJson(res, 200, readRootFile(target));
      }
      return sendJson(res, 200, readVaultFile(target));
    }
    if (req.method === 'GET' && pathname === '/api/files/download') {
      const target = reqUrl.searchParams.get('path') || '';
      const scope = reqUrl.searchParams.get('scope') === 'root' ? 'root' : 'vault';
      if (scope === 'root') {
        if (!assertRootScopeAllowed()) return;
        const abs = resolveRootPath(target);
        const fileData = readRootFile(abs);
        const safeDownloadName = path.basename(abs).replace(/["\r\n;\\]/g, '_');
        const buf = fileData.isImage
          ? Buffer.from(String(fileData.content).split(',')[1] || '', 'base64')
          : Buffer.from(String(fileData.content ?? ''), 'utf8');
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${safeDownloadName}"`,
        });
        return res.end(buf);
      }
      const abs = resolveVaultPath(target);
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
        return sendJson(res, 404, { error: 'File not found.' });
      }
      const safeDownloadName = path.basename(abs).replace(/["\r\n;\\]/g, '_');
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${safeDownloadName}"`,
      });
      return fs.createReadStream(abs).pipe(res);
    }
    if (req.method === 'POST' && pathname === '/api/files/folder') {
      const body = await readJsonBody(req);
      if (body.scope === 'root') {
        if (!assertRootScopeAllowed()) return;
        return sendJson(res, 201, createRootFolder(body.path));
      }
      return sendJson(res, 201, createVaultFolder(body.path));
    }
    if (req.method === 'POST' && pathname === '/api/files/write') {
      const body = await readJsonBody(req);
      if (body.scope === 'root') {
        if (!assertRootScopeAllowed()) return;
        return sendJson(res, 200, writeRootFile(body.path, body.content, body.encoding || 'utf8'));
      }
      return sendJson(res, 200, writeVaultFile(body.path, body.content, body.encoding || 'utf8'));
    }
    if (req.method === 'POST' && pathname === '/api/files/rename') {
      const body = await readJsonBody(req);
      if (body.scope === 'root') {
        if (!assertRootScopeAllowed()) return;
        return sendJson(res, 200, renameRootItem(body.oldPath, body.newName));
      }
      return sendJson(res, 200, renameVaultItem(body.oldPath, body.newName));
    }
    if (req.method === 'DELETE' && pathname === '/api/files') {
      const target = reqUrl.searchParams.get('path') || '';
      const scope = reqUrl.searchParams.get('scope') === 'root' ? 'root' : 'vault';
      if (scope === 'root') {
        if (!assertRootScopeAllowed()) return;
        return sendJson(res, 200, deleteRootItem(target));
      }
      return sendJson(res, 200, deleteVaultItem(target));
    }

    // Custom Avatars & Backgrounds
    if (req.method === 'POST' && pathname === '/api/assets/upload') {
      const body = await readJsonBody(req);
      return sendJson(res, 201, saveCustomAssetUpload({
        kind: body.kind,
        name: body.name,
        dataBase64: body.dataBase64,
        ext: body.ext,
      }));
    }
    if (req.method === 'POST' && pathname === '/api/assets/url') {
      const body = await readJsonBody(req);
      return sendJson(res, 201, addCustomAssetUrl({
        kind: body.kind,
        name: body.name,
        url: body.url,
      }));
    }
    const assetDelMatch = pathname.match(/^\/api\/assets\/(avatar|backdrop)\/([a-zA-Z0-9_-]+)$/);
    if (req.method === 'DELETE' && assetDelMatch) {
      return sendJson(res, 200, deleteCustomAsset({ kind: assetDelMatch[1], id: assetDelMatch[2] }));
    }

    // Terminal Exec
    if (req.method === 'POST' && pathname === '/api/terminal/exec') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await execTerminal(body.command, body.cwd || '/'));
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'Endpoint not found.' });
    }

    if (req.method === 'GET' && pathname.startsWith('/custom-assets/')) {
      const fname = path.basename(pathname.slice('/custom-assets/'.length));
      if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif)$/.test(fname)) {
        return sendJson(res, 404, { error: 'Not found.' });
      }
      const abs = path.join(CUSTOM_ASSETS_DIR, fname);
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
        return sendJson(res, 404, { error: 'Not found.' });
      }
      const ext = path.extname(fname).toLowerCase();
      const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : `image/${ext.slice(1)}`;
      res.writeHead(200, {
        'Content-Type': mime,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=86400',
      });
      return fs.createReadStream(abs).pipe(res);
    }

    // Auth-gated Real Ubuntu Terminal (ttyd HTTP proxy)
    if (pathname === '/terminal' || pathname.startsWith('/terminal/')) {
      if (process.env.K_SERVICE || !isAuthEnabled() || process.env.HOMELAB_DISABLE_TERMINAL === '1') {
        return sendJson(res, 403, { error: 'Real Ubuntu terminal is only enabled on self-hosted Linux installs with local login.' });
      }
      const session = getSessionFromRequest(req);
      if (!session) {
        return sendJson(res, 401, { error: 'Authentication required.', authRequired: true });
      }
      if (pathname === '/terminal') {
        res.writeHead(302, { Location: '/terminal/' });
        return res.end();
      }
      const proxyHeaders = {};
      for (const [k, v] of Object.entries(req.headers)) {
        const lower = k.toLowerCase();
        if (lower === 'cookie' || lower === 'host' || lower === 'connection') continue;
        proxyHeaders[k] = v;
      }
      proxyHeaders.host = `${TTYD_HOST}:${TTYD_PORT}`;
      const proxyReq = http.request(
        {
          hostname: TTYD_HOST,
          port: TTYD_PORT,
          path: req.url,
          method: req.method,
          headers: proxyHeaders,
          timeout: 15000,
        },
        (proxyRes) => {
          const outHeaders = { ...proxyRes.headers };
          outHeaders['content-security-policy'] = TERMINAL_CSP;
          outHeaders['x-frame-options'] = 'SAMEORIGIN';
          outHeaders['x-content-type-options'] = 'nosniff';
          res.writeHead(proxyRes.statusCode || 502, outHeaders);
          proxyRes.pipe(res);
        }
      );
      proxyReq.on('timeout', () => {
        proxyReq.destroy(new Error('Terminal backend timed out.'));
      });
      proxyReq.on('error', () => {
        if (!res.headersSent) {
          sendJson(res, 503, { error: 'Terminal backend (ttyd) is not running on this host.' });
        } else {
          res.end();
        }
      });
      return req.pipe(proxyReq);
    }

    // Static assets & SPA fallback
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const resolved = path.resolve(PUBLIC_DIR, rel);
    if (!resolved.startsWith(PUBLIC_DIR + path.sep) && resolved !== PUBLIC_DIR) {
      res.writeHead(403);
      return res.end('Forbidden');
    }
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      const ext = path.extname(resolved).toLowerCase();
      const cache = ['.html', '.js', '.css'].includes(ext) ? 'no-cache' : 'public, max-age=86400';
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        return res.end();
      }
      return serveFile(res, resolved, cache);
    }

    const indexPath = path.join(PUBLIC_DIR, 'index.html');
    if (fs.existsSync(indexPath)) {
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end();
      }
      return serveFile(res, indexPath, 'no-cache');
    }

    res.writeHead(404);
    res.end('Not Found');
  } catch (err) {
    console.error('Server error:', err.message);
    if (!res.headersSent) {
      sendJson(res, 400, { error: err.message || 'Request failed.' });
    }
  }
});

// Auth-gated & CSWSH-protected WebSocket proxy for /terminal/*
server.on('upgrade', (req, socket, head) => {
  const reject = (code, label) => {
    try {
      socket.write(`HTTP/1.1 ${code} ${label}\r\nConnection: close\r\n\r\n`);
    } catch {
      // Ignore socket write errors
    }
    socket.destroy();
  };

  let pathname = '';
  try {
    const reqUrl = new URL(req.url || '/', requestOrigin(req));
    pathname = decodeURIComponent(reqUrl.pathname);
  } catch {
    return reject(400, 'Bad Request');
  }

  if (pathname !== '/terminal' && !pathname.startsWith('/terminal/')) {
    return reject(404, 'Not Found');
  }

  if (process.env.K_SERVICE || !isAuthEnabled() || process.env.HOMELAB_DISABLE_TERMINAL === '1') {
    return reject(403, 'Forbidden');
  }

  const session = getSessionFromRequest(req);
  if (!session) {
    return reject(401, 'Unauthorized');
  }

  // CSWSH protection: reject cross-origin browser WebSocket upgrades
  if (req.headers.origin) {
    try {
      const originHost = new URL(String(req.headers.origin)).host.toLowerCase();
      const expectedHost = new URL(requestOrigin(req)).host.toLowerCase();
      if (originHost !== expectedHost) {
        return reject(403, 'Forbidden');
      }
    } catch {
      return reject(403, 'Forbidden');
    }
  }

  const upstream = net.connect(TTYD_PORT, TTYD_HOST);
  let closed = false;
  const closeBoth = () => {
    if (closed) return;
    closed = true;
    try { upstream.destroy(); } catch { /* ignore */ }
    try { socket.destroy(); } catch { /* ignore */ }
  };

  upstream.on('error', () => {
    if (!closed && socket.writable) {
      reject(503, 'Service Unavailable');
    }
    closeBoth();
  });
  socket.on('error', closeBoth);
  upstream.on('close', closeBoth);
  socket.on('close', closeBoth);

  upstream.on('connect', () => {
    const headerLines = [`GET ${req.url} HTTP/1.1`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const name = req.rawHeaders[i];
      const value = req.rawHeaders[i + 1];
      const lower = name.toLowerCase();
      if (lower === 'cookie' || lower === 'host') continue;
      headerLines.push(`${name}: ${value}`);
    }
    headerLines.push(`Host: ${TTYD_HOST}:${TTYD_PORT}`);
    headerLines.push('', '');
    upstream.write(headerLines.join('\r\n'));
    if (head && head.length) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`HomeLab server listening at http://localhost:${PORT}`);
  console.log(`Auth mode      : ${isAuthEnabled() ? 'local (first-run admin login)' : 'disabled (open preview)'}`);
  console.log(`Data directory : ${DATA_DIR}`);
  console.log(`Storage vault  : ${STORAGE_ROOT}`);
});
