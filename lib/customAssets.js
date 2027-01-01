import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

export const MAX_ASSET_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 8000;

export function detectImageType(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return { ext: '.png', mime: 'image/png' };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }
  // GIF: GIF87a or GIF89a
  const gifSig = buf.subarray(0, 6).toString('ascii');
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return { ext: '.gif', mime: 'image/gif' };
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }
  return null;
}

export function isPublicIpAddress(rawIp) {
  const ip = String(rawIp || '').trim().toLowerCase();
  if (!ip) return false;
  // Handle IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1)
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) return isPublicIpAddress(mapped);
  }
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
    const [a, b] = parts;
    if (a === 0) return false; // 0.0.0.0/8
    if (a === 10) return false; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT / Tailscale
    if (a === 127) return false; // Loopback
    if (a === 169 && b === 254) return false; // Link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return false; // RFC1918
    if (a === 192 && b === 0 && parts[2] === 0) return false;
    if (a === 192 && b === 168) return false; // RFC1918
    if (a === 198 && (b === 18 || b === 19)) return false; // Benchmarking
    if (a >= 224) return false; // Multicast & reserved
    return true;
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return false;
    if (/^fe[89ab][0-9a-f]:/i.test(ip) || ip.startsWith('fe80:')) return false; // Link-local
    if (ip.startsWith('fc') || ip.startsWith('fd')) return false; // ULA fc00::/7
    if (ip.startsWith('ff')) return false; // Multicast
    return true;
  }
  return false;
}

export async function assertSafeExternalUrl(rawUrl, { lookupFn = dns.promises.lookup } = {}) {
  const clean = String(rawUrl || '').trim();
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    const err = new Error('Please enter a valid http:// or https:// image URL.');
    err.status = 400;
    throw err;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    const err = new Error('Only http:// and https:// image URLs are allowed.');
    err.status = 400;
    throw err;
  }
  if (parsed.username || parsed.password) {
    const err = new Error('URLs with embedded credentials are not allowed.');
    err.status = 400;
    throw err;
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    const err = new Error('Private, loopback, and internal hostnames are blocked for security.');
    err.status = 403;
    throw err;
  }

  if (net.isIP(host)) {
    if (!isPublicIpAddress(host)) {
      const err = new Error('Private or reserved IP addresses are blocked for security.');
      err.status = 403;
      throw err;
    }
    return parsed;
  }

  let records;
  try {
    records = await lookupFn(host, { all: true, verbatim: true });
  } catch {
    const err = new Error(`Could not resolve hostname "${host}".`);
    err.status = 400;
    throw err;
  }
  if (!Array.isArray(records) || records.length === 0) {
    const err = new Error(`Could not resolve hostname "${host}".`);
    err.status = 400;
    throw err;
  }
  for (const rec of records) {
    if (!isPublicIpAddress(rec.address)) {
      const err = new Error('Target URL resolves to a private or reserved IP address and was blocked.');
      err.status = 403;
      throw err;
    }
  }
  return parsed;
}

function cleanKind(kind) {
  if (kind === 'avatar' || kind === 'backdrop') return kind;
  const err = new Error('Invalid asset kind.');
  err.status = 400;
  throw err;
}

function persistCustomImage({ kind, name, buf, customAssetsDir, loadState, saveState }) {
  const detected = detectImageType(buf);
  if (!detected) {
    const err = new Error('File is not a valid PNG, JPEG, WebP, or GIF image.');
    err.status = 400;
    throw err;
  }
  fs.mkdirSync(customAssetsDir, { recursive: true });
  const id = `custom-${kind}-${crypto.randomBytes(6).toString('hex')}`;
  const filename = `${id}${detected.ext}`;
  fs.writeFileSync(path.join(customAssetsDir, filename), buf);

  const s = loadState();
  const listKey = kind === 'avatar' ? 'customAvatars' : 'customBackdrops';
  if (!Array.isArray(s.settings[listKey])) s.settings[listKey] = [];
  const label = String(name || `Custom ${kind}`).replace(/\.[^.]+$/, '').trim().slice(0, 40) || `Custom ${kind}`;
  const item = { id, name: label, category: 'Custom', url: `/custom-assets/${filename}`, filename };
  s.settings[listKey].push(item);
  if (kind === 'avatar') s.settings.avatar = id;
  else s.settings.backdrop = id;
  saveState(s);
  return { item, settings: s.settings };
}

export function saveCustomAssetUpload({ kind, name, dataBase64, customAssetsDir, loadState, saveState }) {
  const validKind = cleanKind(kind);
  const buf = Buffer.from(String(dataBase64 || ''), 'base64');
  if (!buf.length) {
    const err = new Error('Empty image upload.');
    err.status = 400;
    throw err;
  }
  if (buf.length > MAX_ASSET_BYTES) {
    const err = new Error('Image exceeds 5 MB limit.');
    err.status = 413;
    throw err;
  }
  return persistCustomImage({ kind: validKind, name, buf, customAssetsDir, loadState, saveState });
}

export async function fetchAndSaveCustomAssetUrl({
  kind,
  name,
  url,
  customAssetsDir,
  loadState,
  saveState,
  fetchFn = globalThis.fetch,
  lookupFn = dns.promises.lookup,
}) {
  const validKind = cleanKind(kind);
  let currentUrl = url;
  let resp = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const parsed = await assertSafeExternalUrl(currentUrl, { lookupFn });
    resp = await fetchFn(parsed.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        Accept: 'image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5',
        'User-Agent': 'HomeLab-AssetFetcher/1.6',
      },
    });
    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) {
        const err = new Error('Image URL redirected without a Location header.');
        err.status = 400;
        throw err;
      }
      if (hop === MAX_REDIRECTS) {
        const err = new Error('Too many redirects while fetching image URL.');
        err.status = 400;
        throw err;
      }
      currentUrl = new URL(loc, parsed).toString();
      continue;
    }
    break;
  }

  if (!resp || !resp.ok) {
    const err = new Error(`Failed to fetch image URL (HTTP ${resp?.status || 'error'}).`);
    err.status = 400;
    throw err;
  }

  const contentLengthHeader = Number(resp.headers.get('content-length') || 0);
  if (contentLengthHeader > MAX_ASSET_BYTES) {
    const err = new Error('Remote image exceeds 5 MB limit.');
    err.status = 413;
    throw err;
  }

  const chunks = [];
  let total = 0;
  if (resp.body && typeof resp.body.getReader === 'function') {
    const reader = resp.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_ASSET_BYTES) {
        try { await reader.cancel(); } catch { /* ignore */ }
        const err = new Error('Remote image exceeds 5 MB limit.');
        err.status = 413;
        throw err;
      }
      chunks.push(Buffer.from(value));
    }
  } else {
    const arr = Buffer.from(await resp.arrayBuffer());
    if (arr.length > MAX_ASSET_BYTES) {
      const err = new Error('Remote image exceeds 5 MB limit.');
      err.status = 413;
      throw err;
    }
    chunks.push(arr);
  }
  const buf = Buffer.concat(chunks);
  if (!buf.length) {
    const err = new Error('Remote URL returned an empty response.');
    err.status = 400;
    throw err;
  }

  return persistCustomImage({ kind: validKind, name, buf, customAssetsDir, loadState, saveState });
}

export function deleteCustomAsset({ kind, id, customAssetsDir, loadState, saveState }) {
  const validKind = cleanKind(kind);
  const s = loadState();
  const listKey = validKind === 'avatar' ? 'customAvatars' : 'customBackdrops';
  const list = Array.isArray(s.settings[listKey]) ? s.settings[listKey] : [];
  const idx = list.findIndex((x) => x.id === id);
  if (idx === -1) {
    const err = new Error('Custom item not found.');
    err.status = 404;
    throw err;
  }
  const [removed] = list.splice(idx, 1);
  s.settings[listKey] = list;
  if (removed?.filename) {
    try {
      fs.rmSync(path.join(customAssetsDir, path.basename(removed.filename)), { force: true });
    } catch {
      // Ignore cleanup error
    }
  }
  if (validKind === 'avatar' && s.settings.avatar === id) s.settings.avatar = 'cyber-owl';
  if (validKind === 'backdrop' && s.settings.backdrop === id) s.settings.backdrop = 'alpine-dusk';
  saveState(s);
  return { settings: s.settings };
}
