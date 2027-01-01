import { CACHE_LABELS } from '../backdrops.js';
import { fmtBytes, fmtGb, fmtTime } from '../formatters.js';
import { escapeHtml, navIcon } from '../icons.js';

export function sharesViewHtml(state) {
  const safe = state.settings.safeMode !== false;
  const scope = !safe && state.vaultScope === 'root' ? 'root' : 'vault';
  const segs = state.vaultPath.split('/').filter(Boolean);
  const q = state.vaultSearch.trim().toLowerCase();
  const entries = state.vaultEntries.filter((e) => !q || e.name.toLowerCase().includes(q));
  const showSharesAtRoot = scope === 'vault' && state.vaultPath === '/' && !state.vaultEditing;
  const rootStatus = state.hostInfo?.rootFsStatus || null;

  const sharedCardsHtml = state.shares
    .filter((sh) => !q || sh.name.toLowerCase().includes(q) || (sh.comment || '').toLowerCase().includes(q))
    .map((sh) => {
      const locked = safe && sh.name === 'appdata';
      return `
        <div class="folder-card">
          <div class="folder-card-top">
            <button type="button" class="folder-card-open" data-action="browse-share" data-name="${escapeHtml(sh.name)}" title="Open /mnt/user/${escapeHtml(sh.name)}">
              <div class="folder-icon-well">${navIcon('shares', 19)}</div>
              <div style="min-width:0">
                <div class="folder-card-title">${escapeHtml(sh.name)}</div>
                <div class="folder-card-path">/mnt/user/${escapeHtml(sh.name)}</div>
              </div>
            </button>
            <span class="mono" style="font-size:11.5px;font-weight:600;color:var(--text-secondary);flex-shrink:0">${fmtGb(sh.usedGb)}</span>
          </div>
          <div class="folder-card-desc">${escapeHtml(sh.comment || 'Network shared folder')}</div>
          <div class="folder-card-badges">
            <span class="pill ${sh.security === 'public' ? 'warn' : sh.security === 'private' ? 'sky' : 'ok'}">${escapeHtml(sh.security)}</span>
            <select class="acl-select" style="font-size:11px;padding:2px 6px" data-share-cache="${escapeHtml(sh.id)}" aria-label="Speed / Cache mode for ${escapeHtml(sh.name)}">${Object.entries(CACHE_LABELS).map(([k, lbl]) => `<option value="${k}" ${sh.cachePolicy === k ? 'selected' : ''}>${escapeHtml(lbl)}</option>`).join('')}</select>
          </div>
          <div class="folder-card-controls">
            <div class="folder-proto-toggles">
              <label class="folder-proto-toggle" title="Windows &amp; Mac (SMB)"><span>SMB</span><label class="switch"><input type="checkbox" data-share-smb="${escapeHtml(sh.id)}" ${sh.smbEnabled ? 'checked' : ''} /><span class="switch-slider"></span></label></label>
              <label class="folder-proto-toggle" title="Linux (NFS)"><span>NFS</span><label class="switch"><input type="checkbox" data-share-nfs="${escapeHtml(sh.id)}" ${sh.nfsEnabled ? 'checked' : ''} /><span class="switch-slider"></span></label></label>
            </div>
            <div style="display:inline-flex;gap:6px;align-items:center">
              <button type="button" class="btn btn-sm" data-action="browse-share" data-name="${escapeHtml(sh.name)}">Open</button>
              ${locked ? `<span class="pill ok" title="Core config share protected by Safe Mode">${navIcon('shield', 11)} Safe</span>` : `<button type="button" class="btn btn-danger btn-sm" data-action="delete-share" data-id="${escapeHtml(sh.id)}" aria-label="Delete ${escapeHtml(sh.name)}">${navIcon('trash', 12)}</button>`}
            </div>
          </div>
        </div>`;
    }).join('');

  const remoteCardsHtml = (state.remoteShares || [])
    .filter((r) => !q || r.mountName.toLowerCase().includes(q) || (r.serverPath || '').toLowerCase().includes(q))
    .map((r) => `
      <div class="folder-card">
        <div class="folder-card-top">
          <button type="button" class="folder-card-open" data-action="browse-vault-path" data-path="${escapeHtml(r.vaultPath)}">
            <div class="folder-icon-well remote">${navIcon('link', 18)}</div>
            <div style="min-width:0">
              <div class="folder-card-title">${escapeHtml(r.mountName)}</div>
              <div class="folder-card-path">${escapeHtml(r.mountPath)}</div>
            </div>
          </button>
          <span class="pill sky">${escapeHtml(r.protocol.toUpperCase())}</span>
        </div>
        <div class="folder-card-desc mono" style="font-size:11px">${escapeHtml(r.serverPath)}</div>
        <div class="folder-card-controls">
          <div style="display:flex;gap:6px;align-items:center">
            <span class="pill">${escapeHtml(r.username || 'guest')}</span>
            ${r.persistFstab ? '<span class="pill ok">Auto-Mount</span>' : '<span class="card-meta">Session</span>'}
          </div>
          <div style="display:inline-flex;gap:6px">
            <button type="button" class="btn btn-sm" data-action="browse-vault-path" data-path="${escapeHtml(r.vaultPath)}">Open</button>
            <button type="button" class="btn btn-danger btn-sm" data-action="unmount-remote-share" data-id="${escapeHtml(r.id)}" data-name="${escapeHtml(r.mountName)}">Unmount</button>
          </div>
        </div>
      </div>`).join('');

  return `
    <div class="page-header">
      <div><h1 class="page-title">File Explorer &amp; Shared Folders</h1><p class="page-sub">Live file browsing in ${escapeHtml(scope === 'root' ? '/ (Host System Root)' : (state.hostInfo.storageRoot || '/srv/homelab'))}, plus SMB/NFS shared folders and remote mounts.</p></div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn btn-sm" data-action="open-mount-share">${navIcon('link', 13)} Mount Remote</button>
        <button type="button" class="btn btn-primary btn-sm" data-action="open-add-share">${navIcon('plus', 13)} New Shared Folder</button>
      </div>
    </div>

    <div class="vault-layout">
      <aside class="vault-side">
        <div class="hl-nav-section" style="padding-top:4px">File Explorer</div>
        <button type="button" class="${scope === 'vault' && state.vaultPath === '/' ? 'active' : ''}" data-action="vault-scope" data-scope="vault" data-path="/">/ (Vault Root)</button>
        <div class="hl-nav-section">Shared Folders</div>
        ${state.shares.map((sh) => `<button type="button" class="${scope === 'vault' && state.vaultPath === `/${sh.name}` ? 'active' : ''}" data-action="vault-scope" data-scope="vault" data-path="/${escapeHtml(sh.name)}">${navIcon('shares', 14)} ${escapeHtml(sh.name)}</button>`).join('')}
        <div class="hl-nav-section">Remote Mounts</div>
        ${(state.remoteShares || []).map((r) => `<button type="button" class="${scope === 'vault' && state.vaultPath === r.vaultPath ? 'active' : ''}" data-action="vault-scope" data-scope="vault" data-path="${escapeHtml(r.vaultPath)}">${navIcon('link', 14)} ${escapeHtml(r.mountName)}</button>`).join('')}
        <button type="button" style="color:var(--sky-hover);margin-top:4px" data-action="open-mount-share">${navIcon('plus', 14)} Mount Share</button>
        <div class="hl-nav-section">Host System</div>
        ${safe
          ? `<button type="button" disabled style="opacity:0.55;cursor:not-allowed" title="Turn off Beginner Safe Mode in Settings to enable audited root (/) access">${navIcon('shield', 14)} / Root (Safe Mode ON)</button>`
          : `<button type="button" class="${scope === 'root' ? 'active' : ''}" style="color:var(--amber)" data-action="vault-scope" data-scope="root" data-path="/">${navIcon('terminal', 14)} / System Root (sudo)</button>`}
      </aside>
      <div class="vault-main">
        <div class="vault-toolbar">
          <div class="breadcrumbs">
            <button type="button" class="crumb-btn" data-action="vault-cd" data-path="/">${scope === 'root' ? 'root (/)' : 'vault'}</button>
            ${segs.map((seg, i) => `<span style="color:var(--text-muted)">/</span><button type="button" class="crumb-btn" data-action="vault-cd" data-path="/${escapeHtml(segs.slice(0, i + 1).join('/'))}">${escapeHtml(seg)}</button>`).join('')}
          </div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <input id="vault-search" type="search" class="form-input" style="width:130px;padding:5px 8px;height:30px;font-size:12px" placeholder="Filter..." value="${escapeHtml(state.vaultSearch)}" />
            <button type="button" class="btn btn-sm" data-action="vault-mkdir">+ Folder</button>
            <button type="button" class="btn btn-sm" data-action="vault-touch">+ File</button>
            <button type="button" class="btn btn-primary btn-sm" data-action="vault-upload-trigger">${navIcon('upload', 13)} Upload</button>
            <input id="vault-upload-input" type="file" style="display:none" />
            <div class="tabs-bar">
              <button type="button" class="tab-btn ${state.vaultView === 'grid' ? 'active' : ''}" style="padding:4px 9px;font-size:11.5px" data-action="vault-view" data-mode="grid">Grid</button>
              <button type="button" class="tab-btn ${state.vaultView === 'list' ? 'active' : ''}" style="padding:4px 9px;font-size:11.5px" data-action="vault-view" data-mode="list">List</button>
            </div>
          </div>
        </div>
        ${scope === 'root' ? `
          <div class="helper-banner" style="margin:10px 12px 0;border-color:rgba(245,158,11,0.35);background:rgba(245,158,11,0.08)">
            ${navIcon('shield', 15)}
            <div>
              <strong>System Root (/) — Audited Access (Safe Mode OFF):</strong> Every read, write, rename, and delete is recorded in System Logs. Sensitive credential &amp; OS paths (<span class="mono">/etc/shadow, /boot, /proc, /sys, /dev</span>) are blocked. Downloads stream raw binary bytes.
              ${rootStatus?.sandboxRestricted ? `<div style="margin-top:5px;color:var(--amber)"><strong>Systemd Notice:</strong> ${escapeHtml(rootStatus.message)}</div>` : ''}
            </div>
          </div>` : ''}
        <div class="vault-body">
          ${state.vaultEditing ? `
            <div style="display:flex;flex-direction:column;gap:12px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
                <div><strong class="mono">${escapeHtml(state.vaultEditing.path)}</strong><div class="card-meta">${fmtBytes(state.vaultEditing.sizeBytes)}</div></div>
                <div style="display:flex;gap:8px">
                  <a class="btn btn-sm" href="/api/files/download?path=${encodeURIComponent(state.vaultEditing.path)}&scope=${encodeURIComponent(scope)}">${navIcon('download', 13)} Download</a>
                  <button type="button" class="btn btn-sm" data-action="vault-close-editor">Back</button>
                  ${!state.vaultEditing.isImage ? `<button type="button" class="btn btn-primary btn-sm" data-action="vault-save-editor">Save</button>` : ''}
                </div>
              </div>
              ${state.vaultEditing.isImage
                ? `<img src="${escapeHtml(state.vaultEditing.content)}" alt="${escapeHtml(state.vaultEditing.name)}" style="max-width:100%;max-height:420px;border-radius:10px;margin:auto" />`
                : `<textarea id="vault-editor-ta" class="form-textarea" style="min-height:360px">${escapeHtml(state.vaultEditing.content)}</textarea>`}
            </div>`
          : entries.length === 0 && !showSharesAtRoot
            ? '<div class="empty-box">Empty folder. Upload a file or create a new folder above.</div>'
            : entries.length === 0
              ? ''
              : state.vaultView === 'grid'
                ? `<div class="files-grid">${entries.map((e) => `
                  <div class="file-tile">
                    <button type="button" style="background:transparent;border:none;display:flex;flex-direction:column;align-items:center;gap:8px;width:100%" data-action="vault-open" data-path="${escapeHtml(e.path)}" data-kind="${e.kind}">
                      <div class="file-tile-icon ${e.kind === 'folder' ? 'is-folder' : ''}">${navIcon(e.kind === 'folder' ? 'shares' : 'file', 22)}</div>
                      <span style="font-size:12.5px;font-weight:500;word-break:break-word;line-height:1.3">${escapeHtml(e.name)}</span>
                    </button>
                    <span class="mono" style="font-size:10.5px;color:var(--text-muted)">${e.kind === 'folder' ? 'Folder' : fmtBytes(e.sizeBytes)}</span>
                    <div class="file-tile-actions">
                      ${e.kind === 'file' ? `<a class="btn btn-sm" style="height:22px;padding:0 6px;font-size:10.5px" href="/api/files/download?path=${encodeURIComponent(e.path)}&scope=${encodeURIComponent(scope)}" title="Download">${navIcon('download', 11)}</a>` : ''}
                      <button type="button" class="btn btn-sm" style="height:22px;padding:0 6px;font-size:10.5px" data-action="vault-rename" data-path="${escapeHtml(e.path)}" data-name="${escapeHtml(e.name)}" title="Rename">Rename</button>
                      <button type="button" class="btn btn-danger btn-sm" style="height:22px;padding:0 6px;font-size:10.5px" data-action="vault-delete" data-path="${escapeHtml(e.path)}" title="Delete">${navIcon('trash', 11)}</button>
                    </div>
                  </div>`).join('')}</div>`
                : `<div class="table-wrap"><table class="data-table"><thead><tr><th>Name</th><th>Size</th><th>Modified</th><th style="text-align:right">Actions</th></tr></thead><tbody>
                  ${entries.map((e) => `
                    <tr>
                      <td><button type="button" style="background:transparent;border:none;padding:0;display:inline-flex;align-items:center;gap:8px;font-weight:500" data-action="vault-open" data-path="${escapeHtml(e.path)}" data-kind="${e.kind}">${navIcon(e.kind === 'folder' ? 'shares' : 'file', 16)} ${escapeHtml(e.name)}</button></td>
                      <td class="mono" style="color:var(--text-muted)">${e.kind === 'folder' ? '—' : fmtBytes(e.sizeBytes)}</td>
                      <td class="mono" style="font-size:11.5px;color:var(--text-muted)">${fmtTime(e.modifiedAt)}</td>
                      <td style="text-align:right"><div style="display:inline-flex;gap:6px">
                        ${e.kind === 'file' ? `<a class="btn btn-sm" href="/api/files/download?path=${encodeURIComponent(e.path)}&scope=${encodeURIComponent(scope)}">Save</a>` : ''}
                        <button type="button" class="btn btn-sm" data-action="vault-rename" data-path="${escapeHtml(e.path)}" data-name="${escapeHtml(e.name)}">Rename</button>
                        <button type="button" class="btn btn-danger btn-sm" data-action="vault-delete" data-path="${escapeHtml(e.path)}">Delete</button>
                      </div></td>
                    </tr>`).join('')}
                  </tbody></table></div>`}
          ${showSharesAtRoot ? `
            <div style="display:flex;flex-direction:column;gap:14px;margin-top:18px;padding-top:14px;border-top:1px solid var(--border)">
              <div>
                <div class="cc-section-head" style="margin-bottom:8px">
                  <h2 class="card-title" style="font-size:13px">Shared Folders (${state.shares.length})</h2>
                </div>
                <div class="folders-grid">${sharedCardsHtml || '<div class="empty-box" style="padding:14px">No matching shared folders.</div>'}</div>
              </div>
              ${(state.remoteShares || []).length > 0 ? `
                <div>
                  <div class="cc-section-head" style="margin-bottom:8px">
                    <h2 class="card-title" style="font-size:13px">Remote Network Folders (${state.remoteShares.length})</h2>
                  </div>
                  <div class="folders-grid">${remoteCardsHtml}</div>
                </div>` : ''}
            </div>` : ''}
        </div>
      </div>
    </div>
  `;
}
