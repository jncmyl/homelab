import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { APP_CATALOG } from '../data/catalog.js';
import { probeAgentNode, startAgentServer } from '../lib/agent.js';

describe('Catalog Integrity & Consolidated Categories', () => {
  it('contains 48 unique apps with merged Productivity & Docs and AI & Automation categories', () => {
    assert.equal(APP_CATALOG.length, 48);
    const ids = new Set(APP_CATALOG.map((a) => a.id));
    assert.equal(ids.size, 48);
    const cats = new Set(APP_CATALOG.map((a) => a.category));
    assert.ok(!cats.has('Productivity'), 'Standalone Productivity category should be merged');
    assert.ok(!cats.has('AI'), 'Standalone AI category should be merged');
    assert.ok(cats.has('Productivity & Docs'));
    assert.ok(cats.has('AI & Automation'));
  });
});

describe('Read-Only Multi-Node Agent Mode', () => {
  let tmpDir;
  let srv;
  let baseUrl;
  let token;

  after(() => {
    if (srv) srv.close();
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('enforces Bearer token auth and serves read-only metrics', async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-agent-test-'));
    const started = startAgentServer({
      port: 0,
      host: '127.0.0.1',
      dataDir: tmpDir,
      appVersion: '1.6.0',
      sampleMetrics: () => ({
        cpu: { pct: 23, cores: 4, tempC: 41 },
        memory: { pct: 55, usedGb: 8.8, totalGb: 16 },
        disk: { pct: 32, usedGb: 160, totalGb: 500 },
        network: { rxBps: 1024, txBps: 512 },
        uptimeSec: 3600,
      }),
      listHostContainers: async () => ({ available: true, containers: [{ name: 'jellyfin' }] }),
    });
    srv = started.server;
    token = started.token;

    await new Promise((resolve) => srv.once('listening', resolve));
    const addr = srv.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const unauth = await fetch(`${baseUrl}/agent/metrics`);
    assert.equal(unauth.status, 401);

    const wrong = await fetch(`${baseUrl}/agent/metrics`, {
      headers: { Authorization: 'Bearer invalid-token' },
    });
    assert.equal(wrong.status, 401);

    const postBlocked = await fetch(`${baseUrl}/agent/metrics`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(postBlocked.status, 405);

    const probe = await probeAgentNode({ agentUrl: baseUrl, agentToken: token });
    assert.equal(probe.status, 'online');
    assert.equal(probe.liveMetrics.cpuPct, 23);
    assert.equal(probe.liveMetrics.ramPct, 55);
    assert.equal(probe.liveMetrics.containerCount, 1);
  });
});

describe('Demo vs. Real Linux Initial State Separation', () => {
  it('excludes demo apps, demo disks, and fake Compute Node when not in preview mode', async () => {
    const { execFileSync } = await import('node:child_process');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-state-real-'));
    try {
      const env = {
        ...process.env,
        HOMELAB_DATA_DIR: path.join(tmp, 'data'),
        HOMELAB_STORAGE_ROOT: path.join(tmp, 'vault'),
      };
      delete env.K_SERVICE;
      delete env.HOMELAB_DEMO_DATA;
      const out = execFileSync(
        process.execPath,
        ['-e', "import('./lib/store.js').then(m => { const s = m.loadState(); console.log(JSON.stringify({ apps: s.installedApps.length, disks: s.disks.length, vms: s.vms.length, nodes: s.nodes.map(n => n.id), hasDemo: m.hasDemoData(s) })); })"],
        { cwd: process.cwd(), env, encoding: 'utf8' }
      );
      const res = JSON.parse(out.trim());
      assert.equal(res.apps, 0);
      assert.equal(res.disks, 0);
      assert.equal(res.vms, 0);
      assert.equal(res.hasDemo, false);
      assert.deepEqual(res.nodes, ['primary']);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('Agent CLI End-to-End (server.js --agent)', () => {
  it('maps real sampleMetrics() fields over HTTP with Bearer token auth', async () => {
    const { spawn } = await import('node:child_process');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-agent-cli-'));
    const child = spawn(process.execPath, ['server.js', '--agent'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        HOMELAB_AGENT_PORT: '0',
        HOMELAB_AGENT_HOST: '127.0.0.1',
        HOMELAB_DATA_DIR: path.join(tmp, 'data'),
        HOMELAB_STORAGE_ROOT: path.join(tmp, 'vault'),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      const { url, token } = await new Promise((resolve, reject) => {
        let out = '';
        const timer = setTimeout(() => reject(new Error(`Agent timeout:\n${out}`)), 8000);
        child.stdout.on('data', (chunk) => {
          out += chunk.toString('utf8');
          const urlMatch = out.match(/listening on (http:\/\/127\.0\.0\.1:\d+)/);
          const tokMatch = out.match(/Agent Bearer token\s*:\s*([a-f0-9]{32,})/);
          if (urlMatch && tokMatch) {
            clearTimeout(timer);
            resolve({ url: urlMatch[1], token: tokMatch[1] });
          }
        });
        child.stderr.on('data', (chunk) => { out += chunk.toString('utf8'); });
        child.once('exit', (code) => {
          clearTimeout(timer);
          reject(new Error(`Agent exited early (${code}):\n${out}`));
        });
      });

      const resp = await fetch(`${url}/agent/metrics`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(resp.status, 200);
      const data = await resp.json();
      assert.ok(typeof data.cpuPct === 'number' && data.cpuPct >= 0);
      assert.ok(typeof data.ramPct === 'number' && data.ramPct > 0);
      assert.ok(typeof data.ramTotalGb === 'number' && data.ramTotalGb > 0);
      assert.ok(typeof data.diskPct === 'number' && data.diskPct >= 0);
      assert.ok(typeof data.netRxBps === 'number' && data.netRxBps >= 0);
    } finally {
      if (!child.killed) child.kill('SIGTERM');
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

