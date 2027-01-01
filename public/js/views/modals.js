import { CACHE_LABELS, COMPOSE_RO_SNIPPET, CRON_PRESETS, MERGE_POLICY_LABELS } from '../backdrops.js';
import { computePoolStats, fmtGb, fmtUptime, getStorageModeInfo } from '../formatters.js';
import { appIconHtml, escapeHtml, navIcon } from '../icons.js';

export function renderModal({
  state,
  installCommand,
  getLauncherApps,
  getNodeById,
  getAppCardUrl,
  getAppLaunchUrl,
  isMultiNode,
  shouldShowNodeBadges,
  generateComposeYaml,
  updateMergePreview,
}) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  if (!state.modal) { root.innerHTML = ''; return; }
  const m = state.modal;

  if (m.type === 'safe-mode-password') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="safe-mode-pw-form" class="modal-window" style="max-width:460px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Confirm Admin Password</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:12px">
            <p style="margin:0;color:var(--text-secondary);font-size:13.5px;line-height:1.55">Turning off <strong>Beginner Safe Mode</strong> unlocks audited System Root (<span class="mono">/</span>) access and removes safety locks on core drives and shares. Enter your admin password to continue.</p>
            <div class="form-field">
              <label class="form-label" for="sm-pw-input">Admin Password</label>
              <input id="sm-pw-input" type="password" class="form-input" autocomplete="current-password" required autofocus />
              ${m.error ? `<span class="field-error">${escapeHtml(m.error)}</span>` : ''}
            </div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn" data-action="close-modal">Keep Safe Mode ON</button>
            <button type="submit" class="btn btn-danger">Disable Safe Mode</button>
          </div>
        </form>
      </div>`;
    document.getElementById('sm-pw-input')?.focus();
    return;
  }

  if (m.type === 'confirm') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="confirm-modal-form" class="modal-window" style="max-width:460px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">${escapeHtml(m.title)}</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:12px">
            <p style="margin:0;color:var(--text-secondary);font-size:13.5px;line-height:1.55">${escapeHtml(m.message)}</p>
            ${m.requireType ? `
              <div class="form-field">
                <label class="form-label" for="confirm-type-input">Type <span class="mono">${escapeHtml(m.requireType)}</span> to confirm</label>
                <input id="confirm-type-input" class="form-input mono" autocomplete="off" autofocus />
                ${m.typedError ? `<span class="field-error">${escapeHtml(m.typedError)}</span>` : ''}
              </div>` : ''}
          </div>
          <div class="modal-foot">
            <button type="button" class="btn" data-action="close-modal">Cancel</button>
            <button type="submit" class="btn ${m.danger ? 'btn-danger' : 'btn-primary'}">${escapeHtml(m.confirmLabel)}</button>
          </div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'input') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="input-modal-form" class="modal-window" style="max-width:460px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">${escapeHtml(m.title)}</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body">
            <div class="form-field">
              <label class="form-label" for="modal-text-input">${escapeHtml(m.label)}</label>
              <input id="modal-text-input" class="form-input" value="${escapeHtml(m.initialValue)}" placeholder="${escapeHtml(m.placeholder)}" required autofocus />
              ${m.error ? `<span class="field-error">${escapeHtml(m.error)}</span>` : ''}
            </div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn" data-action="close-modal">Cancel</button>
            <button type="submit" class="btn btn-primary">${escapeHtml(m.submitLabel)}</button>
          </div>
        </form>
      </div>`;
    document.getElementById('modal-text-input')?.focus();
    return;
  }

  if (m.type === 'port-conflict') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal-window" style="max-width:480px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Port Already in Use</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body">
            <p style="margin:0;color:var(--text-secondary);font-size:13.5px;line-height:1.55">
              ${escapeHtml(m.message)}<br /><br />
              No problem — HomeLab found an available port for you: <strong class="mono" style="color:var(--sky-hover)">:${m.suggestedPort}</strong>
            </p>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn" data-action="close-modal">Cancel</button>
            <button type="button" class="btn btn-primary" data-action="accept-suggested-port">Use Port :${m.suggestedPort}</button>
          </div>
        </div>
      </div>`;
    return;
  }

  if (m.type === 'cmd') {
    const q = state.cmdQuery.trim().toLowerCase();
    const hits = [];
    for (const a of state.installedApps) {
      if (!q || a.name.toLowerCase().includes(q)) hits.push({ label: a.name, meta: `App · :${a.hostPort}`, action: 'open-app-drawer', id: a.id });
    }
    for (const d of state.disks) {
      if (!q || d.slot.toLowerCase().includes(q) || d.name.toLowerCase().includes(q)) hits.push({ label: `${d.slot} — ${d.name}`, meta: `${d.smart.tempC}°C`, nav: 'array' });
    }
    for (const p of (state.mergePools || [])) {
      if (!q || p.name.toLowerCase().includes(q) || p.mountPath.toLowerCase().includes(q)) {
        hits.push({ label: `${p.name} (${getStorageModeInfo(p.mode).shortName})`, meta: `Pool · ${p.mountPath}`, nav: 'array' });
      }
    }
    for (const sh of state.shares) {
      if (!q || sh.name.toLowerCase().includes(q)) hits.push({ label: `/mnt/user/${sh.name}`, meta: `Share`, action: 'browse-share', name: sh.name });
    }
    for (const r of (state.remoteShares || [])) {
      if (!q || r.mountName.toLowerCase().includes(q) || r.serverPath.toLowerCase().includes(q)) {
        hits.push({ label: `${r.mountPath} (${r.protocol.toUpperCase()})`, meta: `Remote · ${r.serverPath}`, action: 'browse-vault-path', path: r.vaultPath });
      }
    }
    for (const v of state.vms) {
      if (!q || v.name.toLowerCase().includes(q)) hits.push({ label: v.name, meta: `VM · ${v.status}`, nav: 'vms' });
    }
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal-window" role="dialog" aria-modal="true" aria-label="Command Palette">
          <div class="modal-head"><input id="cmd-input" class="form-input" placeholder="Jump to any app, disk, share, VM, or search the web..." value="${escapeHtml(state.cmdQuery)}" autofocus /></div>
          <div class="modal-body" style="padding-top:8px">
            <div class="cmd-list">
              ${hits.slice(0, 12).map((h) => `<button type="button" class="cmd-item" ${h.nav ? `data-nav="${h.nav}"` : `data-action="${h.action}" data-id="${escapeHtml(h.id || '')}" data-name="${escapeHtml(h.name || '')}" data-path="${escapeHtml(h.path || '')}"`}><span>${escapeHtml(h.label)}</span><span class="cmd-meta">${escapeHtml(h.meta)}</span></button>`).join('')}
              ${q ? `<button type="button" class="cmd-item" data-action="cmd-web"><span>Search ${escapeHtml(state.settings.searchEngine)} for “${escapeHtml(state.cmdQuery)}”</span><span class="cmd-meta">Web</span></button>` : ''}
            </div>
          </div>
        </div>
      </div>`;
    document.getElementById('cmd-input')?.focus();
    return;
  }

  if (m.type === 'power') {
    const met = state.metrics;
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal-window" style="max-width:460px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Session &amp; Power</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
            <div class="spec-box">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                <strong>${escapeHtml(state.settings.hostname)}.local</strong>
                <span class="pill ${state.auth.authRequired ? 'ok' : 'sky'}">${state.auth.authRequired ? `Signed in: ${escapeHtml(state.auth.username || 'admin')}` : 'Open Preview Mode'}</span>
              </div>
              <div class="mono card-meta" style="margin-top:6px">
                v${escapeHtml(state.updates?.currentVersion || state.hostInfo.version || '1.6.0')} · ${met ? `${escapeHtml(met.host.kernel)} · Up ${fmtUptime(met.uptimeSec)}${met.tailscaleIp ? ` · TS ${escapeHtml(met.tailscaleIp)}` : ''}` : 'Local-first HomeLab Server'}
              </div>
            </div>
            ${state.auth.authRequired ? `
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="button" class="btn btn-sm" data-action="toggle-power-reset-pw">${state.showPowerResetPw ? 'Hide Password Form' : 'Change Password'}</button>
                <button type="button" class="btn btn-sm" data-action="auth-logout">Lock / Sign Out</button>
              </div>
              ${state.showPowerResetPw ? `
                <form id="power-change-pw-form" class="spec-box" style="display:flex;flex-direction:column;gap:10px">
                  <div class="form-field"><label class="form-label" for="pcp-old">Current Password</label><input id="pcp-old" type="password" class="form-input" autocomplete="current-password" required /></div>
                  <div class="form-field"><label class="form-label" for="pcp-new">New Password (8+ chars)</label><input id="pcp-new" type="password" class="form-input" autocomplete="new-password" minlength="8" required /></div>
                  <button type="submit" class="btn btn-primary btn-sm" style="align-self:flex-end">Save New Password</button>
                </form>` : ''}` : `
              <div class="helper-banner" style="margin:0">
                ${navIcon('shield', 16)}
                <div>Preview mode runs with no login required. Linux installs automatically enable local admin login + 30-day Remember Me.</div>
              </div>`}
          </div>
          <div class="modal-foot" style="justify-content:space-between">
            <button type="button" class="btn" data-action="close-modal">Close</button>
            <button type="button" class="btn btn-danger" data-action="confirm-reboot">${navIcon('power', 14)} Reboot Server</button>
          </div>
        </div>
      </div>`;
    return;
  }

  if (m.type === 'mount-share') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="mount-share-form" class="modal-window" style="max-width:520px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Mount Remote Network Share</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:13px">
            <div class="form-field">
              <label class="form-label" for="ms-proto">Protocol</label>
              <select id="ms-proto" class="form-select">
                <option value="smb">SMB / CIFS (Windows / NAS / Samba)</option>
                <option value="nfs">NFS (Linux / NAS export)</option>
              </select>
            </div>
            <div class="form-field">
              <label class="form-label" for="ms-path">Server Share Path</label>
              <input id="ms-path" class="form-input mono" placeholder="//192.168.1.10/media" required />
            </div>
            <div class="form-field">
              <label class="form-label" for="ms-name">Mount Folder Name (under /mnt/)</label>
              <input id="ms-name" class="form-input mono" placeholder="nas-media" required />
            </div>
            <div id="ms-creds-row" class="form-grid">
              <div class="form-field"><label class="form-label" for="ms-user">Username (optional)</label><input id="ms-user" class="form-input" placeholder="guest if blank" /></div>
              <div class="form-field"><label class="form-label" for="ms-pass">Password (optional)</label><input id="ms-pass" type="password" class="form-input" placeholder="never saved in backups" /></div>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text-secondary);cursor:pointer">
              <input id="ms-persist" type="checkbox" checked />
              <span>Persist in <span class="mono">/etc/fstab</span> (auto-mount on reboot)</span>
            </label>
            <div id="ms-error" class="field-error"></div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn" data-action="close-modal">Cancel</button>
            <button type="submit" class="btn btn-primary">${navIcon('link', 14)} Mount Share</button>
          </div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'install-linux') {
    const cmd = installCommand();
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal-window" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Install HomeLab on Linux</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
            <p style="margin:0;color:var(--text-secondary);font-size:13.5px;line-height:1.55">Run this command on Ubuntu, Debian, Fedora, Arch, or Raspberry Pi OS. On your first visit, HomeLab will guide you through creating your local admin login.</p>
            <div class="code-box"><code>${escapeHtml(cmd)}</code><button type="button" class="btn btn-primary btn-sm" data-action="copy-install-cmd">${navIcon('copy', 13)} Copy</button></div>
            <div class="spec-box"><div class="spec-label" style="margin-bottom:6px">Offline Install from Downloaded Archive</div><div class="mono" style="font-size:12px;color:var(--text-secondary)">sudo bash install.sh --tarball ./homelab-v1.6.0.tar.gz</div></div>
            <details class="advanced-details">
              <summary>Docker Compose (Read-Only <code>:ro</code> Auto-Discovery)</summary>
              <pre class="mono" style="margin:8px 0 6px;padding:10px;border-radius:8px;background:var(--bg-inset);border:1px solid var(--border);font-size:11px;line-height:1.45;overflow-x:auto">${escapeHtml(COMPOSE_RO_SNIPPET)}</pre>
              <button type="button" class="btn btn-sm" data-action="copy-compose-snippet">${navIcon('copy', 12)} Copy Compose YAML</button>
            </details>
          </div>
          <div class="modal-foot"><a class="btn btn-sm" href="/releases/homelab.tar.gz">${navIcon('download', 13)} Download Tarball</a><button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Done</button></div>
        </div>
      </div>`;
    return;
  }

  if (m.type === 'app-drawer') {
    const app = getLauncherApps().find((a) => a.id === m.id) || state.installedApps.find((a) => a.id === m.id);
    if (!app) { root.innerHTML = ''; return; }
    const node = getNodeById(app.nodeId);
    const liveUrl = !state.hostInfo.isCloudPreview
      ? (getAppCardUrl(app) || (Number(app.hostPort) > 0 ? getAppLaunchUrl(app.hostPort, app.webUiPath, app.nodeId) : ''))
      : '';
    const displayUrl = liveUrl || app.url || `http://${(node?.hostname || state.settings.hostname)}.local:${app.hostPort}${app.webUiPath || '/'}`;
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal-window" role="dialog" aria-modal="true">
          <div class="modal-head">
            <div style="display:flex;align-items:center;gap:12px">${appIconHtml(app.iconKey, app.accentColor, 38)}<div><h2 class="modal-title">${escapeHtml(app.name)}</h2><div class="card-meta mono">${liveUrl ? `<a href="${escapeHtml(liveUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--sky-hover);text-decoration:none">${escapeHtml(displayUrl)} ↗</a>` : escapeHtml(displayUrl)}${shouldShowNodeBadges() && node ? ` · ${escapeHtml(node.name)}` : ''}</div></div></div>
            <button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button>
          </div>
          <div class="modal-body">
            ${app.description ? `<p style="margin:0 0 12px;font-size:13px;color:var(--text-secondary);line-height:1.5">${escapeHtml(app.description)}</p>` : ''}
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px">
              <span class="pill ${app.status === 'running' ? 'ok' : ''}"><span class="dot ${escapeHtml(app.status)}"></span>${escapeHtml(app.status.toUpperCase())}</span>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                ${liveUrl && app.status === 'running' ? `<a class="btn btn-primary btn-sm" href="${escapeHtml(liveUrl)}" target="_blank" rel="noopener noreferrer">Open Web UI ↗</a>` : ''}
                <button type="button" class="btn btn-sm" data-action="app-status" data-id="${escapeHtml(app.id)}" data-status="${app.status === 'running' ? 'stopped' : 'running'}">${app.status === 'running' ? 'Stop' : 'Start'}</button>
                <button type="button" class="btn btn-sm" data-action="app-status" data-id="${escapeHtml(app.id)}" data-status="restarting">Restart</button>
                <button type="button" class="btn btn-sm" data-action="edit-app" data-id="${escapeHtml(app.id)}">Settings</button>
                <button type="button" class="btn btn-sm" data-action="logs-app" data-id="${escapeHtml(app.id)}">Logs</button>
              </div>
            </div>
            <div class="vm-specs">
              <div class="spec-box"><div class="spec-label">Image</div><div class="spec-val" style="font-size:11.5px">${escapeHtml(app.image)}:${escapeHtml(app.tag)}</div></div>
              <div class="spec-box"><div class="spec-label">Network</div><div class="spec-val">${escapeHtml(app.networkMode)}</div></div>
              <div class="spec-box"><div class="spec-label">Memory Limit</div><div class="spec-val">${app.memoryLimitMb} MB</div></div>
            </div>
            <div class="spec-box" style="margin-top:10px"><div class="spec-label" style="margin-bottom:6px">Folders Connected</div>${(app.volumes || []).map((v) => `<div class="mono" style="font-size:12px;color:var(--text-secondary)">${escapeHtml(v)}</div>`).join('') || 'None'}</div>
          </div>
        </div>
      </div>`;
    return;
  }

  if (m.type === 'edit-app') {
    const app = state.installedApps.find((a) => a.id === m.id);
    if (!app) { root.innerHTML = ''; return; }
    const activeNodeId = getNodeById(app.nodeId)?.id || '';
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="edit-app-form" data-id="${escapeHtml(app.id)}" class="modal-window">
          <div class="modal-head"><h2 class="modal-title">${escapeHtml(app.name)} — Settings</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
            <div class="form-grid">
              <div class="form-field"><label class="form-label" for="e-port">Port Number</label><input id="e-port" type="number" min="1" max="65535" class="form-input" value="${app.hostPort}" /></div>
              <div class="form-field"><label class="form-label" for="e-restart">Auto-Restart Policy</label><select id="e-restart" class="form-select">${['unless-stopped', 'always', 'on-failure', 'no'].map((p) => `<option value="${p}" ${app.restartPolicy === p ? 'selected' : ''}>${p}</option>`).join('')}</select></div>
              ${isMultiNode() ? `<div class="form-field"><label class="form-label" for="e-node">Cluster Node</label><select id="e-node" class="form-select">${(state.nodes || []).map((n) => `<option value="${escapeHtml(n.id)}" ${n.id === activeNodeId ? 'selected' : ''}>${escapeHtml(n.name)}${n.ip ? ` (${escapeHtml(n.ip)})` : ''}</option>`).join('')}</select></div>` : ''}
              <div class="form-field ${isMultiNode() ? '' : 'full'}"><label class="form-label" for="e-mem">Memory Limit (MB)</label><input id="e-mem" type="number" min="64" max="65536" class="form-input" value="${app.memoryLimitMb}" /></div>
            </div>
            <details class="advanced-details">
              <summary>Advanced: Edit docker-compose.yml</summary>
              <textarea id="e-yaml" class="form-textarea" style="min-height:190px">${escapeHtml(app.composeYaml || generateComposeYaml(app))}</textarea>
            </details>
          </div>
          <div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Save Settings</button></div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'logs') {
    const app = m.id ? state.installedApps.find((a) => a.id === m.id) : null;
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal-window">
          <div class="modal-head"><h2 class="modal-title">${escapeHtml(m.title || app?.name || 'Container')} Logs <span class="pill sky" style="margin-left:8px">${escapeHtml(m.source || 'managed')}</span></h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body"><pre class="mono" style="margin:0;padding:14px;border-radius:10px;background:var(--bg-inset);border:1px solid var(--border);font-size:12px;line-height:1.6;white-space:pre-wrap;max-height:380px;overflow-y:auto">${escapeHtml(m.logs || '')}</pre></div>
        </div>
      </div>`;
    return;
  }

  if (m.type === 'smart') {
    const d = state.disks.find((x) => x.id === m.id);
    if (!d) { root.innerHTML = ''; return; }
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <div class="modal-window">
          <div class="modal-head"><h2 class="modal-title">Drive Health — ${escapeHtml(d.slot)}</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body">
            <div style="display:flex;justify-content:space-between;margin-bottom:14px"><div><strong>${escapeHtml(d.name)}</strong><div class="mono card-meta">${escapeHtml(d.device)}</div></div><span class="pill ok">SMART ${escapeHtml(d.smart.status)}</span></div>
            <div class="vm-specs">
              <div class="spec-box"><div class="spec-label">Temperature</div><div class="spec-val">${d.smart.tempC}°C</div></div>
              <div class="spec-box"><div class="spec-label">Power-On Hours</div><div class="spec-val">${d.smart.powerOnHours.toLocaleString()} h</div></div>
              <div class="spec-box"><div class="spec-label">Bad Sectors</div><div class="spec-val">${d.smart.reallocatedSectors}</div></div>
            </div>
          </div>
        </div>
      </div>`;
    return;
  }

  if (m.type === 'switch-storage-mode') {
    const curMode = state.array.storageMode || 'parity';
    const curInfo = getStorageModeInfo(curMode);
    const nextInfo = getStorageModeInfo(m.mode);
    const mainDisks = state.disks.filter((d) => d.role === 'data' || d.role === 'parity');
    const dataDisks = mainDisks.filter((d) => d.role === 'data');
    const hasParity = mainDisks.some((d) => d.role === 'parity');
    const curStats = computePoolStats(curMode, mainDisks);
    const nextStats = computePoolStats(m.mode, mainDisks, { previewForNewPool: m.mode === 'parity' && !hasParity });
    const leavingParity = curMode === 'parity' && hasParity && m.mode !== 'parity';
    const enteringParity = m.mode === 'parity' && !hasParity;
    const requireStripeType = m.mode === 'stripe' && state.settings.safeMode !== false;

    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="switch-mode-form" data-mode="${escapeHtml(m.mode)}" class="modal-window" style="max-width:560px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Switch to ${escapeHtml(nextInfo.name)}</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
            <div class="merge-preview-box">
              <div style="font-size:12.5px;color:var(--text-secondary)"><strong>${escapeHtml(curInfo.name)}</strong> → <strong>${escapeHtml(nextInfo.name)}</strong></div>
              <div class="merge-preview-grid">
                <div class="spec-box"><div class="spec-label">Current Usable</div><div class="spec-val">${fmtGb(curStats.usableGb)}</div></div>
                <div class="spec-box"><div class="spec-label">New Usable</div><div class="spec-val" style="color:var(--sky-hover)">${fmtGb(nextStats.usableGb)}</div></div>
                <div class="spec-box"><div class="spec-label">Protection</div><div class="spec-val" style="font-size:11.5px">${escapeHtml(nextStats.protection)}</div></div>
              </div>
              <p class="merge-preview-tip">${escapeHtml(nextInfo.desc)}</p>
            </div>
            ${leavingParity ? `
              <label style="display:flex;gap:9px;align-items:flex-start;font-size:13px;cursor:pointer">
                <input id="sw-convert-parity" type="checkbox" checked style="margin-top:3px" />
                <span>Convert existing <strong>Parity drive</strong> into a regular Data drive (adds its full capacity and resets its parity placeholder usage to 0 GB).</span>
              </label>` : ''}
            ${enteringParity ? `
              <div class="form-field">
                <label class="form-label" for="sw-parity-disk">Select Drive for Parity Protection</label>
                <select id="sw-parity-disk" class="form-select">
                  ${[...dataDisks].sort((a, b) => (b.totalGb || 0) - (a.totalGb || 0)).map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.slot)} — ${escapeHtml(d.name)} (${fmtGb(d.totalGb)})</option>`).join('')}
                </select>
              </div>` : ''}
            ${requireStripeType ? `
              <div class="form-field">
                <label class="form-label" for="sw-type-confirm">Safe Mode: RAID 0 Stripe has no failure protection. Type <span class="mono">STRIPE</span> to confirm</label>
                <input id="sw-type-confirm" class="form-input mono" autocomplete="off" placeholder="STRIPE" />
                ${m.typedError ? `<span class="field-error">${escapeHtml(m.typedError)}</span>` : ''}
              </div>` : ''}
            <div style="font-size:12px;color:var(--text-muted)">Virtual layout only — your server’s real drives and existing filesystems are never formatted or changed. A recovery point is saved automatically first.</div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn" data-action="close-modal">Cancel</button>
            <button type="submit" class="btn ${m.mode === 'stripe' ? 'btn-danger' : 'btn-primary'}">Switch to ${escapeHtml(nextInfo.shortName)}</button>
          </div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'merge-drives') {
    const usedInPool = new Map();
    for (const p of (state.mergePools || [])) {
      for (const did of (p.diskIds || [])) usedInPool.set(did, p.name);
    }
    const availableCount = state.disks.filter((d) => !usedInPool.has(d.id)).length;
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="merge-drives-form" class="modal-window" style="max-width:600px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Merge Drives into a Pool</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
            <div class="form-grid">
              <div class="form-field">
                <label class="form-label" for="mp-name">Pool Name</label>
                <input id="mp-name" class="form-input" placeholder="e.g. Fast Media Pool" required minlength="2" maxlength="40" />
              </div>
              <div class="form-field">
                <label class="form-label" for="mp-mode">Merge Strategy</label>
                <select id="mp-mode" class="form-select">
                  <option value="mergerfs">MergerFS Union (100% Space)</option>
                  <option value="mirror">RAID 1 Mirror (Protected)</option>
                  <option value="jbod">JBOD Span (Combined)</option>
                  <option value="parity">Parity Pool (1-Drive Protection)</option>
                  <option value="stripe">RAID 0 Stripe (Max Speed)</option>
                </select>
              </div>
              <div id="mp-policy-wrap" class="form-field full">
                <label class="form-label" for="mp-policy">MergerFS File Placement Policy</label>
                <select id="mp-policy" class="form-select">
                  ${Object.entries(MERGE_POLICY_LABELS).map(([k, lbl]) => `<option value="${k}">${escapeHtml(lbl)}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="form-field">
              <span class="form-label">Select 2+ Drives to Combine (${availableCount} available)</span>
              <div class="disk-check-list">
                ${state.disks.map((d) => {
                  const poolName = usedInPool.get(d.id);
                  return `
                    <label class="disk-check-item ${poolName ? 'disabled' : ''}">
                      <input type="checkbox" name="mp-disk" value="${escapeHtml(d.id)}" ${poolName ? 'disabled' : ''} />
                      <div class="disk-check-info">
                        <div style="font-size:13px;font-weight:600">${escapeHtml(d.slot)} — ${escapeHtml(d.name)}</div>
                        <div class="mono" style="font-size:11px;color:var(--text-muted)">${escapeHtml(d.device)} · ${escapeHtml(d.role)} · ${escapeHtml(d.filesystem.toUpperCase())}</div>
                      </div>
                      <span class="pill ${poolName ? 'sky' : ''}">${poolName ? `In ${escapeHtml(poolName)}` : fmtGb(d.totalGb)}</span>
                    </label>`;
                }).join('')}
              </div>
            </div>
            <div id="merge-preview-box" class="merge-preview-box"></div>
            <div style="font-size:12px;color:var(--text-muted)">Virtual layout only — your server’s real drives and existing filesystems are never formatted or changed.</div>
            <div id="mp-error" class="field-error"></div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn" data-action="close-modal">Cancel</button>
            <button id="mp-submit-btn" type="submit" class="btn btn-primary" disabled>Create Merged Pool</button>
          </div>
        </form>
      </div>`;
    updateMergePreview();
    return;
  }

  if (m.type === 'add-disk') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="add-disk-form" class="modal-window">
          <div class="modal-head"><h2 class="modal-title">Add Disk / Pool Drive</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:12px"><div class="form-grid">
            <div class="form-field"><label class="form-label" for="d-slot">Slot Label</label><input id="d-slot" class="form-input" value="Disk ${state.disks.filter((d) => d.role === 'data').length + 1}" required /></div>
            <div class="form-field"><label class="form-label" for="d-role">Role</label><select id="d-role" class="form-select"><option value="data">Main Storage Pool</option><option value="parity">Parity Drive (Failure Protection)</option><option value="cache">Fast Cache SSD</option><option value="pool">Extra / Merged Pool Drive</option></select></div>
            <div class="form-field"><label class="form-label" for="d-name">Model</label><input id="d-name" class="form-input" value="WD Red Plus 8TB" required /></div>
            <div class="form-field"><label class="form-label" for="d-dev">Device Path</label><input id="d-dev" class="form-input" value="/dev/sde" required /></div>
            <div class="form-field"><label class="form-label" for="d-fs">Filesystem</label><select id="d-fs" class="form-select"><option value="xfs">XFS (Recommended)</option><option value="btrfs">Btrfs</option><option value="zfs">ZFS</option><option value="ext4">ext4</option></select></div>
            <div class="form-field"><label class="form-label" for="d-size">Capacity (GB)</label><input id="d-size" type="number" class="form-input" value="8000" required /></div>
          </div><div style="font-size:12px;color:var(--text-muted)">Virtual layout only — your server’s real drives and existing filesystems are never formatted or changed.</div></div>
          <div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Assign Drive</button></div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'add-share') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="add-share-form" class="modal-window">
          <div class="modal-head"><h2 class="modal-title">Create Shared Folder</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body"><div class="form-grid">
            <div class="form-field"><label class="form-label" for="sh-name">Folder Name</label><input id="sh-name" class="form-input" placeholder="projects" required /></div>
            <div class="form-field"><label class="form-label" for="sh-cache">Speed / Cache Mode</label><select id="sh-cache" class="form-select">${Object.entries(CACHE_LABELS).map(([k, lbl]) => `<option value="${k}">${escapeHtml(lbl)}</option>`).join('')}</select></div>
            <div class="form-field full"><label class="form-label" for="sh-comment">Description</label><input id="sh-comment" class="form-input" placeholder="Family photos, backups, or work files" /></div>
            <div class="form-field"><label class="form-label" for="sh-sec">Access Level</label><select id="sh-sec" class="form-select"><option value="secure">Secure (Recommended)</option><option value="private">Private</option><option value="public">Public on LAN</option></select></div>
            <div class="form-field" style="justify-content:center;gap:10px">
              <label style="display:flex;gap:8px;align-items:center"><input id="sh-smb" type="checkbox" checked /> Windows &amp; Mac (SMB)</label>
              <label style="display:flex;gap:8px;align-items:center"><input id="sh-nfs" type="checkbox" /> Linux (NFS)</label>
            </div>
          </div></div>
          <div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Create Folder</button></div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'add-vm') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="add-vm-form" class="modal-window">
          <div class="modal-head"><h2 class="modal-title">Create Virtual Machine</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body"><div class="form-grid">
            <div class="form-field"><label class="form-label" for="vm-name">Name</label><input id="vm-name" class="form-input" placeholder="Debian Lab" required /></div>
            <div class="form-field"><label class="form-label" for="vm-os">Operating System</label><input id="vm-os" class="form-input" value="Debian 12 Linux" /></div>
            <div class="form-field"><label class="form-label" for="vm-vcpu">vCPUs</label><input id="vm-vcpu" type="number" min="1" max="64" class="form-input" value="2" /></div>
            <div class="form-field"><label class="form-label" for="vm-ram">Memory (MB)</label><input id="vm-ram" type="number" min="512" class="form-input" value="4096" /></div>
            <div class="form-field"><label class="form-label" for="vm-disk">Disk Size (GB)</label><input id="vm-disk" type="number" min="10" class="form-input" value="64" /></div>
            <div class="form-field"><label class="form-label" for="vm-pass">Hardware Passthrough</label><input id="vm-pass" class="form-input" value="None" /></div>
          </div></div>
          <div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Create VM</button></div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'add-user') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="add-user-form" class="modal-window">
          <div class="modal-head"><h2 class="modal-title">Add Shared Folder User</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body"><div class="form-grid">
            <div class="form-field"><label class="form-label" for="u-name">Username</label><input id="u-name" class="form-input" placeholder="alex" required /></div>
            <div class="form-field"><label class="form-label" for="u-role">Role</label><select id="u-role" class="form-select"><option value="member">Member (Standard)</option><option value="service">Service Account</option><option value="administrator">Administrator</option></select></div>
          </div></div>
          <div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Add User</button></div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'add-job') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="add-job-form" class="modal-window">
          <div class="modal-head"><h2 class="modal-title">Add Scheduled Task</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body"><div class="form-grid">
            <div class="form-field"><label class="form-label" for="j-name">Task Name</label><input id="j-name" class="form-input" placeholder="Nightly Mover" required /></div>
            <div class="form-field"><label class="form-label" for="j-preset">When to Run</label><select id="j-preset" class="form-select">${CRON_PRESETS.map((p) => `<option value="${p.value}">${escapeHtml(p.label)}</option>`).join('')}</select></div>
            <div class="form-field full"><label class="form-label" for="j-sched">Cron Expression</label><input id="j-sched" class="form-input mono" value="0 3 * * *" required /></div>
            <div class="form-field full"><label class="form-label" for="j-cmd">Command</label><input id="j-cmd" class="form-input mono" value="homelab mover start" required /></div>
          </div></div>
          <div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Save Schedule</button></div>
        </form>
      </div>`;
    return;
  }

  if (m.type === 'add-node') {
    root.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-bg">
        <form id="add-node-form" class="modal-window" style="max-width:520px" role="dialog" aria-modal="true">
          <div class="modal-head"><h2 class="modal-title">Add Cluster Node</h2><button type="button" class="icon-btn" data-action="close-modal">${navIcon('close', 17)}</button></div>
          <div class="modal-body"><div class="form-grid">
            <div class="form-field"><label class="form-label" for="n-name">Node Label</label><input id="n-name" class="form-input" placeholder="Compute Node" required maxlength="48" /></div>
            <div class="form-field"><label class="form-label" for="n-host">Hostname</label><input id="n-host" class="form-input mono" placeholder="compute" maxlength="48" /></div>
            <div class="form-field full"><label class="form-label" for="n-subtitle">Hardware / Subtitle</label><input id="n-subtitle" class="form-input" placeholder="Intel N100 • 16GB RAM" maxlength="80" /></div>
            <div class="form-field"><label class="form-label" for="n-role">Role</label><input id="n-role" class="form-input" placeholder="Containers &amp; Automation" maxlength="64" /></div>
            <div class="form-field"><label class="form-label" for="n-ip">Local IP Address</label><input id="n-ip" class="form-input mono" placeholder="192.168.1.11" maxlength="45" /></div>
            <div class="form-field"><label class="form-label" for="n-health">Health URL (optional)</label><input id="n-health" class="form-input mono" placeholder="http://192.168.1.11:8080/health" maxlength="300" /></div>
            <div class="form-field"><label class="form-label" for="n-status">Status</label><select id="n-status" class="form-select"><option value="online">Online</option><option value="offline">Offline</option></select></div>
            <div class="form-field"><label class="form-label" for="n-agent-url">Agent URL (optional)</label><input id="n-agent-url" class="form-input mono" placeholder="http://192.168.1.11:8091" maxlength="300" /></div>
            <div class="form-field"><label class="form-label" for="n-agent-token">Agent Token (optional)</label><input id="n-agent-token" type="password" class="form-input mono" placeholder="Bearer token" maxlength="256" /></div>
          </div></div>
          <div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Add Node</button></div>
        </form>
      </div>`;
    return;
  }
}
