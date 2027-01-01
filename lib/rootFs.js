import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const MAX_ROOT_PREVIEW_BYTES = 5 * 1024 * 1024;

export const PROTECTED_ROOT_ALL = [
  '/etc/shadow',
  '/etc/shadow-',
  '/etc/gshadow',
  '/etc/gshadow-',
  '/etc/sudoers',
  '/etc/sudoers.d',
  '/proc/kcore',
  '/proc/mem',
  '/dev/mem',
  '/dev/kmem',
];

export const PROTECTED_ROOT_WRITE = [
  '/',
  '/boot',
  '/proc',
  '/sys',
  '/dev',
  '/bin',
  '/sbin',
  '/lib',
  '/lib64',
  '/usr',
  '/etc/passwd',
  '/etc/passwd-',
  '/etc/group',
  '/etc/group-',
  '/etc/fstab',
  '/etc/ssh',
];

export function resolveRootPath(rawPath = '/') {
  const cleaned = String(rawPath || '/').replace(/\\/g, '/').replace(/\0/g, '').trim() || '/';
  return path.posix.resolve('/', cleaned);
}

function matchesPrefix(abs, target) {
  if (target === '/') return abs === '/';
  return abs === target || abs.startsWith(`${target}/`);
}

export function assertSafeRootPath(abs, op = 'read') {
  const resolved = resolveRootPath(abs);
  for (const blocked of PROTECTED_ROOT_ALL) {
    if (matchesPrefix(resolved, blocked)) {
      const err = new Error(`Access blocked: ${resolved} is a protected system credential or kernel path.`);
      err.status = 403;
      throw err;
    }
  }
  if (op === 'write' || op === 'mkdir' || op === 'rename' || op === 'delete') {
    for (const blocked of PROTECTED_ROOT_WRITE) {
      if (matchesPrefix(resolved, blocked)) {
        const err = new Error(`Modification blocked: ${resolved} is a protected OS path.`);
        err.status = 403;
        throw err;
      }
    }
  }
  return resolved;
}

export function getRootAccessStatus() {
  const isRootUser = typeof process.getuid === 'function' ? process.getuid() === 0 : false;
  let noNewPrivileges = false;
  try {
    const statusText = fs.readFileSync('/proc/self/status', 'utf8');
    const m = statusText.match(/^NoNewPrivs:\s*(\d+)/m);
    noNewPrivileges = Boolean(m && Number(m[1]) === 1);
  } catch {
    noNewPrivileges = false;
  }
  const sandboxRestricted = !isRootUser && noNewPrivileges;
  const message = sandboxRestricted
    ? 'Systemd NoNewPrivileges is active: sudo -n is blocked on this host. Re-run installer with --enable-root-explorer if you explicitly need root filesystem access.'
    : isRootUser
      ? 'Running with root privileges.'
      : 'Running as non-root user; restricted paths require passwordless sudo -n.';
  return { isRootUser, noNewPrivileges, sandboxRestricted, message };
}

function isPermError(err) {
  const code = err?.code || '';
  return code === 'EACCES' || code === 'EPERM';
}

function runSudo(args, input = undefined) {
  try {
    return execFileSync('sudo', ['-n', ...args], {
      input,
      maxBuffer: MAX_ROOT_PREVIEW_BYTES + 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (err) {
    const stderr = err?.stderr ? String(err.stderr).trim() : '';
    const wrapped = new Error(stderr || 'Permission denied (sudo -n unavailable or blocked by NoNewPrivileges).');
    wrapped.status = 403;
    throw wrapped;
  }
}

function recordAudit(auditFn, severity, op, target, actor = 'local') {
  if (typeof auditFn !== 'function') return;
  try {
    auditFn(severity, 'root-fs', `[${actor}] ${op.toUpperCase()} ${target}`);
  } catch {
    // Do not break file operation if logging fails
  }
}

export function listRootDir(rawPath = '/', { actor = 'local', audit = null } = {}) {
  const abs = assertSafeRootPath(resolveRootPath(rawPath), 'read');
  const items = [];
  try {
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
      return { path: abs, entries: [], exists: false, scope: 'root' };
    }
    for (const dirent of fs.readdirSync(abs, { withFileTypes: true })) {
      const full = path.posix.join(abs, dirent.name);
      let stat = { size: 0, mtimeMs: Date.now() };
      let isDir = dirent.isDirectory();
      try {
        stat = fs.statSync(full);
        isDir = stat.isDirectory();
      } catch {
        // Ignore stat error on restricted entries
      }
      const kind = isDir ? 'folder' : 'file';
      items.push({
        name: dirent.name,
        path: full,
        parentPath: abs,
        kind,
        sizeBytes: kind === 'folder' ? 0 : stat.size,
        modifiedAt: Math.round(stat.mtimeMs),
      });
    }
  } catch (err) {
    if (!isPermError(err)) throw err;
    const out = runSudo(['find', abs, '-maxdepth', '1', '-mindepth', '1', '-printf', '%y\\t%s\\t%T@\\t%f\\n']).toString('utf8');
    for (const line of out.split('\n')) {
      if (!line) continue;
      const [typeCh, sizeStr, mtimeStr, ...nameParts] = line.split('\t');
      const name = nameParts.join('\t');
      if (!name) continue;
      const kind = typeCh === 'd' ? 'folder' : 'file';
      items.push({
        name,
        path: path.posix.join(abs, name),
        parentPath: abs,
        kind,
        sizeBytes: kind === 'folder' ? 0 : (Number(sizeStr) || 0),
        modifiedAt: Math.round((Number(mtimeStr) || 0) * 1000),
      });
    }
  }
  items.sort((a, b) => (a.kind !== b.kind ? (a.kind === 'folder' ? -1 : 1) : a.name.localeCompare(b.name)));
  recordAudit(audit, 'info', 'list', abs, actor);
  return { path: abs, entries: items, exists: true, scope: 'root' };
}

export function readRootFile(rawPath, { actor = 'local', audit = null } = {}) {
  const abs = assertSafeRootPath(resolveRootPath(rawPath), 'read');
  if (abs === '/') throw new Error('Cannot read directory as file.');
  const ext = path.posix.extname(abs).toLowerCase();
  const imgExts = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'];
  let buf;
  try {
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      const err = new Error('File not found.');
      err.status = 404;
      throw err;
    }
    const stat = fs.statSync(abs);
    if (stat.size > MAX_ROOT_PREVIEW_BYTES) {
      const err = new Error('File exceeds 5 MB preview limit. Use Download for large files.');
      err.status = 413;
      throw err;
    }
    buf = fs.readFileSync(abs);
  } catch (err) {
    if (!isPermError(err)) throw err;
    const sizeOut = runSudo(['stat', '-c', '%s', '--', abs]).toString('utf8').trim();
    const sz = Number(sizeOut) || 0;
    if (sz > MAX_ROOT_PREVIEW_BYTES) {
      const sizeErr = new Error('File exceeds 5 MB preview limit. Use Download for large files.');
      sizeErr.status = 413;
      throw sizeErr;
    }
    buf = runSudo(['cat', '--', abs]);
  }
  recordAudit(audit, 'info', 'read', abs, actor);
  if (imgExts.includes(ext)) {
    const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.jpg' ? 'image/jpeg' : `image/${ext.slice(1)}`;
    return {
      path: abs,
      name: path.posix.basename(abs),
      sizeBytes: buf.length,
      isImage: true,
      mimeType: mime,
      content: `data:${mime};base64,${buf.toString('base64')}`,
      scope: 'root',
    };
  }
  return {
    path: abs,
    name: path.posix.basename(abs),
    sizeBytes: buf.length,
    isImage: false,
    mimeType: 'text/plain',
    content: buf.toString('utf8'),
    scope: 'root',
  };
}

export function streamRootFile(rawPath, res, { actor = 'local', audit = null } = {}) {
  const abs = assertSafeRootPath(resolveRootPath(rawPath), 'read');
  if (abs === '/') {
    const err = new Error('Cannot download directory.');
    err.status = 400;
    throw err;
  }
  const safeDownloadName = path.posix.basename(abs).replace(/["\r\n;\\]/g, '_');

  let useSudo = false;
  let contentLength = null;
  try {
    const stat = fs.statSync(abs);
    if (!stat.isFile()) {
      const err = new Error('Not a regular file.');
      err.status = 400;
      throw err;
    }
    const fd = fs.openSync(abs, 'r');
    fs.closeSync(fd);
    contentLength = stat.size;
  } catch (err) {
    if (!isPermError(err)) {
      if (err?.code === 'ENOENT') {
        const nf = new Error('File not found.');
        nf.status = 404;
        throw nf;
      }
      throw err;
    }
    useSudo = true;
  }

  recordAudit(audit, 'info', 'download', abs, actor);

  if (!useSudo) {
    const headers = {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${safeDownloadName}"`,
      'Cache-Control': 'no-store',
    };
    if (contentLength !== null) headers['Content-Length'] = contentLength;
    res.writeHead(200, headers);
    const rs = fs.createReadStream(abs);
    rs.on('error', () => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    rs.pipe(res);
    return;
  }

  // Binary-safe sudo fallback streaming stdout directly without UTF-8 decoding
  let sizeBytes = null;
  try {
    const sizeOut = runSudo(['stat', '-c', '%s', '--', abs]).toString('utf8').trim();
    const parsed = Number(sizeOut);
    if (Number.isFinite(parsed) && parsed >= 0) sizeBytes = parsed;
  } catch {
    // Proceed without Content-Length if stat fails or sudo denies
  }
  const headers = {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${safeDownloadName}"`,
    'Cache-Control': 'no-store',
  };
  if (sizeBytes !== null) headers['Content-Length'] = sizeBytes;
  const child = spawn('sudo', ['-n', 'cat', '--', abs], { stdio: ['ignore', 'pipe', 'pipe'] });
  let started = false;
  let stderrBuf = '';
  child.stderr.on('data', (chunk) => {
    if (stderrBuf.length < 1024) stderrBuf += chunk.toString('utf8');
  });
  child.stdout.once('data', (firstChunk) => {
    started = true;
    res.writeHead(200, headers);
    res.write(firstChunk);
    child.stdout.pipe(res);
  });
  child.on('error', (err) => {
    if (!started && !res.headersSent) {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err.message || 'Permission denied.' }));
    } else {
      res.end();
    }
  });
  child.on('close', (code) => {
    if (!started && !res.headersSent) {
      if (code === 0) {
        // Empty file
        res.writeHead(200, { ...headers, 'Content-Length': 0 });
        res.end();
      } else {
        res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: stderrBuf.trim() || 'Permission denied (sudo -n unavailable).' }));
      }
    }
  });
  res.on('close', () => {
    if (!child.killed) {
      try { child.kill('SIGTERM'); } catch { /* ignore */ }
    }
  });
}

export function writeRootFile(rawPath, content, encoding = 'utf8', { actor = 'local', audit = null } = {}) {
  const abs = assertSafeRootPath(resolveRootPath(rawPath), 'write');
  const buf = encoding === 'base64' ? Buffer.from(String(content || ''), 'base64') : Buffer.from(String(content ?? ''), 'utf8');
  if (buf.length > MAX_ROOT_PREVIEW_BYTES) {
    const err = new Error('File exceeds 5 MB limit.');
    err.status = 413;
    throw err;
  }
  try {
    fs.mkdirSync(path.posix.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, buf);
  } catch (err) {
    if (!isPermError(err)) throw err;
    runSudo(['mkdir', '-p', '--', path.posix.dirname(abs)]);
    runSudo(['tee', '--', abs], buf);
  }
  recordAudit(audit, 'warning', 'write', `${abs} (${buf.length} bytes)`, actor);
  return { path: abs, sizeBytes: buf.length, scope: 'root' };
}

export function createRootFolder(rawPath, { actor = 'local', audit = null } = {}) {
  const abs = assertSafeRootPath(resolveRootPath(rawPath), 'mkdir');
  try {
    fs.mkdirSync(abs, { recursive: true });
  } catch (err) {
    if (!isPermError(err)) throw err;
    runSudo(['mkdir', '-p', '--', abs]);
  }
  recordAudit(audit, 'warning', 'mkdir', abs, actor);
  return { path: abs, scope: 'root' };
}

export function renameRootItem(oldRaw, newName, { actor = 'local', audit = null } = {}) {
  const absOld = assertSafeRootPath(resolveRootPath(oldRaw), 'rename');
  const cleanName = String(newName || '').replace(/[\\/]+/g, '').trim();
  if (!cleanName || cleanName === '.' || cleanName === '..') throw new Error('Invalid name.');
  const absNew = assertSafeRootPath(path.posix.resolve(path.posix.dirname(absOld), cleanName), 'rename');
  try {
    if (!fs.existsSync(absOld)) {
      const err = new Error('Item not found.');
      err.status = 404;
      throw err;
    }
    fs.renameSync(absOld, absNew);
  } catch (err) {
    if (!isPermError(err)) throw err;
    runSudo(['mv', '--', absOld, absNew]);
  }
  recordAudit(audit, 'warning', 'rename', `${absOld} -> ${absNew}`, actor);
  return { path: absNew, scope: 'root' };
}

export function deleteRootItem(rawPath, { actor = 'local', audit = null } = {}) {
  const abs = assertSafeRootPath(resolveRootPath(rawPath), 'delete');
  try {
    if (!fs.existsSync(abs)) {
      const err = new Error('Item not found.');
      err.status = 404;
      throw err;
    }
    fs.rmSync(abs, { recursive: true, force: true });
  } catch (err) {
    if (!isPermError(err)) throw err;
    runSudo(['rm', '-rf', '--', abs]);
  }
  recordAudit(audit, 'warning', 'delete', abs, actor);
  return { deleted: abs, scope: 'root' };
}
