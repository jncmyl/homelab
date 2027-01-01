import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

export function isPrivateProbeHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'metadata.google.internal' || h.startsWith('169.254.')) return false;
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.local')) return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // Tailscale / CGNAT
  return false;
}

export function sanitizeNodeForClient(node) {
  if (!node || typeof node !== 'object') return node;
  const { agentToken, ...rest } = node;
  return {
    ...rest,
    agentUrl: String(rest.agentUrl || ''),
    hasAgentToken: Boolean(agentToken),
  };
}

export function loadOrCreateAgentToken(dataDir) {
  if (process.env.HOMELAB_AGENT_TOKEN && process.env.HOMELAB_AGENT_TOKEN.trim().length >= 16) {
    return process.env.HOMELAB_AGENT_TOKEN.trim();
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const tokenPath = path.join(dataDir, 'agent-token.json');
  try {
    if (fs.existsSync(tokenPath)) {
      const parsed = JSON.parse(fs.readFileSync(tokenPath, 'utf8'));
      if (parsed?.token && String(parsed.token).length >= 32) {
        return String(parsed.token);
      }
    }
  } catch {
    // Regenerate below
  }
  const token = crypto.randomBytes(32).toString('hex');
  const tmp = `${tokenPath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ token, createdAt: Date.now() }, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, tokenPath);
  try { fs.chmodSync(tokenPath, 0o600); } catch { /* ignore */ }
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

export function startAgentServer({
  port = Number(process.env.HOMELAB_AGENT_PORT ?? process.env.PORT ?? 8091),
  host = process.env.HOMELAB_AGENT_HOST || process.env.HOMELAB_HOST || '0.0.0.0',
  dataDir,
  appVersion = '1.6.0',
  sampleMetrics,
  listHostContainers,
}) {
  const token = loadOrCreateAgentToken(dataDir);
  const send = (res, status, payload) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(JSON.stringify(payload));
  };

  const server = http.createServer(async (req, res) => {
    if (req.method !== 'GET') {
      return send(res, 405, { error: 'Agent mode is strictly read-only (GET only).' });
    }
    if (!timingSafeBearerMatch(req.headers.authorization, token)) {
      return send(res, 401, { error: 'Unauthorized: invalid or missing Bearer token.' });
    }
    const urlPath = (req.url || '/').split('?')[0];
    try {
      if (urlPath === '/agent/health') {
        return send(res, 200, {
          status: 'ok',
          mode: 'agent-readonly',
          version: appVersion,
          hostname: os.hostname(),
          uptimeSec: Math.floor(os.uptime()),
        });
      }
      if (urlPath === '/agent/metrics') {
        const m = typeof sampleMetrics === 'function' ? sampleMetrics() : {};
        let containerCount = null;
        if (typeof listHostContainers === 'function') {
          try {
            const c = await listHostContainers({ force: false });
            if (c?.available && Array.isArray(c.containers)) containerCount = c.containers.length;
          } catch {
            containerCount = null;
          }
        }
        const netValues = m.network && typeof m.network === 'object' ? Object.values(m.network) : [];
        const netRxBps = netValues.reduce((sum, iface) => sum + (Number(iface?.rxBps) || 0), 0) || (m.network?.rxBps ?? 0);
        const netTxBps = netValues.reduce((sum, iface) => sum + (Number(iface?.txBps) || 0), 0) || (m.network?.txBps ?? 0);
        const ramUsedGb = m.memory?.usedGb ?? (
          m.memory?.usedBytes !== undefined
            ? Math.round((m.memory.usedBytes / 1073741824) * 10) / 10
            : 0
        );
        const ramTotalGb = m.memory?.totalGb ?? (
          m.memory?.totalBytes !== undefined
            ? Math.round((m.memory.totalBytes / 1073741824) * 10) / 10
            : Math.round(os.totalmem() / 1073741824)
        );
        return send(res, 200, {
          hostname: os.hostname(),
          version: appVersion,
          uptimeSec: m.uptimeSec ?? Math.floor(os.uptime()),
          cpuPct: m.cpuPercent ?? m.cpu?.pct ?? 0,
          cpuCores: m.cpuCores ?? m.cpu?.cores ?? os.cpus().length,
          tempC: m.cpuTempC ?? m.cpu?.tempC ?? null,
          ramPct: m.memory?.percent ?? m.memory?.pct ?? 0,
          ramUsedGb,
          ramTotalGb,
          diskPct: m.disk?.percent ?? m.disk?.pct ?? 0,
          diskUsedGb: m.disk?.usedGb ?? 0,
          diskTotalGb: m.disk?.totalGb ?? 0,
          netRxBps,
          netTxBps,
          containerCount,
          updatedAt: Date.now(),
        });
      }
      if (urlPath === '/agent/containers') {
        if (typeof listHostContainers !== 'function') {
          return send(res, 200, { available: false, containers: [] });
        }
        const c = await listHostContainers({ force: false });
        return send(res, 200, {
          available: Boolean(c?.available),
          containers: Array.isArray(c?.containers) ? c.containers : [],
        });
      }
      return send(res, 404, { error: 'Unknown agent endpoint.' });
    } catch (err) {
      return send(res, 500, { error: err.message || 'Agent error.' });
    }
  });

  server.listen(port, host, () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    console.log(`HomeLab Read-Only Agent v${appVersion} listening on http://${host}:${actualPort}`);
    console.log(`Agent Bearer token : ${token}`);
    console.log(`Add this node in your primary HomeLab under Settings -> Nodes & Backup.`);
  });
  return { server, token };
}

export async function probeAgentNode(node, { fetchFn = globalThis.fetch } = {}) {
  const base = String(node?.agentUrl || '').trim().replace(/\/+$/, '');
  const token = String(node?.agentToken || '').trim();
  if (!base || !token) return null;
  let parsed;
  try {
    parsed = new URL(base);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return null;
  if (!isPrivateProbeHost(parsed.hostname)) return null;

  try {
    const resp = await fetchFn(`${parsed.origin}/agent/metrics`, {
      redirect: 'manual',
      signal: AbortSignal.timeout(2500),
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
    if (!resp.ok) {
      return { status: 'offline', liveMetrics: null };
    }
    const data = await resp.json();
    return {
      status: 'online',
      liveMetrics: {
        cpuPct: Number(data.cpuPct) || 0,
        ramPct: Number(data.ramPct) || 0,
        diskPct: Number(data.diskPct) || 0,
        containerCount: data.containerCount ?? null,
        tempC: data.tempC ?? null,
        uptimeSec: Number(data.uptimeSec) || 0,
        updatedAt: Date.now(),
      },
    };
  } catch {
    return { status: 'offline', liveMetrics: null };
  }
}
