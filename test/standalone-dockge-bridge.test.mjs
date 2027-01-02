import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createStandaloneBridgeServer } from '../home-assistant/standalone/ha-docker-bridge.mjs';

describe('Standalone Dockge -> Home Assistant Docker Socket Bridge', () => {
  let socketPath;
  let tmpRoot;
  let stacksDir;
  let dataDir;
  let mockDockerServer;
  let bridge;
  let baseUrl;
  let token;
  let dockerCalls = [];

  const containers = [
    {
      Id: 'aaa111222333',
      Names: ['/home-assistant'],
      Image: 'ghcr.io/home-assistant/home-assistant:stable',
      State: 'running',
      Status: 'Up 3 hours (healthy)',
      Ports: [{ IP: '0.0.0.0', PublicPort: 8123, PrivatePort: 8123, Type: 'tcp' }],
      Labels: {
        'com.docker.compose.project': 'home-assistant',
        'com.docker.compose.service': 'homeassistant',
        'com.docker.compose.project.config_files': '/opt/stacks/home-assistant/compose.yaml',
      },
    },
    {
      Id: 'bbb111222333',
      Names: ['/dockge'],
      Image: 'louislam/dockge:1',
      State: 'running',
      Status: 'Up 3 hours',
      Ports: [{ IP: '0.0.0.0', PublicPort: 5001, PrivatePort: 5001, Type: 'tcp' }],
      Labels: {
        'com.docker.compose.project': 'dockge',
        'com.docker.compose.service': 'dockge',
      },
    },
    {
      Id: 'ccc111222333',
      Names: ['/media-jellyfin'],
      Image: 'jellyfin/jellyfin:latest',
      State: 'running',
      Status: 'Up 2 hours (healthy)',
      Ports: [{ IP: '0.0.0.0', PublicPort: 8096, PrivatePort: 8096, Type: 'tcp' }],
      Labels: {
        'com.docker.compose.project': 'media',
        'com.docker.compose.service': 'jellyfin',
      },
    },
    {
      Id: 'ddd111222333',
      Names: ['/media-sonarr'],
      Image: 'linuxserver/sonarr:latest',
      State: 'running',
      Status: 'Up 2 hours (unhealthy)',
      Ports: [{ IP: '0.0.0.0', PublicPort: 8989, PrivatePort: 8989, Type: 'tcp' }],
      Labels: {
        'com.docker.compose.project': 'media',
        'com.docker.compose.service': 'sonarr',
      },
    },
    {
      Id: 'eee111222333',
      Names: ['/ollama'],
      Image: 'ollama/ollama:latest',
      State: 'running',
      Status: 'Up 1 hour',
      Ports: [{ IP: '0.0.0.0', PublicPort: 11434, PrivatePort: 11434, Type: 'tcp' }],
      Labels: {},
    },
  ];

  before(async () => {
    const id = crypto.randomBytes(4).toString('hex');
    socketPath = `/tmp/hl-dk-${id}.sock`;
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-standalone-'));
    stacksDir = path.join(tmpRoot, 'stacks');
    dataDir = path.join(tmpRoot, 'data');

    // Create a stopped/down Dockge stack directory with compose.yaml
    const stoppedDir = path.join(stacksDir, 'paperless-archive');
    fs.mkdirSync(stoppedDir, { recursive: true });
    fs.writeFileSync(
      path.join(stoppedDir, 'compose.yaml'),
      `services:\n  webserver:\n    image: ghcr.io/paperless-ngx/paperless-ngx:latest\n    container_name: paperless-ngx\n    ports:\n      - "8000:8000"\n`,
      'utf8'
    );

    mockDockerServer = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      dockerCalls.push({ method: req.method, url: req.url });

      if (req.method === 'GET' && urlPath === '/containers/json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(containers));
      }
      if (req.method === 'GET' && urlPath.endsWith('/stats')) {
        const isJellyfin = urlPath.includes('ccc111222333');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
          cpu_stats: { cpu_usage: { total_usage: isJellyfin ? 300000000 : 100000000 }, system_cpu_usage: 2000000000, online_cpus: 2 },
          precpu_stats: { cpu_usage: { total_usage: 100000000 }, system_cpu_usage: 1000000000 },
          memory_stats: { usage: isJellyfin ? 629145600 : 262144000, stats: { inactive_file: 104857600 } },
        }));
      }
      if (req.method === 'GET' && urlPath === '/info') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ServerVersion: '27.3.1', MemTotal: 17179869184, NCPU: 4 }));
      }
      if (req.method === 'GET' && urlPath === '/system/df') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
          LayersSize: 4 * 1073741824,
          Containers: [{ SizeRw: 1073741824 }],
          Volumes: [{ UsageData: { Size: 2 * 1073741824 } }],
        }));
      }
      if (req.method === 'POST' && /^\/containers\/[^/]+\/(start|stop|restart)$/.test(urlPath)) {
        const m = urlPath.match(/^\/containers\/([^/]+)\/(start|stop|restart)$/);
        const ct = containers.find((c) => c.Id === m[1] || c.Names[0] === `/${m[1]}`);
        if (ct) {
          if (m[2] === 'stop') {
            if (ct.State === 'exited') {
              res.writeHead(304);
              return res.end();
            }
            ct.State = 'exited';
            ct.Status = 'Exited (0)';
          } else {
            ct.State = 'running';
            ct.Status = 'Up 1 minute (healthy)';
          }
        }
        res.writeHead(204);
        return res.end();
      }
      if (req.method === 'POST' && urlPath === '/images/create') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ status: 'Image is up to date' }));
      }
      res.writeHead(404);
      res.end('Not found');
    });

    await new Promise((resolve) => mockDockerServer.listen(socketPath, resolve));

    bridge = createStandaloneBridgeServer({
      port: 0,
      host: '127.0.0.1',
      dockerSocketPath: socketPath,
      stacksDir,
      dataDir,
      enableWatchdog: false,
      hostname: 'dockge-test',
    });
    token = bridge.token;
    await new Promise((resolve) => bridge.server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${bridge.server.address().port}`;
  });

  after(() => {
    bridge?.server?.close();
    mockDockerServer?.close();
    try { if (fs.existsSync(socketPath)) fs.unlinkSync(socketPath); } catch { /* ignore */ }
    if (tmpRoot) fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('serves public /health and enforces Bearer auth on bridge endpoints', async () => {
    const h = await fetch(`${baseUrl}/health`);
    assert.equal(h.status, 200);
    assert.equal((await h.json()).mode, 'standalone-dockge');

    const helper = await (await fetch(`${baseUrl}/`)).text();
    assert.ok(!helper.includes(token), 'Helper HTML page must never leak the Bearer token');

    assert.equal((await fetch(`${baseUrl}/api/ha/bridge/summary`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/ha/bridge/summary`, { headers: { Authorization: 'Bearer nope' } })).status, 401);
  });

  it('discovers Dockge stacks, standalone containers, stopped compose folders, stats, and dockerDiskGb', async () => {
    const res = await fetch(`${baseUrl}/api/ha/bridge/summary`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(res.status, 200);
    const data = await res.json();

    assert.equal(data.mode, 'live');
    assert.equal(data.host.dockerDiskGb, 7);
    assert.equal(data.host.dockerVersion, '27.3.1');
    assert.equal(data.counts.totalStacks, 5);
    assert.equal(data.counts.stoppedStacks, 1);

    const media = data.stacks.find((s) => s.slug === 'media');
    assert.ok(media);
    assert.equal(media.state, 'degraded');
    assert.equal(media.unhealthyCount, 1);
    assert.equal(media.cpuPct, 40); // 40% (jellyfin) + 0% (sonarr)
    assert.equal(media.memoryMb, 650); // 500 MB + 150 MB
    assert.equal(media.protected, false);

    const paperless = data.stacks.find((s) => s.slug === 'paperless-archive');
    assert.ok(paperless);
    assert.equal(paperless.state, 'stopped');
    assert.equal(paperless.source, 'dockge-stopped');
    assert.equal(paperless.webPort, 8000);

    assert.equal(data.stacks.find((s) => s.slug === 'home-assistant').protected, true);
    assert.equal(data.stacks.find((s) => s.slug === 'dockge').protected, true);
    assert.equal(data.alerts.status, 'critical');
  });

  it('protects home-assistant and dockge while allowing lifecycle + update calls over Unix socket', async () => {
    const haStop = await fetch(`${baseUrl}/api/ha/bridge/stacks/home-assistant/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'stop' }),
    });
    assert.equal(haStop.status, 403);

    const dockgeStop = await fetch(`${baseUrl}/api/ha/bridge/stacks/dockge/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'stop' }),
    });
    assert.equal(dockgeStop.status, 403);

    dockerCalls = [];
    const upd = await fetch(`${baseUrl}/api/ha/bridge/stacks/media/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'update' }),
    });
    assert.equal(upd.status, 200);
    assert.ok(dockerCalls.some((c) => c.method === 'POST' && c.url.startsWith('/images/create?')));
    assert.ok(dockerCalls.some((c) => c.method === 'POST' && c.url.includes('/restart')));
  });

  it('switches Power Modes over Docker socket while skipping protected stacks', async () => {
    const eco = await fetch(`${baseUrl}/api/ha/bridge/mode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ mode: 'eco' }),
    });
    assert.equal(eco.status, 200);
    const ecoJson = await eco.json();
    assert.equal(ecoJson.activeMode, 'eco');
    assert.ok(ecoJson.stopped.includes('ollama'));
    assert.ok(!ecoJson.stopped.includes('home-assistant'));
    assert.ok(!ecoJson.stopped.includes('dockge'));
  });

  it('generates tailored Lovelace, Automations, and REST Package YAML and saves snapshots', async () => {
    const lovelace = await (await fetch(`${baseUrl}/api/ha/bridge/generate/lovelace`, { headers: { Authorization: `Bearer ${token}` } })).text();
    assert.match(lovelace, /switch\.homelab_media/);
    assert.match(lovelace, /switch\.homelab_paperless_archive/);
    assert.match(lovelace, /sensor\.homelab_docker_disk_usage/);

    const automations = await (await fetch(`${baseUrl}/api/ha/bridge/generate/automations`, { headers: { Authorization: `Bearer ${token}` } })).text();
    assert.match(automations, /dockge_night_eco_mode/);

    const pkg = await (await fetch(`${baseUrl}/api/ha/bridge/generate/package`, { headers: { Authorization: `Bearer ${token}` } })).text();
    assert.match(pkg, /\/api\/ha\/bridge\/summary/);

    const snap = await fetch(`${baseUrl}/api/ha/bridge/snapshot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ label: 'Before Upgrade' }),
    });
    assert.equal(snap.status, 201);
    const snapJson = await snap.json();
    assert.equal(snapJson.snapshot.label, 'Before Upgrade');
    assert.ok(fs.existsSync(path.join(dataDir, 'snapshots', `${snapJson.snapshot.id}.json`)));
  });
});
