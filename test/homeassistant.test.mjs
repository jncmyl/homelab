import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  buildDockerStacks,
  evaluateHealthAlerts,
  planPowerModeTransition,
} from '../lib/dockerStacks.js';
import {
  generateAutomationsYaml,
  generateHaYamlPackage,
  generateLovelaceDashboard,
  generatePrewiredHaCompose,
} from '../lib/haBridge.js';
import {
  buildPublishPacket,
  decodeRemainingLength,
  encodeRemainingLength,
  SimpleMqttClient,
} from '../lib/mqttClient.js';

function waitForServer(child) {
  return new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error(`Server start timeout:\n${output}`)), 8000);
    child.stdout.on('data', (chunk) => {
      output += chunk.toString('utf8');
      const m = output.match(/http:\/\/localhost:(\d+)/);
      if (m) {
        clearTimeout(timer);
        resolve(Number(m[1]));
      }
    });
    child.stderr.on('data', (chunk) => {
      output += chunk.toString('utf8');
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited early (${code}):\n${output}`));
    });
  });
}

describe('Docker Stack Aggregation, Power Modes & Health Alerts', () => {
  it('groups compose containers, protects core stacks, and computes health/resources', () => {
    const discovery = {
      mode: 'live',
      containers: [
        {
          name: 'media-jellyfin',
          image: 'jellyfin/jellyfin:latest',
          state: 'running',
          status: 'Up 2 hours (healthy)',
          health: 'healthy',
          composeProject: 'media',
          composeService: 'jellyfin',
          webPort: 8096,
          publishedPorts: [{ publicPort: 8096 }],
          category: 'Media',
          iconKey: 'jellyfin',
          accentColor: '#00A4DC',
        },
        {
          name: 'media-sonarr',
          image: 'linuxserver/sonarr:latest',
          state: 'running',
          status: 'Up 2 hours (unhealthy)',
          health: 'unhealthy',
          composeProject: 'media',
          composeService: 'sonarr',
          webPort: 8989,
          publishedPorts: [{ publicPort: 8989 }],
          category: 'Media Automation',
          iconKey: 'sonarr',
          accentColor: '#00CCFF',
        },
        {
          name: 'home-assistant',
          image: 'ghcr.io/home-assistant/home-assistant:stable',
          state: 'running',
          status: 'Up 5 hours',
          health: 'none',
          composeProject: '',
          webPort: 8123,
          publishedPorts: [{ publicPort: 8123 }],
          category: 'Smart Home',
          iconKey: 'home-assistant',
          accentColor: '#18BCF2',
        },
      ],
    };
    const stats = {
      'media-jellyfin': { cpuPct: 12.5, memoryMb: 512 },
      'media-sonarr': { cpuPct: 2.5, memoryMb: 256 },
    };
    const stacks = buildDockerStacks({ discovery, state: { installedApps: [] }, containerStats: stats, hostOrigin: 'http://192.168.1.10:8080' });
    assert.equal(stacks.length, 2);

    const media = stacks.find((s) => s.slug === 'media');
    assert.ok(media);
    assert.equal(media.state, 'degraded');
    assert.equal(media.runningCount, 2);
    assert.equal(media.totalCount, 2);
    assert.equal(media.unhealthyCount, 1);
    assert.equal(media.cpuPct, 15);
    assert.equal(media.memoryMb, 768);
    assert.equal(media.protected, false);
    assert.equal(media.haEntities.switch, 'switch.homelab_media');

    const ha = stacks.find((s) => s.slug === 'home-assistant');
    assert.ok(ha);
    assert.equal(ha.protected, true);
  });

  it('plans Power Mode transitions without stopping protected stacks', () => {
    const stacks = [
      { slug: 'ollama', category: 'AI & Automation', runningCount: 1, totalCount: 1, protected: false },
      { slug: 'qbittorrent', category: 'Downloads', runningCount: 1, totalCount: 1, protected: false },
      { slug: 'home-assistant', category: 'Smart Home', runningCount: 0, totalCount: 1, protected: true },
      { slug: 'mosquitto', category: 'Downloads', runningCount: 1, totalCount: 1, protected: true },
    ];
    const plan = planPowerModeTransition({ stacks, modeId: 'eco' });
    assert.deepEqual(plan.toStop.map((s) => s.slug).sort(), ['ollama', 'qbittorrent']);
    assert.deepEqual(plan.toStart.map((s) => s.slug), ['home-assistant']);
    assert.deepEqual(plan.skippedProtected.map((s) => s.slug), ['mosquitto']);
  });

  it('evaluates stack, SMART, thermal, RAM, and disk alerts', () => {
    const res = evaluateHealthAlerts({
      stacks: [{ slug: 'arr', entitySlug: 'arr', name: 'Arr', state: 'degraded', unhealthyCount: 1, containers: [{ name: 'sonarr', health: 'unhealthy' }] }],
      metrics: { disk: { percent: 92 }, cpuTempC: 84, memory: { percent: 94 } },
      state: { disks: [{ id: 'd1', name: 'Disk 1', tempC: 55, smart: { status: 'FAILED' } }], array: { status: 'started', parityErrors: 2 } },
      haConfig: { alertThresholds: { diskPercent: 85, cpuTempC: 78, driveTempC: 50, ramPercent: 90 } },
    });
    assert.equal(res.status, 'critical');
    assert.equal(res.healthy, false);
    const cats = new Set(res.alerts.map((a) => a.category));
    assert.ok(cats.has('container_unhealthy'));
    assert.ok(cats.has('disk_smart_fail'));
    assert.ok(cats.has('disk_temp_high'));
    assert.ok(cats.has('storage_high'));
    assert.ok(cats.has('cpu_temp_high'));
    assert.ok(cats.has('ram_high'));
    assert.ok(cats.has('array_degraded'));
  });
});

describe('Home Assistant YAML & Compose Generators', () => {
  it('generates package, Lovelace, automations, and prewired Compose YAML', () => {
    const stacks = [{ slug: 'jellyfin', entitySlug: 'jellyfin', name: 'Jellyfin', protected: false, webUrl: 'http://192.168.1.10:8096/' }];
    const pkg = generateHaYamlPackage({ origin: 'http://192.168.1.10:8080', hostname: 'nasbox', stacks });
    assert.match(pkg, /\/api\/ha\/bridge\/summary/);
    assert.match(pkg, /Jellyfin Stack/);

    const dash = generateLovelaceDashboard({ origin: 'http://192.168.1.10:8080', hostname: 'nasbox', stacks });
    assert.match(dash, /switch\.homelab_jellyfin/);
    assert.match(dash, /homelab_docker\.set_power_mode/);

    const auto = generateAutomationsYaml({ hostname: 'nasbox', stacks, notifyService: 'notify.mobile_app_phone' });
    assert.match(auto, /action: notify\.mobile_app_phone/);
    assert.match(auto, /homelab_eco_mode_sleep/);

    const compose = generatePrewiredHaCompose({ storageRoot: '/srv/homelab' });
    assert.match(compose, /ghcr\.io\/home-assistant\/home-assistant:stable/);
    assert.match(compose, /eclipse-mosquitto:2/);
  });
});

describe('Zero-Dependency MQTT 3.1.1 Client', () => {
  it('encodes and decodes single- and multi-byte remaining lengths', () => {
    for (const val of [0, 1, 127, 128, 16383, 16384, 2097151]) {
      const enc = encodeRemainingLength(val);
      const dec = decodeRemainingLength(Buffer.concat([Buffer.from([0x30]), enc]), 1);
      assert.equal(dec.value, val);
    }
  });

  it('connects to mock TCP broker, publishes >200B retained discovery, subscribes, and receives commands', async () => {
    const receivedPublishes = [];
    const receivedSubscribes = [];
    let brokerClientSock = null;

    const broker = net.createServer((sock) => {
      brokerClientSock = sock;
      let buf = Buffer.alloc(0);
      sock.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 2) {
          const dec = decodeRemainingLength(buf, 1);
          if (!dec) return;
          const total = dec.nextOffset + dec.value;
          if (buf.length < total) return;
          const header = buf[0];
          const body = buf.subarray(dec.nextOffset, total);
          buf = buf.subarray(total);
          const type = (header >> 4) & 0x0f;
          if (type === 1) {
            // CONNECT -> CONNACK ok
            sock.write(Buffer.from([0x20, 0x02, 0x00, 0x00]));
          } else if (type === 3) {
            const retain = Boolean(header & 0x01);
            const tLen = body.readUInt16BE(0);
            const topic = body.subarray(2, 2 + tLen).toString('utf8');
            const payload = body.subarray(2 + tLen).toString('utf8');
            receivedPublishes.push({ topic, payload, retain });
          } else if (type === 8) {
            const pid = body.readUInt16BE(0);
            const tLen = body.readUInt16BE(2);
            const filter = body.subarray(4, 4 + tLen).toString('utf8');
            receivedSubscribes.push(filter);
            sock.write(Buffer.from([0x90, 0x03, (pid >> 8) & 0xff, pid & 0xff, 0x00]));
          }
        }
      });
    });

    await new Promise((resolve) => broker.listen(0, '127.0.0.1', resolve));
    const port = broker.address().port;

    const gotMessages = [];
    let connectedResolve;
    const connectedPromise = new Promise((resolve) => { connectedResolve = resolve; });

    const client = new SimpleMqttClient({
      host: '127.0.0.1',
      port,
      clientId: 'hl-test',
      onConnect: () => connectedResolve(),
      onMessage: (topic, payload) => gotMessages.push({ topic, payload }),
    });

    try {
      client.connect();
      await connectedPromise;

      const bigPayload = JSON.stringify({ name: 'Jellyfin', description: 'X'.repeat(260) });
      client.publish('homeassistant/switch/homelab/jellyfin/config', bigPayload, { retain: true });
      client.subscribe('homelab/test/stack/+/set');

      await new Promise((resolve) => setTimeout(resolve, 60));
      assert.equal(receivedPublishes.length, 1);
      assert.equal(receivedPublishes[0].retain, true);
      assert.equal(receivedPublishes[0].payload, bigPayload);
      assert.deepEqual(receivedSubscribes, ['homelab/test/stack/+/set']);

      brokerClientSock.write(buildPublishPacket('homelab/test/stack/jellyfin/set', 'OFF'));
      await new Promise((resolve) => setTimeout(resolve, 60));
      assert.deepEqual(gotMessages, [{ topic: 'homelab/test/stack/jellyfin/set', payload: 'OFF' }]);
    } finally {
      client.disconnect();
      broker.close();
    }
  });
});

describe('Home Assistant Bridge API, Security & Bidirectional Proxy', () => {
  let tmpRoot;
  let child;
  let baseUrl;
  let cookie = '';
  let bridgeToken = '';
  let mockHaServer;
  let mockHaUrl;
  let mockHaCalls = [];

  before(async () => {
    mockHaServer = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c.toString('utf8'); });
      req.on('end', () => {
        mockHaCalls.push({ method: req.method, url: req.url, auth: req.headers.authorization, body });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (req.url === '/api/') return res.end(JSON.stringify({ message: 'API running.' }));
        if (req.url === '/api/config') return res.end(JSON.stringify({ version: '2025.1.0', location_name: 'Test Home', state: 'RUNNING' }));
        if (req.url === '/api/states') {
          return res.end(JSON.stringify([
            { entity_id: 'light.desk', state: 'off', attributes: { friendly_name: 'Desk Lamp' } },
            { entity_id: 'scene.movie_night', state: 'scening', attributes: { friendly_name: 'Movie Night' } },
            { entity_id: 'person.hidden', state: 'home', attributes: { friendly_name: 'Person' } },
          ]));
        }
        return res.end(JSON.stringify([{ ok: true }]));
      });
    });
    await new Promise((resolve) => mockHaServer.listen(0, '127.0.0.1', resolve));
    mockHaUrl = `http://127.0.0.1:${mockHaServer.address().port}`;

    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-ha-test-'));
    child = spawn(process.execPath, ['server.js'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PORT: '0',
        HOMELAB_HOST: '127.0.0.1',
        HOMELAB_AUTH_MODE: 'local',
        HOMELAB_DISABLE_DOCKER_CLI: '1',
        HOMELAB_DATA_DIR: path.join(tmpRoot, 'data'),
        HOMELAB_STORAGE_ROOT: path.join(tmpRoot, 'vault'),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const port = await waitForServer(child);
    baseUrl = `http://127.0.0.1:${port}`;

    const setup = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ username: 'admin', password: 'TestPassword123!' }),
    });
    assert.equal(setup.status, 201);
    cookie = (setup.headers.get('set-cookie') || '').split(';')[0];

    const tokRes = await fetch(`${baseUrl}/api/ha/token`, { headers: { Cookie: cookie } });
    assert.equal(tokRes.status, 200);
    bridgeToken = (await tokRes.json()).token;
    assert.match(bridgeToken, /^hlha_[a-f0-9]{48}$/);
  });

  after(() => {
    if (child && !child.killed) child.kill('SIGTERM');
    if (mockHaServer) mockHaServer.close();
    if (tmpRoot) fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('requires valid Bearer token on /api/ha/bridge/summary', async () => {
    assert.equal((await fetch(`${baseUrl}/api/ha/bridge/summary`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/ha/bridge/summary`, { headers: { Authorization: 'Bearer wrong' } })).status, 401);
    const ok = await fetch(`${baseUrl}/api/ha/bridge/summary`, {
      headers: { Authorization: `Bearer ${bridgeToken}` },
    });
    assert.equal(ok.status, 200);
    const data = await ok.json();
    assert.equal(data.ok, true);
    assert.ok(Array.isArray(data.stacks));
  });

  it('enforces allowStackControl, protected stacks, and Power Mode transitions', async () => {
    // Install Jellyfin (Media) and Home Assistant (Smart Home, protected)
    await fetch(`${baseUrl}/api/apps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ name: 'Jellyfin', image: 'jellyfin/jellyfin', hostPort: 8096, category: 'Media' }),
    });
    await fetch(`${baseUrl}/api/apps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ name: 'Home Assistant', image: 'ghcr.io/home-assistant/home-assistant', hostPort: 8123, category: 'Smart Home' }),
    });

    // Blocked while allowStackControl is false
    const denied = await fetch(`${baseUrl}/api/ha/bridge/stacks/jellyfin/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bridgeToken}` },
      body: JSON.stringify({ action: 'stop' }),
    });
    assert.equal(denied.status, 403);

    // Enable control + wire mock HA secrets
    const cfgRes = await fetch(`${baseUrl}/api/ha/config`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ allowStackControl: true, haUrl: mockHaUrl, haToken: 'mock-ha-secret-token', mqttPassword: 'mock-mqtt-password' }),
    });
    assert.equal(cfgRes.status, 200);

    // Secrets never leak in /api/state or /api/backup/export
    const stateText = await (await fetch(`${baseUrl}/api/state`, { headers: { Cookie: cookie } })).text();
    const exportText = await (await fetch(`${baseUrl}/api/backup/export`, { headers: { Cookie: cookie } })).text();
    for (const secret of [bridgeToken, 'mock-ha-secret-token', 'mock-mqtt-password']) {
      assert.ok(!stateText.includes(secret), 'Secret leaked in /api/state');
      assert.ok(!exportText.includes(secret), 'Secret leaked in /api/backup/export');
    }

    // Protected stack still cannot be stopped via bridge without force
    const protDenied = await fetch(`${baseUrl}/api/ha/bridge/stacks/home-assistant/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bridgeToken}` },
      body: JSON.stringify({ action: 'stop' }),
    });
    assert.equal(protDenied.status, 403);

    // Non-protected stack can be stopped
    const stopOk = await fetch(`${baseUrl}/api/ha/bridge/stacks/jellyfin/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bridgeToken}` },
      body: JSON.stringify({ action: 'stop' }),
    });
    assert.equal(stopOk.status, 200);

    // Start jellyfin again, then test Away mode stops it while skipping protected stacks
    await fetch(`${baseUrl}/api/ha/bridge/stacks/jellyfin/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bridgeToken}` },
      body: JSON.stringify({ action: 'start' }),
    });
    const modeRes = await fetch(`${baseUrl}/api/ha/bridge/mode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bridgeToken}` },
      body: JSON.stringify({ mode: 'away' }),
    });
    assert.equal(modeRes.status, 200);
    const modeJson = await modeRes.json();
    assert.equal(modeJson.activeMode, 'away');
    assert.ok(modeJson.stopped.includes('jellyfin'));
  });

  it('rotates bridge token and invalidates the old token', async () => {
    const oldToken = bridgeToken;
    const rot = await fetch(`${baseUrl}/api/ha/token/rotate`, {
      method: 'POST',
      headers: { Cookie: cookie, Origin: baseUrl },
    });
    assert.equal(rot.status, 200);
    const newToken = (await rot.json()).token;
    assert.notEqual(newToken, oldToken);
    bridgeToken = newToken;

    assert.equal((await fetch(`${baseUrl}/api/ha/bridge/summary`, { headers: { Authorization: `Bearer ${oldToken}` } })).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/ha/bridge/summary`, { headers: { Authorization: `Bearer ${newToken}` } })).status, 200);
  });

  it('streams a valid custom-component.tar.gz containing manifest.json', async () => {
    const res = await fetch(`${baseUrl}/api/ha/custom-component.tar.gz`, { headers: { Cookie: cookie } });
    assert.equal(res.status, 200);
    const buf = Buffer.from(await res.arrayBuffer());
    const tarPath = path.join(tmpRoot, 'ha-comp.tar.gz');
    fs.writeFileSync(tarPath, buf);
    const listing = execFileSync('tar', ['-tzf', tarPath], { encoding: 'utf8' });
    assert.match(listing, /custom_components\/homelab_docker\/manifest\.json/);
  });

  it('blocks cloud metadata SSRF and proxies bidirectional HA requests cleanly', async () => {
    const ssrf = await fetch(`${baseUrl}/api/ha/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ haUrl: 'http://169.254.169.254', haToken: 'x' }),
    });
    assert.equal(ssrf.status, 400);

    const testOk = await fetch(`${baseUrl}/api/ha/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({}),
    });
    assert.equal(testOk.status, 200);
    assert.equal((await testOk.json()).version, '2025.1.0');

    const ents = await (await fetch(`${baseUrl}/api/ha/entities`, { headers: { Cookie: cookie } })).json();
    assert.equal(ents.live, true);
    assert.ok(ents.entities.some((e) => e.entity_id === 'light.desk'));
    assert.ok(!ents.entities.some((e) => e.entity_id === 'person.hidden'));

    const svc = await fetch(`${baseUrl}/api/ha/service`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ domain: 'light', service: 'turn_on', serviceData: { entity_id: 'light.desk' } }),
    });
    assert.equal(svc.status, 200);

    const ntf = await fetch(`${baseUrl}/api/ha/notify/test`, {
      method: 'POST',
      headers: { Cookie: cookie, Origin: baseUrl },
    });
    assert.equal(ntf.status, 200);
    assert.ok(mockHaCalls.some((c) => c.url === '/api/services/light/turn_on'));
    assert.ok(mockHaCalls.some((c) => c.url === '/api/services/persistent_notification/create'));
    assert.ok(mockHaCalls.some((c) => c.url === '/api/events/homelab_alert'));
  });
});
