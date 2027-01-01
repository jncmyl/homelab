import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { assertSafeExternalUrl, detectImageType, isPublicIpAddress } from '../lib/customAssets.js';

// Minimal valid 1x1 transparent PNG
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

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
    child.stderr.on('data', (chunk) => { output += chunk.toString('utf8'); });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited early (${code}):\n${output}`));
    });
  });
}

describe('Custom Assets Validation & SSRF Defense', () => {
  it('validates real image magic bytes and rejects disguised HTML/SVG', () => {
    assert.deepEqual(detectImageType(TINY_PNG), { ext: '.png', mime: 'image/png' });
    assert.equal(detectImageType(Buffer.from('<script>alert(1)</script>')), null);
    assert.equal(detectImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
  });

  it('blocks private, loopback, metadata, and IPv4-mapped IPv6 addresses', async () => {
    assert.equal(isPublicIpAddress('127.0.0.1'), false);
    assert.equal(isPublicIpAddress('10.0.0.5'), false);
    assert.equal(isPublicIpAddress('192.168.1.10'), false);
    assert.equal(isPublicIpAddress('172.16.5.4'), false);
    assert.equal(isPublicIpAddress('169.254.169.254'), false);
    assert.equal(isPublicIpAddress('::ffff:127.0.0.1'), false);
    assert.equal(isPublicIpAddress('100.64.0.1'), false);
    assert.equal(isPublicIpAddress('93.184.216.34'), true);

    await assert.rejects(() => assertSafeExternalUrl('http://127.0.0.1/test.png'));
    await assert.rejects(() => assertSafeExternalUrl('http://metadata.google.internal/computeMetadata/v1/'));
    await assert.rejects(() => assertSafeExternalUrl('http://localhost:8080/a.png'));
    await assert.rejects(() =>
      assertSafeExternalUrl('https://internal.example/img.png', {
        lookupFn: async () => [{ address: '192.168.1.25', family: 4 }],
      })
    );
  });
});

describe('Vault Symlinks, System Root Denylist, Binary Downloads & Auth-Gated Assets', () => {
  let tmpRoot;
  let dataDir;
  let vaultDir;
  let outsideFile;
  let binaryFile;
  let binaryBytes;
  let child;
  let baseUrl;
  let cookie = '';

  before(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-files-test-'));
    dataDir = path.join(tmpRoot, 'data');
    vaultDir = path.join(tmpRoot, 'vault');
    fs.mkdirSync(vaultDir, { recursive: true });
    outsideFile = path.join(tmpRoot, 'secret.txt');
    fs.writeFileSync(outsideFile, 'TOP-SECRET');
    fs.symlinkSync(outsideFile, path.join(vaultDir, 'escape-link.txt'));

    binaryBytes = crypto.randomBytes(2048);
    binaryFile = path.join(tmpRoot, 'sample.bin');
    fs.writeFileSync(binaryFile, binaryBytes);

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

    const r = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ username: 'admin', password: 'FileTestPassword1!' }),
    });
    cookie = (r.headers.get('set-cookie') || '').split(';')[0];

    // Disable Safe Mode with password for System Root tests
    const sm = await fetch(`${baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ safeMode: false, confirmPassword: 'FileTestPassword1!' }),
    });
    assert.equal(sm.status, 200);
  });

  after(() => {
    if (child && !child.killed) child.kill('SIGTERM');
    if (tmpRoot) fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('rejects Vault symlink escapes', async () => {
    const r = await fetch(`${baseUrl}/api/files/content?path=/escape-link.txt&scope=vault`, {
      headers: { Cookie: cookie },
    });
    assert.ok(r.status >= 400, `Expected 4xx for symlink escape, got ${r.status}`);
  });

  it('blocks protected System Root credential and OS paths even with Safe Mode OFF', async () => {
    const shadow = await fetch(`${baseUrl}/api/files/content?path=/etc/shadow&scope=root`, {
      headers: { Cookie: cookie },
    });
    assert.equal(shadow.status, 403);

    const delBoot = await fetch(`${baseUrl}/api/files?path=/boot&scope=root`, {
      method: 'DELETE',
      headers: { Cookie: cookie, Origin: baseUrl },
    });
    assert.equal(delBoot.status, 403);
  });

  it('streams binary System Root downloads byte-for-byte and writes audit logs', async () => {
    const dl = await fetch(`${baseUrl}/api/files/download?path=${encodeURIComponent(binaryFile)}&scope=root`, {
      headers: { Cookie: cookie },
    });
    assert.equal(dl.status, 200);
    const got = Buffer.from(await dl.arrayBuffer());
    assert.ok(got.equals(binaryBytes), 'Binary download must match source bytes exactly');

    const st = await (await fetch(`${baseUrl}/api/state`, { headers: { Cookie: cookie } })).json();
    const auditHit = (st.logs || []).some((l) => l.unit === 'root-fs' && l.message.includes('DOWNLOAD') && l.message.includes(binaryFile));
    assert.ok(auditHit, 'Expected root-fs audit log entry');
  });

  it('rejects invalid disguised uploads and gates /custom-assets/ behind auth', async () => {
    const bad = await fetch(`${baseUrl}/api/assets/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({
        kind: 'avatar',
        name: 'evil.png',
        dataBase64: Buffer.from('<script>alert(1)</script>').toString('base64'),
      }),
    });
    assert.equal(bad.status, 400);

    const good = await fetch(`${baseUrl}/api/assets/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({
        kind: 'avatar',
        name: 'tiny.png',
        dataBase64: TINY_PNG.toString('base64'),
      }),
    });
    assert.equal(good.status, 201);
    const { item } = await good.json();
    assert.match(item.url, /^\/custom-assets\/custom-avatar-[a-f0-9]+\.png$/);

    const unauth = await fetch(`${baseUrl}${item.url}`);
    assert.equal(unauth.status, 401);

    const authGet = await fetch(`${baseUrl}${item.url}`, { headers: { Cookie: cookie } });
    assert.equal(authGet.status, 200);
    assert.equal(authGet.headers.get('content-type'), 'image/png');
  });
});
