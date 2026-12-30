import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

let dockerAvailable = null;
let composeMode = null; // 'plugin' | 'standalone' | null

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

export async function detectDocker() {
  try {
    await execFileAsync('docker', ['info', '--format', '{{.ServerVersion}}'], { timeout: 3000 });
    dockerAvailable = true;
  } catch {
    dockerAvailable = false;
    composeMode = null;
    return false;
  }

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
  return dockerAvailable;
}

export function isDockerAvailable() {
  return Boolean(dockerAvailable);
}

export function isComposeAvailable() {
  return Boolean(composeMode);
}

function parseComposeProject(labelsStr) {
  const raw = String(labelsStr || '');
  const match = raw.match(/(?:^|,)com\.docker\.compose\.project=([^,]+)/);
  return match ? match[1].trim() : '';
}

function parseWebPort(portsStr) {
  const raw = String(portsStr || '');
  const pub = raw.match(/(?:0\.0\.0\.0|\[::\]):(\d+)->/);
  if (pub) return Number(pub[1]);
  const local = raw.match(/127\.0\.0\.1:(\d+)->/);
  return local ? Number(local[1]) : null;
}

export async function listHostContainers() {
  if (dockerAvailable === null) await detectDocker();
  if (!dockerAvailable) return { available: false, containers: [] };
  try {
    const { stdout } = await execFileAsync(
      'docker',
      ['ps', '-a', '--format', '{{json .}}'],
      { timeout: 5000, maxBuffer: 2 * 1024 * 1024 }
    );
    const containers = stdout
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        try {
          const c = JSON.parse(line);
          const name = String(c.Names || '').replace(/^\/+/, '');
          const ports = String(c.Ports || '');
          return {
            id: String(c.ID || ''),
            name,
            image: String(c.Image || ''),
            state: String(c.State || '').toLowerCase(),
            status: String(c.Status || ''),
            ports,
            webPort: parseWebPort(ports),
            composeProject: parseComposeProject(c.Labels),
            createdAt: String(c.CreatedAt || ''),
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    containers.sort((a, b) => {
      const aRun = a.state === 'running' ? 0 : 1;
      const bRun = b.state === 'running' ? 0 : 1;
      if (aRun !== bRun) return aRun - bRun;
      return a.name.localeCompare(b.name);
    });
    return { available: true, containers };
  } catch {
    return { available: false, containers: [] };
  }
}

export async function controlHostContainer(name, action) {
  const safe = safeContainerName(name);
  const allowed = ['start', 'stop', 'restart', 'rm'];
  if (!safe || !allowed.includes(action)) {
    return { ok: false, error: 'Invalid container name or action.' };
  }
  if (dockerAvailable === null) await detectDocker();
  if (!dockerAvailable) return { ok: false, available: false };
  try {
    const args = action === 'rm' ? ['rm', '-f', safe] : [action, safe];
    const { stdout } = await execFileAsync('docker', args, { timeout: 10000 });
    return { ok: true, output: stdout.trim() };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export async function getHostContainerLogs(name, tail = 100) {
  const safe = safeContainerName(name);
  if (!safe) return { ok: false, available: false, logs: '' };
  if (dockerAvailable === null) await detectDocker();
  if (!dockerAvailable) return { ok: false, available: false, logs: '' };
  try {
    const lines = Math.max(10, Math.min(500, Number(tail) || 100));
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
  if (composeMode === 'standalone') {
    return { cmd: 'docker-compose', args: ['-p', project, '-f', filePath, ...tailArgs] };
  }
  return { cmd: 'docker', args: ['compose', '-p', project, '-f', filePath, ...tailArgs] };
}

export async function deployComposeStack(stackSlug, composeYaml, storageRoot) {
  const slug = safeStackSlug(stackSlug);
  if (!slug) return { ok: false, error: 'Invalid stack name.' };
  if (dockerAvailable === null) await detectDocker();
  if (!dockerAvailable || !composeMode) {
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
    return { ok: true, project, stackDir, output: (stdout + '\n' + stderr).trim() };
  } catch (err) {
    return { ok: false, error: err.stderr?.trim() || err.message };
  }
}

export async function removeComposeStack(stackSlug, storageRoot) {
  const slug = safeStackSlug(stackSlug);
  if (!slug) return { ok: false, error: 'Invalid stack name.' };
  if (dockerAvailable === null) await detectDocker();
  if (!dockerAvailable || !composeMode) {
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
    return { ok: true, output: (stdout + '\n' + stderr).trim() };
  } catch (err) {
    return { ok: false, error: err.stderr?.trim() || err.message };
  }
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
