import fs from 'node:fs';
import path from 'node:path';
import { getSessionFromRequest, isAuthEnabled } from '../lib/auth.js';
import {
  addCustomAssetUrl,
  createRootFolder,
  createVaultFolder,
  CUSTOM_ASSETS_DIR,
  deleteCustomAsset,
  deleteRootItem,
  deleteVaultItem,
  listRootDir,
  listVaultDir,
  loadState,
  readRootFile,
  readVaultFile,
  renameRootItem,
  renameVaultItem,
  resolveVaultPath,
  saveCustomAssetUpload,
  streamRootFile,
  writeRootFile,
  writeVaultFile,
} from '../lib/store.js';

const UPLOAD_JSON_LIMIT = 8 * 1024 * 1024;

function getActor(req) {
  if (!isAuthEnabled()) return 'preview';
  return getSessionFromRequest(req)?.username || 'local';
}

export async function handleFileAndAssetRoutes({ req, res, pathname, reqUrl, sendJson, readJsonBody }) {
  const assertRootScopeAllowed = () => {
    const s = loadState();
    if (s.settings?.safeMode !== false) {
      sendJson(res, 403, { error: 'System Root (/) access requires Safe Mode to be OFF in Settings.' });
      return false;
    }
    return true;
  };

  if (req.method === 'GET' && pathname === '/api/files') {
    const target = reqUrl.searchParams.get('path') || '/';
    const scope = reqUrl.searchParams.get('scope') === 'root' ? 'root' : 'vault';
    if (scope === 'root') {
      if (!assertRootScopeAllowed()) return true;
      sendJson(res, 200, listRootDir(target, { actor: getActor(req) }));
      return true;
    }
    sendJson(res, 200, listVaultDir(target));
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/files/content') {
    const target = reqUrl.searchParams.get('path') || '';
    const scope = reqUrl.searchParams.get('scope') === 'root' ? 'root' : 'vault';
    if (scope === 'root') {
      if (!assertRootScopeAllowed()) return true;
      sendJson(res, 200, readRootFile(target, { actor: getActor(req) }));
      return true;
    }
    sendJson(res, 200, readVaultFile(target));
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/files/download') {
    const target = reqUrl.searchParams.get('path') || '';
    const scope = reqUrl.searchParams.get('scope') === 'root' ? 'root' : 'vault';
    if (scope === 'root') {
      if (!assertRootScopeAllowed()) return true;
      streamRootFile(target, res, { actor: getActor(req) });
      return true;
    }
    const abs = resolveVaultPath(target);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      sendJson(res, 404, { error: 'File not found.' });
      return true;
    }
    const safeDownloadName = path.basename(abs).replace(/["\r\n;\\]/g, '_');
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${safeDownloadName}"`,
    });
    fs.createReadStream(abs).pipe(res);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/files/folder') {
    const body = await readJsonBody(req);
    if (body.scope === 'root') {
      if (!assertRootScopeAllowed()) return true;
      sendJson(res, 201, createRootFolder(body.path, { actor: getActor(req) }));
      return true;
    }
    sendJson(res, 201, createVaultFolder(body.path));
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/files/write') {
    const body = await readJsonBody(req, UPLOAD_JSON_LIMIT);
    if (body.scope === 'root') {
      if (!assertRootScopeAllowed()) return true;
      sendJson(res, 200, writeRootFile(body.path, body.content, body.encoding || 'utf8', { actor: getActor(req) }));
      return true;
    }
    sendJson(res, 200, writeVaultFile(body.path, body.content, body.encoding || 'utf8'));
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/files/rename') {
    const body = await readJsonBody(req);
    if (body.scope === 'root') {
      if (!assertRootScopeAllowed()) return true;
      sendJson(res, 200, renameRootItem(body.oldPath, body.newName, { actor: getActor(req) }));
      return true;
    }
    sendJson(res, 200, renameVaultItem(body.oldPath, body.newName));
    return true;
  }

  if (req.method === 'DELETE' && pathname === '/api/files') {
    const target = reqUrl.searchParams.get('path') || '';
    const scope = reqUrl.searchParams.get('scope') === 'root' ? 'root' : 'vault';
    if (scope === 'root') {
      if (!assertRootScopeAllowed()) return true;
      sendJson(res, 200, deleteRootItem(target, { actor: getActor(req) }));
      return true;
    }
    sendJson(res, 200, deleteVaultItem(target));
    return true;
  }

  // Custom Avatars & Backgrounds
  if (req.method === 'POST' && pathname === '/api/assets/upload') {
    const body = await readJsonBody(req, UPLOAD_JSON_LIMIT);
    sendJson(res, 201, saveCustomAssetUpload({
      kind: body.kind,
      name: body.name,
      dataBase64: body.dataBase64,
    }));
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/assets/url') {
    const body = await readJsonBody(req);
    const result = await addCustomAssetUrl({
      kind: body.kind,
      name: body.name,
      url: body.url,
    });
    sendJson(res, 201, result);
    return true;
  }

  const assetDelMatch = pathname.match(/^\/api\/assets\/(avatar|backdrop)\/([a-zA-Z0-9_-]+)$/);
  if (req.method === 'DELETE' && assetDelMatch) {
    sendJson(res, 200, deleteCustomAsset({ kind: assetDelMatch[1], id: assetDelMatch[2] }));
    return true;
  }

  return false;
}

export function handleCustomAssetStatic({ req, res, pathname, sendJson }) {
  if (req.method !== 'GET' || !pathname.startsWith('/custom-assets/')) return false;
  if (isAuthEnabled()) {
    const session = getSessionFromRequest(req);
    if (!session) {
      sendJson(res, 401, { error: 'Authentication required.', authRequired: true });
      return true;
    }
  }
  const fname = path.basename(pathname.slice('/custom-assets/'.length));
  if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif)$/.test(fname)) {
    sendJson(res, 404, { error: 'Not found.' });
    return true;
  }
  const abs = path.join(CUSTOM_ASSETS_DIR, fname);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    sendJson(res, 404, { error: 'Not found.' });
    return true;
  }
  const ext = path.extname(fname).toLowerCase();
  const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : `image/${ext.slice(1)}`;
  res.writeHead(200, {
    'Content-Type': mime,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': isAuthEnabled() ? 'private, max-age=86400' : 'public, max-age=86400',
  });
  fs.createReadStream(abs).pipe(res);
  return true;
}
