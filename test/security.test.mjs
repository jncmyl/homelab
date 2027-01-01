import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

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

describe('Security, Auth, CSRF & Safe Mode Enforcement', () => {
  let tmpRoot;
  let dataDir;
  let vaultDir;
  let child;
  let baseUrl;
  let cookie = '';

  before(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-sec-test-'));
    dataDir = path.join(tmpRoot, 'data');
    vaultDir = path.join(tmpRoot, 'vault');
    child = spawn(process.execPath, ['server.js'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PORT: '0',
        HOMELAB_HOST: '127.0.0.1',
        HOMELAB_AUTH_MODE: 'local',
        HOMELAB_DATA_DIR: dataDir,
        HOMELAB_STORAGE_ROOT: vaultDir,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const port = await waitForServer(child);
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(() => {
    if (child && !child.killed) child.kill('SIGTERM');
    if (tmpRoot) fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('requires authentication on protected APIs before setup/login', async () => {
    const r = await fetch(`${baseUrl}/api/state`);
    assert.equal(r.status, 401);
  });

  it('creates initial admin, hashes sessions on disk, and sets HttpOnly cookie', async () => {
    const r = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ username: 'admin', password: 'TestPassword123!' }),
    });
    assert.equal(r.status, 201);
    const setCookie = r.headers.get('set-cookie') || '';
    assert.match(setCookie, /HttpOnly/i);
    cookie = setCookie.split(';')[0];
    const token = decodeURIComponent(cookie.split('=')[1]);

    const sessionsRaw = fs.readFileSync(path.join(dataDir, 'sessions.json'), 'utf8');
    assert.ok(!sessionsRaw.includes(token), 'Session token must be hashed on disk');
  });

  it('serves /api/state and /api/docker/discovered cleanly when authenticated', async () => {
    const st = await fetch(`${baseUrl}/api/state`, { headers: { Cookie: cookie } });
    assert.equal(st.status, 200);
    const disc = await fetch(`${baseUrl}/api/docker/discovered`, { headers: { Cookie: cookie } });
    assert.equal(disc.status, 200);
  });

  it('blocks cross-origin mutations and unsupported Content-Type (415)', async () => {
    const csrf = await fetch(`${baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        Origin: 'https://evil.example',
      },
      body: JSON.stringify({ hostname: 'hacked' }),
    });
    assert.equal(csrf.status, 403);

    const form = await fetch(`${baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: cookie,
        Origin: baseUrl,
      },
      body: 'hostname=hacked',
    });
    assert.equal(form.status, 415);
  });

  it('enforces Safe Mode ON defaults (blocks root fs, appdata delete, and unsafe compose)', async () => {
    const rootList = await fetch(`${baseUrl}/api/files?path=/&scope=root`, {
      headers: { Cookie: cookie },
    });
    assert.equal(rootList.status, 403);

    const appdataDel = await fetch(`${baseUrl}/api/shares/share_appdata`, {
      method: 'DELETE',
      headers: { Cookie: cookie, Origin: baseUrl },
    });
    assert.equal(appdataDel.status, 403);

    const unsafeCompose = await fetch(`${baseUrl}/api/apps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({
        name: 'badapp',
        image: 'nginx',
        hostPort: 9991,
        containerPort: 80,
        composeYaml: 'services:\n  badapp:\n    image: nginx\n    privileged: true\n',
      }),
    });
    assert.equal(unsafeCompose.status, 403);
  });

  it('requires admin password confirmation to turn Safe Mode OFF', async () => {
    const noPw = await fetch(`${baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ safeMode: false }),
    });
    assert.equal(noPw.status, 403);

    const badPw = await fetch(`${baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ safeMode: false, confirmPassword: 'wrong-password' }),
    });
    assert.equal(badPw.status, 403);

    const okPw = await fetch(`${baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ safeMode: false, confirmPassword: 'TestPassword123!' }),
    });
    assert.equal(okPw.status, 200);
    const updated = await okPw.json();
    assert.equal(updated.safeMode, false);
  });
});
