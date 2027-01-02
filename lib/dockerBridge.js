import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const DETECT_CACHE_MS = 5000;
const LIST_CACHE_MS = 4000;
const MAX_SOCKET_BYTES = 2 * 1024 * 1024;
const COMMON_WEB_PORTS = new Set([80, 443, 3000, 3001, 3002, 5000, 5001, 5055, 5678, 6767, 7878, 8000, 8080, 8081, 8086, 8096, 8123, 8181, 8222, 8384, 8443, 8686, 8888, 8989, 9000, 9696, 9925, 11434, 13378, 32400, 4533, 2283]);

let statusCache = {
  at: 0,
  socketPath: '',
  socketAvailable: false,
  cliAvailable: false,
  composeMode: null, // 'plugin' | 'standalone' | null
  reason: 'unprobed',
};

let containersCache = {
  at: 0,
  runningOnly: false,
  result: null,
};

export function getDockerSocketPath() {
  return process.env.DOCKER_SOCKET_PATH || '/var/run/docker.sock';
}

function safeContainerName(name) {
  const clean = String(name || '').trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(clean)) return '';
  return clean;
}

export function safeStackSlug(name) {
  const slug = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(slug)) return '';
  return slug;
}

function checkSocketAccess(socketPath) {
  try {
    const st = fs.statSync(socketPath);
    if (!st.isSocket()) return { accessible: false, reason: 'unreachable' };
    fs.accessSync(socketPath, fs.constants.R_OK);
    return { accessible: true, reason: 'ok' };
  } catch (err) {
    const code = err?.code || '';
    if (code === 'ENOENT') return { accessible: false, reason: 'missing' };
    if (code === 'EACCES' || code === 'EPERM') return { accessible: false, reason: 'permission-denied' };
    return { accessible: false, reason: 'unreachable' };
  }
}

// Strictly read-only HTTP GET over Unix domain socket (never sends mutations).
function dockerSocketGet(apiPath, { timeoutMs = 2000, parseJson = true, asBuffer = false } = {}) {
  const socketPath = getDockerSocketPath();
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
          method: 'GET',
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
            const buf = Buffer.concat(chunks);
            const statusCode = res.statusCode || 0;
            if (asBuffer) {
              return finish({ ok: statusCode >= 200 && statusCode < 300, statusCode, data: buf, error: null, code: '' });
            }
            const text = buf.toString('utf8');
            if (!parseJson) {
              return finish({ ok: statusCode >= 200 && statusCode < 300, statusCode, data: text, error: null, code: '' });
            }
            try {
              const parsed = text ? JSON.parse(text) : null;
              return finish({ ok: statusCode >= 200 && statusCode < 300, statusCode, data: parsed, error: null, code: '' });
            } catch (err) {
              return finish({ ok: false, statusCode, data: null, error: err.message, code: 'PARSE_ERROR' });
            }
          });
          res.on('error', (err) => {
            finish({ ok: false, statusCode: res.statusCode || 0, data: null, error: err.message, code: err.code || '' });
          });
        }
      );
    } catch (err) {
      return finish({ ok: false, statusCode: 0, data: null, error: err.message, code: err.code || '' });
    }

    req.on('timeout', () => {
      req.destroy(new Error('Docker socket request timed out.'));
    });
    req.on('error', (err) => {
      finish({ ok: false, statusCode: 0, data: null, error: err.message, code: err.code || '' });
    });
    req.end();
  });
}

export async function detectDocker(force = false) {
  const socketPath = getDockerSocketPath();
  if (process.env.K_SERVICE) {
    statusCache = {
      at: Date.now(),
      socketPath,
      socketAvailable: false,
      cliAvailable: false,
      composeMode: null,
      reason: 'preview',
    };
    return false;
  }

  const now = Date.now();
  if (!force && statusCache.at > 0 && statusCache.socketPath === socketPath && now - statusCache.at < DETECT_CACHE_MS) {
    return statusCache.socketAvailable || statusCache.cliAvailable;
  }

  let socketAvailable = false;
  let reason = 'missing';
  const access = checkSocketAccess(socketPath);
  if (access.accessible) {
    const ping = await dockerSocketGet('/_ping', { timeoutMs: 1500, parseJson: false });
    if (ping.ok && ping.statusCode === 200) {
      socketAvailable = true;
      reason = 'ok';
    } else if (ping.code === 'EACCES' || ping.code === 'EPERM') {
      reason = 'permission-denied';
    } else {
      reason = 'unreachable';
    }
  } else {
    reason = access.reason;
  }

  let cliAvailable = false;
  let composeMode = null;
  if (process.env.HOMELAB_DISABLE_DOCKER_CLI !== '1') {
    try {
      await execFileAsync('docker', ['info', '--format', '{{.ServerVersion}}'], { timeout: 3000 });
      cliAvailable = true;
      if (reason !== 'ok') reason = 'ok';
    } catch {
      cliAvailable = false;
    }

    if (cliAvailable) {
      try {
        await execFileAsync('docker', ['compose', 'version'], { timeout: 3000 });
        composeMode = 'plugin';
      } catch {
        try {
          await execFileAsync('docker-compose', ['--version'], { timeout: 3000 });
          composeMode = 'standalone';
        } catch {
          composeMode = null;
        }
      }
    }
  }

  statusCache = {
    at: Date.now(),
    socketPath,
    socketAvailable,
    cliAvailable,
    composeMode,
    reason,
  };
  return socketAvailable || cliAvailable;
}

export function isDockerSocketAvailable() {
  return Boolean(statusCache.socketAvailable);
}

export function isDockerCliAvailable() {
  return Boolean(statusCache.cliAvailable);
}

export function isDockerAvailable() {
  return Boolean(statusCache.socketAvailable || statusCache.cliAvailable);
}

export function isComposeAvailable() {
  return Boolean(statusCache.composeMode);
}

export function getDockerStatus() {
  return {
    socketPath: statusCache.socketPath || getDockerSocketPath(),
    socketAvailable: Boolean(statusCache.socketAvailable),
    cliAvailable: Boolean(statusCache.cliAvailable),
    composeAvailable: Boolean(statusCache.composeMode),
    reason: statusCache.reason || (process.env.K_SERVICE ? 'preview' : 'missing'),
  };
}

function parseCliLabel(labelsStr, key) {
  const raw = String(labelsStr || '');
  if (!raw || !key) return '';
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = raw.match(new RegExp(`(?:^|,)${escaped}=([^,]*)`));
  return match ? match[1].trim() : '';
}

function parseComposeProject(labelsStr) {
  return parseCliLabel(labelsStr, 'com.docker.compose.project');
}

function parseHealthStatus(statusStr) {
  const raw = String(statusStr || '');
  if (/\(healthy\)/i.test(raw)) return 'healthy';
  if (/\(unhealthy\)/i.test(raw)) return 'unhealthy';
  if (/\(starting\)/i.test(raw)) return 'starting';
  return 'none';
}

function pickBestWebPort(publishedPorts = []) {
  if (!Array.isArray(publishedPorts) || !publishedPorts.length) return null;
  const tcp = publishedPorts.filter((p) => (p.type || 'tcp') === 'tcp' && Number(p.publicPort) > 0);
  const candidates = tcp.length ? tcp : publishedPorts.filter((p) => Number(p.publicPort) > 0);
  if (!candidates.length) return null;

  const isPublicBind = (ip) => !ip || ip === '0.0.0.0' || ip === '::' || ip === '[::]';
  const score = (p) => {
    let s = 0;
    if (isPublicBind(p.ip)) s += 100;
    if (COMMON_WEB_PORTS.has(Number(p.publicPort))) s += 50;
    if (COMMON_WEB_PORTS.has(Number(p.privatePort))) s += 25;
    if (Number(p.publicPort) === 80 || Number(p.publicPort) === 443) s += 10;
    return s;
  };
  const sorted = [...candidates].sort((a, b) => {
    const ds = score(b) - score(a);
    if (ds !== 0) return ds;
    return Number(a.publicPort) - Number(b.publicPort);
  });
  return Number(sorted[0].publicPort) || null;
}

function normalizeEnginePorts(rawPorts) {
  const seen = new Set();
  const publishedPorts = [];
  for (const p of Array.isArray(rawPorts) ? rawPorts : []) {
    const pub = Number(p?.PublicPort) || 0;
    const priv = Number(p?.PrivatePort) || 0;
    if (pub <= 0) continue;
    const ip = String(p?.IP || '0.0.0.0').trim();
    const type = String(p?.Type || 'tcp').toLowerCase();
    const key = `${ip}:${pub}->${priv}/${type}`;
    if (seen.has(key)) continue;
    seen.add(key);
    publishedPorts.push({ ip, publicPort: pub, privatePort: priv, type });
  }
  const portsText = publishedPorts.map((p) => `${p.ip}:${p.publicPort}->${p.privatePort}/${p.type}`).join(', ');
  return { publishedPorts, portsText, webPort: pickBestWebPort(publishedPorts) };
}

function parseCliPorts(portsStr) {
  const raw = String(portsStr || '');
  const seen = new Set();
  const publishedPorts = [];
  const re = /(?:([0-9a-fA-F.:[\]]+):)?(\d+)->(\d+)\/(tcp|udp)/g;
  let m;
  while ((m = re.exec(raw)) !== null) {
    const ip = (m[1] || '0.0.0.0').replace(/^\[|\]$/g, '');
    const pub = Number(m[2]) || 0;
    const priv = Number(m[3]) || 0;
    const type = (m[4] || 'tcp').toLowerCase();
    const key = `${ip}:${pub}->${priv}/${type}`;
    if (pub <= 0 || seen.has(key)) continue;
    seen.add(key);
    publishedPorts.push({ ip, publicPort: pub, privatePort: priv, type });
  }
  return { publishedPorts, webPort: pickBestWebPort(publishedPorts) };
}

function sortContainers(containers) {
  containers.sort((a, b) => {
    const aRun = a.state === 'running' ? 0 : 1;
    const bRun = b.state === 'running' ? 0 : 1;
    if (aRun !== bRun) return aRun - bRun;
    return a.name.localeCompare(b.name);
  });
  return containers;
}

export async function listHostContainers({ force = false, runningOnly = false } = {}) {
  await detectDocker(force);
  const status = getDockerStatus();
  if (!status.socketAvailable && !status.cliAvailable) {
    return { available: false, source: 'none', reason: status.reason, containers: [] };
  }

  const now = Date.now();
  if (
    !force &&
    containersCache.result &&
    containersCache.runningOnly === runningOnly &&
    now - containersCache.at < LIST_CACHE_MS
  ) {
    return containersCache.result;
  }

  if (status.socketAvailable) {
    const query = runningOnly ? '/containers/json' : '/containers/json?all=1';
    const res = await dockerSocketGet(query, { timeoutMs: 3000, parseJson: true });
    if (res.ok && Array.isArray(res.data)) {
      const containers = res.data.map((c) => {
        const rawName = Array.isArray(c.Names) && c.Names.length ? c.Names[0] : (c.Name || c.Id || '');
        const name = String(rawName).replace(/^\/+/, '');
        const labels = c.Labels && typeof c.Labels === 'object' ? c.Labels : {};
        const { publishedPorts, portsText, webPort } = normalizeEnginePorts(c.Ports);
        return {
          id: String(c.Id || '').slice(0, 12),
          name,
          image: String(c.Image || ''),
          state: String(c.State || '').toLowerCase(),
          status: String(c.Status || ''),
          health: parseHealthStatus(c.Status),
          ports: portsText,
          publishedPorts,
          webPort,
          composeProject: String(labels['com.docker.compose.project'] || ''),
          composeService: String(labels['com.docker.compose.service'] || ''),
          composeWorkingDir: String(labels['com.docker.compose.project.working_dir'] || ''),
          composeConfigFiles: String(labels['com.docker.compose.project.config_files'] || ''),
          labels,
          createdAt: c.Created ? new Date(Number(c.Created) * 1000).toISOString() : '',
        };
      });
      sortContainers(containers);
      const out = { available: true, source: 'socket', reason: 'ok', containers };
      containersCache = { at: now, runningOnly, result: out };
      return out;
    }
    if (!status.cliAvailable) {
      const reason = res.code === 'EACCES' || res.code === 'EPERM' ? 'permission-denied' : 'unreachable';
      return { available: false, source: 'none', reason, containers: [] };
    }
  }

  if (status.cliAvailable) {
    try {
      const args = runningOnly ? ['ps', '--format', '{{json .}}'] : ['ps', '-a', '--format', '{{json .}}'];
      const { stdout } = await execFileAsync('docker', args, { timeout: 5000, maxBuffer: 2 * 1024 * 1024 });
      const containers = stdout
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((line) => {
          try {
            const c = JSON.parse(line);
            const name = String(c.Names || '').replace(/^\/+/, '');
            const ports = String(c.Ports || '');
            const { publishedPorts, webPort } = parseCliPorts(ports);
            return {
              id: String(c.ID || ''),
              name,
              image: String(c.Image || ''),
              state: String(c.State || '').toLowerCase(),
              status: String(c.Status || ''),
              health: parseHealthStatus(c.Status),
              ports,
              publishedPorts,
              webPort,
              composeProject: parseComposeProject(c.Labels),
              composeService: parseCliLabel(c.Labels, 'com.docker.compose.service'),
              composeWorkingDir: parseCliLabel(c.Labels, 'com.docker.compose.project.working_dir'),
              composeConfigFiles: parseCliLabel(c.Labels, 'com.docker.compose.project.config_files'),
              labels: {},
              createdAt: String(c.CreatedAt || ''),
            };
          } catch {
            return null;
          }
        })
        .filter(Boolean);
      sortContainers(containers);
      const out = { available: true, source: 'cli', reason: 'ok', containers };
      containersCache = { at: now, runningOnly, result: out };
      return out;
    } catch {
      return { available: false, source: 'none', reason: 'unreachable', containers: [] };
    }
  }

  return { available: false, source: 'none', reason: status.reason, containers: [] };
}

const STATS_CACHE_MS = 6000;
let statsCache = { at: 0, data: {} };

function parseMemToMb(raw) {
  const part = String(raw || '').split('/')[0].trim();
  const m = part.match(/^([0-9.]+)\s*(b|kib|kb|mib|mb|gib|gb|tib|tb)$/i);
  if (!m) return 0;
  const val = parseFloat(m[1]);
  if (!Number.isFinite(val)) return 0;
  const unit = m[2].toLowerCase();
  if (unit === 'b') return val / (1024 * 1024);
  if (unit === 'kib') return val / 1024;
  if (unit === 'kb') return val / 1000;
  if (unit === 'mib' || unit === 'mb') return val;
  if (unit === 'gib') return val * 1024;
  if (unit === 'gb') return val * 1000;
  if (unit === 'tib') return val * 1024 * 1024;
  if (unit === 'tb') return val * 1000 * 1000;
  return val;
}

export async function getContainerStatsSnapshot({ force = false } = {}) {
  if (process.env.K_SERVICE) return {};
  await detectDocker();
  if (!isDockerCliAvailable()) return {};
  const now = Date.now();
  if (!force && statsCache.at > 0 && now - statsCache.at < STATS_CACHE_MS) {
    return statsCache.data;
  }
  try {
    const { stdout } = await execFileAsync(
      'docker',
      ['stats', '--no-stream', '--format', '{{json .}}'],
      { timeout: 4000, maxBuffer: 1024 * 1024 }
    );
    const out = {};
    for (const line of stdout.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const row = JSON.parse(trimmed);
        const name = String(row.Name || '').replace(/^\/+/, '').trim();
        if (!name) continue;
        const cpuPct = parseFloat(String(row.CPUPerc || '0').replace('%', '')) || 0;
        const memPct = parseFloat(String(row.MemPerc || '0').replace('%', '')) || 0;
        const memoryMb = Math.round(parseMemToMb(row.MemUsage) * 10) / 10;
        out[name] = {
          cpuPct: Math.round(cpuPct * 10) / 10,
          memPct: Math.round(memPct * 10) / 10,
          memoryMb,
        };
      } catch {
        // Skip malformed stat row
      }
    }
    statsCache = { at: now, data: out };
    return out;
  } catch {
    return {};
  }
}

function demuxDockerLogs(buf) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) return '';
  // Check whether buffer matches Docker multiplexed stream headers (streamType 0/1/2, bytes 1-3 = 0).
  const looksMultiplexed =
    buf.length >= 8 &&
    buf[0] <= 2 &&
    buf[1] === 0 &&
    buf[2] === 0 &&
    buf[3] === 0;
  if (!looksMultiplexed) {
    return buf.toString('utf8').trim();
  }
  const parts = [];
  let offset = 0;
  while (offset + 8 <= buf.length) {
    const stream = buf[offset];
    if (stream > 2 || buf[offset + 1] !== 0 || buf[offset + 2] !== 0 || buf[offset + 3] !== 0) {
      parts.push(buf.subarray(offset));
      break;
    }
    const size = buf.readUInt32BE(offset + 4);
    offset += 8;
    if (size === 0) continue;
    const end = Math.min(buf.length, offset + size);
    parts.push(buf.subarray(offset, end));
    offset = end;
  }
  return Buffer.concat(parts).toString('utf8').trim();
}

export async function controlHostContainer(name, action) {
  const safe = safeContainerName(name);
  const allowed = ['start', 'stop', 'restart', 'rm'];
  if (!safe || !allowed.includes(action)) {
    return { ok: false, error: 'Invalid container name or action.' };
  }
  await detectDocker();
  const status = getDockerStatus();
  if (!status.cliAvailable) {
    return {
      ok: false,
      available: status.socketAvailable,
      readOnly: true,
      error: 'Docker socket is in read-only discovery mode.',
    };
  }
  try {
    const args = action === 'rm' ? ['rm', '-f', safe] : [action, safe];
    const { stdout } = await execFileAsync('docker', args, { timeout: 10000 });
    containersCache.at = 0;
    return { ok: true, output: stdout.trim() };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export async function getHostContainerLogs(name, tail = 100) {
  const safe = safeContainerName(name);
  if (!safe) return { ok: false, available: false, logs: '' };
  await detectDocker();
  const status = getDockerStatus();
  if (!status.socketAvailable && !status.cliAvailable) {
    return { ok: false, available: false, logs: '' };
  }
  const lines = Math.max(10, Math.min(500, Number(tail) || 100));

  if (status.socketAvailable && !status.cliAvailable) {
    const res = await dockerSocketGet(
      `/containers/${encodeURIComponent(safe)}/logs?stdout=1&stderr=1&tail=${lines}`,
      { timeoutMs: 4000, parseJson: false, asBuffer: true }
    );
    if (!res.ok) {
      return { ok: false, available: true, logs: '', error: res.error || `HTTP ${res.statusCode}` };
    }
    return { ok: true, available: true, logs: demuxDockerLogs(res.data) };
  }

  try {
    const { stdout, stderr } = await execFileAsync(
      'docker',
      ['logs', '--tail', String(lines), safe],
      { timeout: 5000, maxBuffer: 1024 * 1024 }
    );
    return { ok: true, available: true, logs: (stdout + '\n' + stderr).trim() };
  } catch (err) {
    return { ok: false, available: true, logs: '', error: err.message };
  }
}

export function validateSafeComposeYaml(composeYaml) {
  const raw = String(composeYaml || '');
  if (/(?:^|\n)\s*privileged\s*:\s*(?:true|yes|1)\b/i.test(raw)) {
    return { ok: false, error: 'Safe Mode blocked "privileged: true" in Docker Compose. Turn off Safe Mode in Settings to deploy privileged containers.' };
  }
  if (/(?:^|\n)\s*(?:pid|ipc|userns_mode)\s*:\s*['"]?host['"]?\b/i.test(raw)) {
    return { ok: false, error: 'Safe Mode blocked host namespace sharing (pid/ipc/userns_mode: host). Turn off Safe Mode in Settings for advanced containers.' };
  }
  if (/(?:^|\n)\s*-\s*['"]?(?:SYS_ADMIN|ALL)['"]?\s*(?:\n|$)/i.test(raw)) {
    return { ok: false, error: 'Safe Mode blocked elevated Linux capabilities (SYS_ADMIN / ALL). Turn off Safe Mode in Settings to allow.' };
  }
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^\s*-\s*["']?([^:"'\s]+):[^"'\n]+["']?\s*$/);
    if (!m) continue;
    const hostPath = m[1].trim();
    if (!hostPath.startsWith('/')) continue;
    const normalized = path.posix.normalize(hostPath);
    if (
      normalized === '/' ||
      normalized === '/etc' || normalized.startsWith('/etc/') ||
      normalized === '/boot' || normalized.startsWith('/boot/') ||
      normalized === '/root' || normalized.startsWith('/root/') ||
      normalized === '/proc' || normalized.startsWith('/proc/') ||
      normalized === '/sys' || normalized.startsWith('/sys/')
    ) {
      return { ok: false, error: `Safe Mode blocked sensitive host mount "${normalized}". Use Vault folders under /mnt/user/ or turn off Safe Mode in Settings.` };
    }
  }
  return { ok: true };
}

function rewriteComposeVolumes(composeYaml, storageRoot) {
  const cleanRoot = path.resolve(storageRoot);
  const rewritten = String(composeYaml || '').replaceAll('/mnt/user/', `${cleanRoot}/`);
  const lines = rewritten.split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^\s*-\s*["']?([^:"'\s]+):[^"'\n]+["']?\s*$/);
    if (!m) continue;
    const hostPath = m[1].trim();
    if (!hostPath.startsWith(`${cleanRoot}${path.sep}`)) continue;
    const resolved = path.resolve(hostPath);
    if (!resolved.startsWith(`${cleanRoot}${path.sep}`)) continue;
    if (!path.extname(resolved)) {
      try {
        fs.mkdirSync(resolved, { recursive: true });
      } catch {
        // Ignore directory creation failure; docker compose will report if fatal
      }
    }
  }
  return rewritten;
}

function composeCmdAndArgs(project, filePath, tailArgs) {
  if (statusCache.composeMode === 'standalone') {
    return { cmd: 'docker-compose', args: ['-p', project, '-f', filePath, ...tailArgs] };
  }
  return { cmd: 'docker', args: ['compose', '-p', project, '-f', filePath, ...tailArgs] };
}

export async function deployComposeStack(stackSlug, composeYaml, storageRoot) {
  const slug = safeStackSlug(stackSlug);
  if (!slug) return { ok: false, error: 'Invalid stack name.' };
  await detectDocker();
  if (!statusCache.cliAvailable || !statusCache.composeMode) {
    return { ok: false, error: 'Docker Compose is not available on this host.' };
  }
  const cleanRoot = path.resolve(storageRoot);
  const stackDir = path.join(cleanRoot, 'appdata', slug);
  if (!stackDir.startsWith(cleanRoot + path.sep)) {
    return { ok: false, error: 'Invalid stack directory.' };
  }
  const filePath = path.join(stackDir, 'docker-compose.yml');
  const project = `homelab-${slug}`;
  try {
    fs.mkdirSync(stackDir, { recursive: true });
    const finalYaml = rewriteComposeVolumes(composeYaml, cleanRoot);
    fs.writeFileSync(filePath, finalYaml, { encoding: 'utf8', mode: 0o640 });
    const { cmd, args } = composeCmdAndArgs(project, filePath, ['up', '-d']);
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      cwd: stackDir,
      timeout: 120000,
      maxBuffer: 4 * 1024 * 1024,
    });
    containersCache.at = 0;
    return { ok: true, project, stackDir, output: (stdout + '\n' + stderr).trim() };
  } catch (err) {
    return { ok: false, error: err.stderr?.trim() || err.message };
  }
}

export async function removeComposeStack(stackSlug, storageRoot) {
  const slug = safeStackSlug(stackSlug);
  if (!slug) return { ok: false, error: 'Invalid stack name.' };
  await detectDocker();
  if (!statusCache.cliAvailable || !statusCache.composeMode) {
    return { ok: false, error: 'Docker Compose is not available on this host.' };
  }
  const cleanRoot = path.resolve(storageRoot);
  const stackDir = path.join(cleanRoot, 'appdata', slug);
  const filePath = path.join(stackDir, 'docker-compose.yml');
  if (!stackDir.startsWith(cleanRoot + path.sep) || !fs.existsSync(filePath)) {
    return { ok: false, error: 'Compose file not found.' };
  }
  const project = `homelab-${slug}`;
  try {
    const { cmd, args } = composeCmdAndArgs(project, filePath, ['down']);
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      cwd: stackDir,
      timeout: 60000,
      maxBuffer: 2 * 1024 * 1024,
    });
    containersCache.at = 0;
    return { ok: true, output: (stdout + '\n' + stderr).trim() };
  } catch (err) {
    return { ok: false, error: err.stderr?.trim() || err.message };
  }
}

export async function controlComposeStack({ slug, composeProject, composeFile, containerNames = [] } = {}, action, storageRoot) {
  const allowed = ['start', 'stop', 'restart', 'update'];
  if (!allowed.includes(action)) {
    return { ok: false, error: `Invalid stack action "${action}". Use start, stop, restart, or update.` };
  }
  await detectDocker();
  if (!statusCache.cliAvailable) {
    return { ok: false, readOnly: true, error: 'Docker CLI is not available (read-only socket discovery mode).' };
  }

  const safeSlug = safeStackSlug(slug || composeProject || '');
  let candidateFile = '';
  if (composeFile) {
    const first = String(composeFile).split(',')[0].trim();
    if (first && fs.existsSync(first) && fs.statSync(first).isFile()) {
      candidateFile = path.resolve(first);
    }
  }
  if (!candidateFile && safeSlug && storageRoot) {
    const cleanRoot = path.resolve(storageRoot);
    const localFile = path.join(cleanRoot, 'appdata', safeSlug, 'docker-compose.yml');
    if (localFile.startsWith(cleanRoot + path.sep) && fs.existsSync(localFile)) {
      candidateFile = localFile;
    }
  }

  if (candidateFile && statusCache.composeMode) {
    const project = safeStackSlug(composeProject) || (safeSlug ? `homelab-${safeSlug}` : 'homelab-stack');
    const cwd = path.dirname(candidateFile);
    try {
      if (action === 'update') {
        const pull = composeCmdAndArgs(project, candidateFile, ['pull']);
        const pullRes = await execFileAsync(pull.cmd, pull.args, {
          cwd,
          timeout: 180000,
          maxBuffer: 4 * 1024 * 1024,
        });
        const up = composeCmdAndArgs(project, candidateFile, ['up', '-d']);
        const upRes = await execFileAsync(up.cmd, up.args, {
          cwd,
          timeout: 180000,
          maxBuffer: 4 * 1024 * 1024,
        });
        containersCache.at = 0;
        statsCache.at = 0;
        return {
          ok: true,
          mode: 'compose',
          project,
          output: [pullRes.stdout, pullRes.stderr, upRes.stdout, upRes.stderr].filter(Boolean).join('\n').trim(),
        };
      }
      const { cmd, args } = composeCmdAndArgs(project, candidateFile, [action]);
      const { stdout, stderr } = await execFileAsync(cmd, args, {
        cwd,
        timeout: 90000,
        maxBuffer: 2 * 1024 * 1024,
      });
      containersCache.at = 0;
      statsCache.at = 0;
      return { ok: true, mode: 'compose', project, output: `${stdout}\n${stderr}`.trim() };
    } catch (err) {
      return { ok: false, mode: 'compose', error: err.stderr?.trim() || err.message };
    }
  }

  if (action === 'update') {
    return { ok: false, error: 'Stack compose file not found on host; pull/update requires a Docker Compose file.' };
  }

  const names = (Array.isArray(containerNames) ? containerNames : []).map(safeContainerName).filter(Boolean);
  if (!names.length) {
    return { ok: false, error: 'No containers or compose file found for this stack.' };
  }
  const results = [];
  for (const name of names) {
    results.push({ name, ...(await controlHostContainer(name, action)) });
  }
  containersCache.at = 0;
  statsCache.at = 0;
  const allOk = results.every((r) => r.ok);
  return {
    ok: allOk,
    mode: 'containers',
    results,
    error: allOk ? null : results.filter((r) => !r.ok).map((r) => `${r.name}: ${r.error}`).join('; '),
  };
}

export async function inspectHostDisks() {
  try {
    const { stdout } = await execFileAsync(
      'lsblk',
      ['-J', '-b', '-o', 'NAME,SIZE,TYPE,MOUNTPOINT,FSTYPE,MODEL'],
      { timeout: 4000, maxBuffer: 1024 * 1024 }
    );
    const parsed = JSON.parse(stdout);
    const devices = (parsed.blockdevices || [])
      .filter((d) => d.type === 'disk' && Number(d.size) > 0)
      .map((d) => ({
        device: `/dev/${d.name}`,
        name: d.name,
        model: (d.model || 'Block Device').trim(),
        sizeGb: Math.round((Number(d.size) / 1073741824) * 10) / 10,
        fstype: d.fstype || '',
        mountpoint: d.mountpoint || '',
        children: Array.isArray(d.children)
          ? d.children.map((c) => ({
              device: `/dev/${c.name}`,
              sizeGb: Math.round((Number(c.size) / 1073741824) * 10) / 10,
              fstype: c.fstype || '',
              mountpoint: c.mountpoint || '',
            }))
          : [],
      }));
    return { available: true, devices };
  } catch {
    return { available: false, devices: [] };
  }
}
