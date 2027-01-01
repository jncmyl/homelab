import { isPrivateProbeHost, probeAgentNode, sanitizeNodeForClient } from '../lib/agent.js';
import {
  addLog,
  applyDashboardConfig,
  createSnapshot,
  exportDashboardConfig,
  loadState,
  makeId,
  sanitizeHttpUrl,
  saveState,
  syncExternalConfigIfChanged,
  writeDashboardConfigFileBestEffort,
} from '../lib/store.js';

export async function handleNodeAndConfigRoutes({ req, res, pathname, sendJson, readJsonBody }) {
  // Portable Declarative Dashboard Config (dashboard.config.json)
  if (req.method === 'GET' && pathname === '/api/config') {
    const s = loadState();
    syncExternalConfigIfChanged(s);
    sendJson(res, 200, exportDashboardConfig(s), {
      'Content-Disposition': 'inline; filename="dashboard.config.json"',
    });
    return true;
  }

  if (req.method === 'PUT' && pathname === '/api/config') {
    const body = await readJsonBody(req);
    const s = loadState();
    createSnapshot('Before Dashboard Config Update');
    try {
      applyDashboardConfig(s, body);
    } catch (err) {
      sendJson(res, 400, { error: err.message || 'Invalid config payload.' });
      return true;
    }
    s._hasExternalConfig = true;
    addLog('success', 'config', 'Updated dashboard configuration.');
    saveState(s);
    writeDashboardConfigFileBestEffort(s);
    sendJson(res, 200, { ok: true, config: exportDashboardConfig(s) });
    return true;
  }

  // Cluster Nodes CRUD & Safe LAN/Tailscale Health + Agent Probes
  if (req.method === 'GET' && pathname === '/api/nodes') {
    const s = loadState();
    sendJson(res, 200, { nodes: (s.nodes || []).map(sanitizeNodeForClient) });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/nodes/metrics') {
    const s = loadState();
    const nodes = Array.isArray(s.nodes) ? s.nodes : [];
    const results = {};
    for (const n of nodes) {
      if (!n.agentUrl || !n.agentToken) continue;
      if (process.env.K_SERVICE) continue;
      const probe = await probeAgentNode(n);
      if (probe) {
        n.status = probe.status;
        n.liveMetrics = probe.liveMetrics;
        results[n.id] = probe;
      }
    }
    sendJson(res, 200, { metrics: results, nodes: nodes.map(sanitizeNodeForClient) });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/nodes/probe') {
    const s = loadState();
    const nodes = Array.isArray(s.nodes) ? s.nodes : [];
    if (process.env.K_SERVICE) {
      sendJson(res, 200, { simulated: true, nodes: nodes.map(sanitizeNodeForClient) });
      return true;
    }
    let probed = 0;
    for (const n of nodes) {
      if (n.agentUrl && n.agentToken) {
        const agentResult = await probeAgentNode(n);
        if (agentResult) {
          probed += 1;
          n.status = agentResult.status;
          n.liveMetrics = agentResult.liveMetrics;
          continue;
        }
      }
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
    sendJson(res, 200, { simulated: false, probed, nodes: nodes.map(sanitizeNodeForClient) });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/nodes') {
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim().slice(0, 48);
    if (!name) {
      sendJson(res, 400, { error: 'Node name is required.' });
      return true;
    }
    const rawHealth = String(body.healthUrl || '').trim();
    const healthUrl = sanitizeHttpUrl(rawHealth);
    if (rawHealth && !healthUrl) {
      sendJson(res, 400, { error: 'Health URL must start with http:// or https://.' });
      return true;
    }
    const rawAgent = String(body.agentUrl || '').trim();
    const agentUrl = sanitizeHttpUrl(rawAgent);
    if (rawAgent && !agentUrl) {
      sendJson(res, 400, { error: 'Agent URL must start with http:// or https://.' });
      return true;
    }
    const agentToken = String(body.agentToken || '').trim().slice(0, 256);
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
      agentUrl,
      agentToken,
      status: body.status === 'offline' ? 'offline' : 'online',
      isLocal: false,
      isDemoSample: false,
    };
    s.nodes.push(node);
    addLog('success', 'cluster', `Added cluster node "${node.name}" (${node.ip || node.hostname}).`);
    saveState(s);
    sendJson(res, 201, sanitizeNodeForClient(node));
    return true;
  }

  const nodeMatch = pathname.match(/^\/api\/nodes\/([^/]+)$/);
  if (nodeMatch) {
    const s = loadState();
    if (!Array.isArray(s.nodes)) s.nodes = [];
    const node = s.nodes.find((n) => n.id === nodeMatch[1]);
    if (!node) {
      sendJson(res, 404, { error: 'Node not found.' });
      return true;
    }
    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      if (body.name !== undefined) {
        const clean = String(body.name).trim().slice(0, 48);
        if (!clean) {
          sendJson(res, 400, { error: 'Node name cannot be empty.' });
          return true;
        }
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
          sendJson(res, 400, { error: 'Health URL must start with http:// or https://.' });
          return true;
        }
        node.healthUrl = cleanHealth;
      }
      if (body.agentUrl !== undefined) {
        const rawAgent = String(body.agentUrl || '').trim();
        const cleanAgent = sanitizeHttpUrl(rawAgent);
        if (rawAgent && !cleanAgent) {
          sendJson(res, 400, { error: 'Agent URL must start with http:// or https://.' });
          return true;
        }
        node.agentUrl = cleanAgent;
      }
      if (body.agentToken !== undefined) {
        node.agentToken = String(body.agentToken || '').trim().slice(0, 256);
      }
      if (body.ip !== undefined) node.ip = String(body.ip).trim().slice(0, 45);
      if (body.status === 'online' || body.status === 'offline') node.status = body.status;
      addLog('info', 'cluster', `Updated node "${node.name}" (${node.status}).`);
      saveState(s);
      sendJson(res, 200, sanitizeNodeForClient(node));
      return true;
    }
    if (req.method === 'DELETE') {
      if (s.nodes.length <= 1) {
        sendJson(res, 400, { error: 'At least one node is required.' });
        return true;
      }
      if (node.isLocal && s.settings.safeMode !== false) {
        sendJson(res, 403, { error: 'Safe Mode: cannot remove the local primary node.' });
        return true;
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
      sendJson(res, 200, { deleted: node.id, reassignedTo: fallbackNode.id, reassigned });
      return true;
    }
  }

  return false;
}
