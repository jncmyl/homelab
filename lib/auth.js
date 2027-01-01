import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '..');

function getDataDir() {
  return path.resolve(
    process.env.HOMELAB_DATA_DIR ||
      (process.env.K_SERVICE ? '/tmp/homelab-data' : path.join(APP_ROOT, 'homelab-data'))
  );
}

function getAuthPath() {
  return path.join(getDataDir(), 'auth.json');
}

function getSessionsPath() {
  return path.join(getDataDir(), 'sessions.json');
}

const COOKIE_NAME = 'homelab_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX_FAILS = 10;

const failedAttempts = new Map();

export function isAuthEnabled() {
  if (process.env.HOMELAB_AUTH_MODE === 'local') return true;
  if (process.env.K_SERVICE) return false;
  return process.env.HOMELAB_NO_AUTH !== '1';
}

function atomicWriteSecret(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, filePath);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Ignore on filesystems without POSIX chmod
  }
}

function readAuthRecord() {
  const authPath = getAuthPath();
  if (!fs.existsSync(authPath)) return null;
  try {
    const rec = JSON.parse(fs.readFileSync(authPath, 'utf8'));
    if (rec && rec.username && rec.salt && rec.hash) return rec;
  } catch {
    return null;
  }
  return null;
}

function readSessions() {
  const sessionsPath = getSessionsPath();
  if (!fs.existsSync(sessionsPath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(sessionsPath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveSessions(map) {
  const now = Date.now();
  const pruned = {};
  for (const [token, entry] of Object.entries(map || {})) {
    if (entry && entry.username && Number(entry.expiresAt) > now) {
      pruned[token] = entry;
    }
  }
  atomicWriteSecret(getSessionsPath(), pruned);
  return pruned;
}

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString('hex');
}

function verifyPasswordHash(password, salt, expectedHex) {
  try {
    const actual = Buffer.from(hashPassword(password, salt), 'hex');
    const expected = Buffer.from(String(expectedHex), 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

const LOOPBACK_ADDRS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function isPrivatePeer(addr) {
  const raw = String(addr || '').trim().replace(/^::ffff:/, '');
  if (!raw) return false;
  if (raw === '127.0.0.1' || raw === '::1') return true;
  const m = raw.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

export function isTrustedProxy(req) {
  if (process.env.K_SERVICE) return true;
  const remote = String(req?.socket?.remoteAddress || '').trim();
  if (LOOPBACK_ADDRS.has(remote)) return true;
  const envTrust = String(process.env.HOMELAB_TRUST_PROXY || '').toLowerCase();
  if (envTrust === '1' || envTrust === 'true') {
    return isPrivatePeer(remote);
  }
  return false;
}

export function isHttpsRequest(req) {
  if (req?.socket?.encrypted) return true;
  if (isTrustedProxy(req)) {
    const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (proto === 'https') return true;
  }
  return false;
}

function getClientIp(req) {
  if (isTrustedProxy(req)) {
    const fwd = String(req?.headers?.['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (fwd.length) return fwd[fwd.length - 1];
  }
  return req?.socket?.remoteAddress || 'local';
}

function checkRateLimit(ip) {
  const now = Date.now();
  const rec = failedAttempts.get(ip);
  if (!rec) return { ok: true };
  if (now - rec.firstAt > RATE_WINDOW_MS) {
    failedAttempts.delete(ip);
    return { ok: true };
  }
  if (rec.count >= RATE_MAX_FAILS) {
    const waitSec = Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - rec.firstAt)) / 1000));
    return { ok: false, waitSec };
  }
  return { ok: true };
}

function recordFailure(ip) {
  const now = Date.now();
  if (failedAttempts.size > 500) {
    for (const [k, v] of failedAttempts.entries()) {
      if (now - v.firstAt > RATE_WINDOW_MS) failedAttempts.delete(k);
    }
  }
  const rec = failedAttempts.get(ip);
  if (!rec || now - rec.firstAt > RATE_WINDOW_MS) {
    failedAttempts.set(ip, { count: 1, firstAt: now });
  } else {
    rec.count += 1;
    failedAttempts.set(ip, rec);
  }
}

function clearFailures(ip) {
  failedAttempts.delete(ip);
}

function parseCookies(req) {
  const out = {};
  const raw = String(req.headers?.cookie || '');
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function needsInitialSetup() {
  return !readAuthRecord();
}

export function createInitialAdmin(username, password) {
  if (readAuthRecord()) {
    const err = new Error('Admin account has already been set up.');
    err.status = 403;
    throw err;
  }
  const cleanUser = String(username || '').trim();
  const cleanPass = String(password || '');
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanUser)) {
    const err = new Error('Username must be 3–32 characters using letters, numbers, dots, underscores, or hyphens.');
    err.status = 400;
    throw err;
  }
  if (cleanPass.length < 8) {
    const err = new Error('Password must be at least 8 characters long.');
    err.status = 400;
    throw err;
  }
  const now = Date.now();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(cleanPass, salt);
  atomicWriteSecret(getAuthPath(), {
    username: cleanUser,
    salt,
    hash,
    createdAt: now,
    updatedAt: now,
  });
  return { username: cleanUser };
}

export function verifyLogin(req, username, password) {
  const ip = getClientIp(req);
  const limit = checkRateLimit(ip);
  if (!limit.ok) {
    return {
      ok: false,
      status: 429,
      error: `Too many failed attempts. Please wait ${limit.waitSec} seconds and try again.`,
    };
  }
  const rec = readAuthRecord();
  if (!rec) {
    return { ok: false, status: 400, error: 'Admin account has not been created yet.' };
  }
  const userMatches = String(username || '').trim().toLowerCase() === rec.username.toLowerCase();
  const passMatches = verifyPasswordHash(String(password || ''), rec.salt, rec.hash);
  if (!userMatches || !passMatches) {
    recordFailure(ip);
    return { ok: false, status: 401, error: 'Incorrect username or password.' };
  }
  clearFailures(ip);
  return { ok: true, username: rec.username };
}

export function verifyUserPassword(username, password) {
  const rec = readAuthRecord();
  if (!rec) return { ok: false, error: 'Admin account not configured.' };
  const userMatches = String(username || '').trim().toLowerCase() === rec.username.toLowerCase();
  const passMatches = verifyPasswordHash(String(password || ''), rec.salt, rec.hash);
  if (!userMatches || !passMatches) {
    return { ok: false, error: 'Incorrect admin password.' };
  }
  return { ok: true };
}

export function changePassword(username, currentPassword, newPassword) {
  const rec = readAuthRecord();
  if (!rec || rec.username.toLowerCase() !== String(username || '').toLowerCase()) {
    const err = new Error('Account not found.');
    err.status = 404;
    throw err;
  }
  if (!verifyPasswordHash(String(currentPassword || ''), rec.salt, rec.hash)) {
    const err = new Error('Current password is incorrect.');
    err.status = 401;
    throw err;
  }
  const cleanNew = String(newPassword || '');
  if (cleanNew.length < 8) {
    const err = new Error('New password must be at least 8 characters long.');
    err.status = 400;
    throw err;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(cleanNew, salt);
  atomicWriteSecret(getAuthPath(), {
    ...rec,
    salt,
    hash,
    updatedAt: Date.now(),
  });
  saveSessions({});
  return { ok: true, username: rec.username };
}

export function getSessionMaxAgeSec(remember = false) {
  return Math.floor((remember ? REMEMBER_TTL_MS : SESSION_TTL_MS) / 1000);
}

function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

export function createSession(username, { remember = false } = {}) {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const sessions = readSessions();
  const ttlMs = remember ? REMEMBER_TTL_MS : SESSION_TTL_MS;
  sessions[tokenHash] = {
    username,
    remember: Boolean(remember),
    expiresAt: Date.now() + ttlMs,
  };
  saveSessions(sessions);
  return token;
}

export function getSessionFromRequest(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  const sessions = readSessions();
  const tokenHash = hashSessionToken(token);
  const key = sessions[tokenHash] ? tokenHash : (sessions[token] ? token : null);
  const entry = key ? sessions[key] : null;
  if (!entry || !entry.username) return null;
  if (Number(entry.expiresAt) <= Date.now()) {
    delete sessions[key];
    saveSessions(sessions);
    return null;
  }
  return { token, username: entry.username, expiresAt: entry.expiresAt };
}

export function destroySession(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) return;
  const sessions = readSessions();
  const tokenHash = hashSessionToken(token);
  let changed = false;
  if (sessions[tokenHash]) { delete sessions[tokenHash]; changed = true; }
  if (sessions[token]) { delete sessions[token]; changed = true; }
  if (changed) saveSessions(sessions);
}

export function setSessionCookie(req, res, token, maxAgeSec = Math.floor(SESSION_TTL_MS / 1000)) {
  const secureFlag = isHttpsRequest(req) ? '; Secure' : '';
  const cookie = `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}${secureFlag}`;
  res.setHeader('Set-Cookie', cookie);
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}

export function getAuthStatus(req) {
  const authRequired = isAuthEnabled();
  const previewMode = Boolean(process.env.K_SERVICE) && !authRequired;
  if (!authRequired) {
    return {
      authRequired: false,
      needsSetup: false,
      authenticated: true,
      username: 'preview',
      previewMode,
    };
  }
  const setup = needsInitialSetup();
  const session = setup ? null : getSessionFromRequest(req);
  return {
    authRequired: true,
    needsSetup: setup,
    authenticated: Boolean(session),
    username: session?.username || null,
    previewMode: false,
  };
}

export function resetAdminAuth() {
  const dirs = new Set([getDataDir()]);
  if (!process.env.HOMELAB_DATA_DIR && fs.existsSync('/var/lib/homelab')) {
    dirs.add('/var/lib/homelab');
  }
  let cleared = false;
  for (const dir of dirs) {
    const authPath = path.join(dir, 'auth.json');
    const sessionsPath = path.join(dir, 'sessions.json');
    if (fs.existsSync(authPath)) {
      fs.unlinkSync(authPath);
      cleared = true;
    }
    if (fs.existsSync(sessionsPath)) {
      fs.unlinkSync(sessionsPath);
    }
  }
  return cleared;
}
