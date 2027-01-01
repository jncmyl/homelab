import { BACKDROPS, COMPOSE_RO_SNIPPET } from '../backdrops.js';
import { fmtTime } from '../formatters.js';
import { AVATARS, avatarHtml, BRAND_BADGES, escapeHtml, homelabLogoSvg, navIcon } from '../icons.js';

export function settingsViewHtml({ state, installCommand, isMultiNode, exportClientConfigJson }) {
  const s = state.settings;
  const cmd = installCommand();
  const safe = s.safeMode !== false;
  const tab = state.settingsTab || 'general';
  const cardAlpha = Number(s.cardOpacity ?? 0.12);
  const highContrast = Boolean(s.highContrast);

  const generalHtml = `
    <section class="card" style="border-color:rgba(16,185,129,0.28)">
      <div class="card-head">
        <div><h2 class="card-title">Beginner Safe Mode</h2><span class="card-meta">Recommended for everyday use — prevents accidental drive, share, or service removal.</span></div>
        <label class="switch"><input type="checkbox" id="s-safe-mode" ${safe ? 'checked' : ''} /><span class="switch-slider"></span></label>
      </div>
      <div style="font-size:12.5px;color:var(--text-secondary);line-height:1.55">
        When ON: protects your Parity drive, minimum RAID 1 Mirror drives, custom merged pool members, and <span class="mono">appdata</span> share, locks core services (<span class="mono">SSH, SMART, Docker</span>), saves automatic recovery points before removals or mode switches, blocks risky Docker host-takeover settings, and locks System Root (<span class="mono">/</span>) access. Disabling Safe Mode requires admin password confirmation on self-hosted Linux installs.
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h2 class="card-title">HomeLab Badge &amp; Profile Avatar</h2><span class="card-meta">Customize your sidebar emblem and topbar profile avatar.</span></div>
      ${(() => {
        const badgeCats = ['All', ...new Set(BRAND_BADGES.map((b) => b.category))];
        const curBadgeCat = badgeCats.includes(state.badgeCat) ? state.badgeCat : 'All';
        const shownBadges = curBadgeCat === 'All' ? BRAND_BADGES : BRAND_BADGES.filter((b) => b.category === curBadgeCat);
        const curBadgeId = s.brandBadge || 'dragon';
        const curAvatarId = s.avatar || 'cyber-owl';
        const customAvs = Array.isArray(s.customAvatars) ? s.customAvatars : [];
        const allAvs = [...AVATARS, ...customAvs];
        const avCats = ['All', ...new Set(allAvs.map((a) => a.category))];
        const curAvCat = avCats.includes(state.avatarCat) ? state.avatarCat : 'All';
        const shownAvatars = curAvCat === 'All' ? allAvs : allAvs.filter((a) => a.category === curAvCat);
        return `
          <div style="margin-bottom:14px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">
              <span class="form-label" style="margin:0">HomeLab Badge</span>
              <div class="tabs-bar">${badgeCats.map((c) => `<button type="button" class="tab-btn ${curBadgeCat === c ? 'active' : ''}" style="padding:3px 8px;font-size:11px" data-action="badge-cat" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>
            </div>
            <div class="identity-grid">
              ${shownBadges.map((b) => `
                <button type="button" class="identity-card ${curBadgeId === b.id ? 'active' : ''}" data-action="set-brand-badge" data-id="${escapeHtml(b.id)}">
                  ${homelabLogoSvg(34, b.id)}
                  <span>${escapeHtml(b.name)}</span>
                  <span class="identity-cat">${escapeHtml(b.category)}</span>
                </button>`).join('')}
            </div>
          </div>
          <div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span class="form-label" style="margin:0">Profile Avatar</span>
                <button type="button" class="btn btn-sm" style="height:24px;padding:0 8px;font-size:11px" data-action="upload-custom-avatar">${navIcon('upload', 11)} Upload</button>
                <button type="button" class="btn btn-sm" style="height:24px;padding:0 8px;font-size:11px" data-action="add-avatar-url">${navIcon('link', 11)} Add URL</button>
                <input id="custom-avatar-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none" />
              </div>
              <div class="tabs-bar">${avCats.map((c) => `<button type="button" class="tab-btn ${curAvCat === c ? 'active' : ''}" style="padding:3px 8px;font-size:11px" data-action="avatar-cat" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>
            </div>
            <div class="identity-grid">
              ${shownAvatars.map((av) => `
                <div class="identity-card ${curAvatarId === av.id ? 'active' : ''}" style="position:relative">
                  ${av.category === 'Custom' ? `<button type="button" class="icon-btn-flat" style="position:absolute;top:4px;right:4px;padding:2px;color:var(--text-muted)" data-action="delete-custom-asset" data-kind="avatar" data-id="${escapeHtml(av.id)}" title="Remove custom avatar">×</button>` : ''}
                  <button type="button" style="background:transparent;border:none;color:inherit;display:flex;flex-direction:column;align-items:center;gap:6px;width:100%" data-action="set-avatar" data-id="${escapeHtml(av.id)}">
                    ${avatarHtml(av.id, 38, customAvs)}
                    <span>${escapeHtml(av.name)}</span>
                    <span class="identity-cat">${escapeHtml(av.category)}</span>
                  </button>
                </div>`).join('')}
            </div>
          </div>`;
      })()}
    </section>

    <section class="card">
      <div class="card-head">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <h2 class="card-title">Backgrounds, Glass &amp; Readability</h2>
          <button type="button" class="btn btn-sm" style="height:24px;padding:0 8px;font-size:11px" data-action="upload-custom-backdrop">${navIcon('upload', 11)} Upload</button>
          <button type="button" class="btn btn-sm" style="height:24px;padding:0 8px;font-size:11px" data-action="add-backdrop-url">${navIcon('link', 11)} Add URL</button>
          <input id="custom-backdrop-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none" />
        </div>
        ${(() => {
          const allWps = [...BACKDROPS, ...(Array.isArray(s.customBackdrops) ? s.customBackdrops : [])];
          const wpCats = ['All', ...new Set(allWps.map((b) => b.category))];
          const curWpCat = wpCats.includes(state.backdropCat) ? state.backdropCat : 'All';
          return `<div class="tabs-bar">${wpCats.map((c) => `<button type="button" class="tab-btn ${curWpCat === c ? 'active' : ''}" style="padding:3px 8px;font-size:11px" data-action="backdrop-cat" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>`;
        })()}
      </div>
      <p class="card-meta" style="margin:0 0 10px">Added URLs are downloaded &amp; verified server-side so they load offline with strict CSP protection.</p>
      <div class="wallpaper-grid" style="margin-bottom:14px">
        ${[...BACKDROPS, ...(Array.isArray(s.customBackdrops) ? s.customBackdrops : [])]
          .filter((wp) => (state.backdropCat || 'All') === 'All' || wp.category === state.backdropCat)
          .map((wp) => `
          <div class="wp-card ${s.backdrop === wp.id ? 'active' : ''}" style="position:relative">
            ${wp.category === 'Custom' ? `<button type="button" class="icon-btn-flat" style="position:absolute;top:4px;right:4px;z-index:2;padding:2px 5px;background:rgba(0,0,0,0.65);border-radius:999px;color:#fff" data-action="delete-custom-asset" data-kind="backdrop" data-id="${escapeHtml(wp.id)}" title="Remove custom background">×</button>` : ''}
            <button type="button" style="background:transparent;border:none;color:inherit;width:100%;padding:0;text-align:left" data-action="set-backdrop" data-id="${escapeHtml(wp.id)}">
              <div class="wp-preview" style="${wp.url ? `background-image:url('${escapeHtml(wp.url)}')` : wp.gradient ? `background:${wp.gradient}` : 'background:linear-gradient(135deg,#080B10,#151C26)'}"></div>
              <div class="wp-name">${escapeHtml(wp.name)}</div>
            </button>
          </div>`).join('')}
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <span class="form-label" style="margin:0;margin-right:4px">Glass Presets</span>
        <button type="button" class="btn btn-sm ${!highContrast && cardAlpha <= 0.14 ? 'btn-primary' : ''}" data-action="glass-preset" data-preset="ultra">Ultra-Clear</button>
        <button type="button" class="btn btn-sm ${!highContrast && cardAlpha > 0.14 && cardAlpha <= 0.42 ? 'btn-primary' : ''}" data-action="glass-preset" data-preset="balanced">Balanced Glass</button>
        <button type="button" class="btn btn-sm ${highContrast || cardAlpha > 0.42 ? 'btn-primary' : ''}" data-action="glass-preset" data-preset="contrast">High Contrast</button>
      </div>
      <div class="form-grid">
        <div class="form-field"><label class="form-label" for="s-opacity">Backdrop Visibility (<span id="s-opacity-pct">${Math.round((s.backdropOpacity ?? 0.90) * 100)}</span>%)</label><input id="s-opacity" type="range" min="0.05" max="1.00" step="0.05" value="${s.backdropOpacity ?? 0.90}" /></div>
        <div class="form-field"><label class="form-label" for="s-card-opacity">Card Glass Opacity (<span id="s-card-opacity-pct">${Math.round(cardAlpha * 100)}</span>%)</label><input id="s-card-opacity" type="range" min="0.08" max="0.85" step="0.02" value="${cardAlpha}" /></div>
        <div class="form-field" style="justify-content:center">
          <label style="display:flex;align-items:center;justify-content:space-between;gap:10px;cursor:pointer">
            <span class="form-label" style="margin:0">High Contrast Text &amp; Blur</span>
            <label class="switch"><input type="checkbox" id="s-high-contrast" ${highContrast ? 'checked' : ''} /><span class="switch-slider"></span></label>
          </label>
        </div>
        <div class="form-field"><label class="form-label" for="s-hostname">Hostname</label><div style="display:flex;gap:8px"><input id="s-hostname" class="form-input" value="${escapeHtml(s.hostname)}" /><button type="button" class="btn btn-sm" data-action="save-hostname">Save</button></div></div>
        <div class="form-field"><label class="form-label" for="s-clock">Clock Format</label><select id="s-clock" class="form-select"><option value="24h" ${s.clockFormat === '24h' ? 'selected' : ''}>24-hour</option><option value="12h" ${s.clockFormat === '12h' ? 'selected' : ''}>12-hour</option></select></div>
        <div class="form-field"><label class="form-label" for="s-search">Web Search Engine</label><select id="s-search" class="form-select">${['google', 'duckduckgo', 'brave', 'bing'].map((e) => `<option value="${e}" ${s.searchEngine === e ? 'selected' : ''}>${e[0].toUpperCase() + e.slice(1)}</option>`).join('')}</select></div>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h2 class="card-title">Account &amp; Password Security</h2></div>
      ${state.auth.authRequired
        ? `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:8px">
            <span>Signed in as <strong>${escapeHtml(state.auth.username || 'admin')}</strong> (local server account)</span>
            <button type="button" class="btn btn-sm" data-action="auth-logout">Lock / Sign Out</button>
          </div>
          <form id="change-pw-form" class="form-grid">
            <div class="form-field"><label class="form-label" for="cp-old">Current Password</label><input id="cp-old" type="password" class="form-input" required /></div>
            <div class="form-field"><label class="form-label" for="cp-new">New Password (8+ chars)</label><input id="cp-new" type="password" class="form-input" minlength="8" required /></div>
            <div class="form-field full"><button type="submit" class="btn btn-primary btn-sm" style="width:fit-content">Update Password</button></div>
          </form>`
        : `
          <div class="helper-banner" style="margin:0">
            ${navIcon('shield', 16)}
            <div><strong>Open Preview Mode:</strong> No login is required on this hosted preview. When you install HomeLab on your own Linux server using the <span class="mono">curl</span> command, it automatically enables a <strong>first-run local admin username &amp; password screen</strong>.</div>
          </div>`}
    </section>`;

  const updatesHtml = (() => {
    const upd = state.updates;
    const curVer = upd?.currentVersion || state.hostInfo.version || '1.6.0';
    const latestVer = upd?.latestVersion || curVer;
    const origin = state.hostInfo.installOrigin || window.location.origin;
    const cmdLocal = upd?.updateCommand || 'sudo homelab-update';
    const cmdCurl = upd?.curlUpdateCommand || `curl -fsSL ${origin}/update.sh | sudo bash`;
    const cmdAuto = upd?.autoUpdateCommand || 'sudo homelab-update --enable-auto';
    const cmdRollback = upd?.rollbackCommand || 'sudo homelab-update --rollback';
    const statusPill = upd?.offline
      ? `<span class="pill warn">Offline</span>`
      : upd?.updateAvailable
        ? `<span class="pill sky">Update v${escapeHtml(latestVer)} Available</span>`
        : `<span class="pill ok">Up to Date</span>`;
    const cmdRow = (label, value) => `
      <div class="form-field">
        <span class="form-label">${label}</span>
        <div class="code-box"><code>${escapeHtml(value)}</code><button type="button" class="btn btn-sm" data-action="copy-cmd" data-cmd="${escapeHtml(value)}">${navIcon('copy', 13)} Copy</button></div>
      </div>`;
    return `
      <section class="card" style="border-color:${upd?.updateAvailable ? 'rgba(14,165,233,0.45)' : 'var(--border)'}">
        <div class="card-head">
          <div>
            <h2 class="card-title">Software Updates <span class="mono" style="font-weight:500;font-size:12px;color:var(--text-muted);margin-left:6px">v${escapeHtml(curVer)}</span></h2>
            <span class="card-meta">SHA-256 verified updates with atomic swap &amp; automatic rollback on failed health checks.</span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            ${statusPill}
            <button type="button" class="btn btn-primary btn-sm" data-action="check-updates" ${state.checkingUpdates ? 'disabled' : ''}>${navIcon('refresh', 13)} ${state.checkingUpdates ? 'Checking...' : 'Check for Updates'}</button>
          </div>
        </div>
        ${upd?.releaseNotes || upd?.sha256 ? `
          <div class="spec-box" style="margin-bottom:14px">
            ${upd?.releaseNotes ? `<div style="font-size:12.5px;color:var(--text-secondary);line-height:1.5">${escapeHtml(upd.releaseNotes)}</div>` : ''}
            ${upd?.sha256 ? `<div class="mono card-meta" style="margin-top:6px">SHA-256: ${escapeHtml(String(upd.sha256).slice(0, 16))}…${upd?.publishedAt ? ` · ${fmtTime(upd.publishedAt)}` : ''}</div>` : ''}
          </div>` : ''}
        ${cmdRow('Update Installed Linux Server', cmdLocal)}
        <details class="advanced-details" style="margin-top:12px">
          <summary>Advanced CLI Update Options (curl, auto-update, rollback)</summary>
          <div style="display:flex;flex-direction:column;gap:10px;margin-top:10px">
            ${cmdRow('One-Line Remote Update (curl)', cmdCurl)}
            ${cmdRow('Enable Automatic Daily Updates (04:00)', cmdAuto)}
            ${cmdRow('Roll Back to Previous Version', cmdRollback)}
          </div>
        </details>
      </section>

      <section class="card" style="border-color:rgba(14,165,233,0.3)">
        <div class="card-head">
          <div><h2 class="card-title">One-Line Linux Installer</h2><span class="card-meta">Standalone systemd service with local admin login enabled automatically.</span></div>
          <a class="btn btn-sm" href="/releases/homelab.tar.gz">${navIcon('download', 13)} Download Tarball</a>
        </div>
        <div class="code-box"><code id="install-cmd-text">${escapeHtml(cmd)}</code><button type="button" class="btn btn-primary btn-sm" data-action="copy-install-cmd">${navIcon('copy', 13)} Copy</button></div>
        <details class="advanced-details" style="margin-top:12px">
          <summary>Docker Compose (Read-Only <code>:ro</code> Auto-Discovery)</summary>
          <p style="margin:6px 0 8px;font-size:12px;color:var(--text-secondary)">Mount <code>/var/run/docker.sock:ro</code> so HomeLab discovers running containers without write access to Docker.</p>
          <div style="position:relative">
            <pre class="mono" style="margin:0;padding:12px;border-radius:10px;background:var(--bg-inset);border:1px solid var(--border);font-size:11.5px;line-height:1.5;overflow-x:auto">${escapeHtml(COMPOSE_RO_SNIPPET)}</pre>
            <button type="button" class="btn btn-sm" style="margin-top:8px" data-action="copy-compose-snippet">${navIcon('copy', 12)} Copy Compose YAML</button>
          </div>
        </details>
      </section>`;
  })();

  const advancedHtml = `
    <section class="card">
      <div class="card-head">
        <div><h2 class="card-title">Recovery Points (Undo Changes)</h2><span class="card-meta">Restore your layout, apps, drives, and shares anytime in one click.</span></div>
        <button type="button" class="btn btn-primary btn-sm" data-action="save-snapshot">Save Recovery Point</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px">
        ${state.snapshots.length === 0
          ? '<div class="empty-box" style="padding:18px">No recovery points yet. Click "Save Recovery Point" or one is created automatically before deleting items.</div>'
          : state.snapshots.map((sn) => `
            <div class="snap-row">
              <div>
                <strong style="font-size:13px">${escapeHtml(sn.label)}</strong>
                <div class="mono card-meta">${fmtTime(sn.createdAt)} · ${sn.appsCount} apps · ${sn.disksCount} disks · ${sn.sharesCount} shares</div>
              </div>
              <button type="button" class="btn btn-sm" data-action="restore-snapshot" data-id="${escapeHtml(sn.id)}" data-label="${escapeHtml(sn.label)}">${navIcon('refresh', 13)} Restore</button>
            </div>`).join('')}
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Cluster Nodes &amp; Display (${(state.nodes || []).length})</h2>
          <span class="card-meta">Configure command center title, node strip visibility, and multi-node live agent probes.</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${(state.nodes || []).some((n) => Boolean(n.healthUrl || (n.agentUrl && n.hasAgentToken))) ? `<button type="button" class="btn btn-sm" data-action="probe-nodes">${navIcon('refresh', 12)} Check Health</button>` : ''}
          ${isMultiNode() ? `<button type="button" class="btn btn-sm" data-action="single-node-mode">Single-Node View</button>` : ''}
          <button type="button" class="btn btn-primary btn-sm" data-action="open-add-node">${navIcon('plus', 12)} Add Node</button>
        </div>
      </div>
      <div class="form-grid" style="margin-bottom:14px">
        <div class="form-field full">
          <label class="form-label" for="s-title">Command Center Title</label>
          <div style="display:flex;gap:8px">
            <input id="s-title" class="form-input" maxlength="80" value="${escapeHtml(s.title || 'Homelab Command Center')}" />
            <button type="button" class="btn btn-sm" data-action="save-title">Save</button>
          </div>
        </div>
        <div class="form-field">
          <label class="form-label" for="s-node-strip">Cluster Nodes Strip</label>
          <select id="s-node-strip" class="form-select">
            <option value="auto" ${(s.showNodeStrip || 'auto') === 'auto' ? 'selected' : ''}>Auto (show when 2+ nodes)</option>
            <option value="always" ${s.showNodeStrip === 'always' ? 'selected' : ''}>Always show</option>
            <option value="never" ${s.showNodeStrip === 'never' ? 'selected' : ''}>Always hide</option>
          </select>
        </div>
        <div class="form-field">
          <label class="form-label" for="s-node-badges">Tile Node Badges</label>
          <select id="s-node-badges" class="form-select">
            <option value="auto" ${(s.showNodeBadges || 'auto') === 'auto' ? 'selected' : ''}>Auto (show when 2+ nodes)</option>
            <option value="always" ${s.showNodeBadges === 'always' ? 'selected' : ''}>Always show</option>
            <option value="never" ${s.showNodeBadges === 'never' ? 'selected' : ''}>Always hide</option>
          </select>
        </div>
      </div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>Node</th><th>Hardware / Role</th><th>Address</th><th>Status</th><th style="text-align:right">Actions</th></tr></thead>
        <tbody>${(state.nodes || []).map((n) => {
          const online = n.status !== 'offline';
          const locked = n.isLocal && state.settings.safeMode !== false;
          return `
            <tr>
              <td><strong style="font-size:12.5px">${escapeHtml(n.name)}</strong>${n.isLocal ? ' <span class="pill sky" style="margin-left:4px">Local</span>' : ''}<div class="mono" style="font-size:10.5px;color:var(--text-muted)">${escapeHtml(n.hostname)}.local</div></td>
              <td style="font-size:12px;color:var(--text-secondary)">
                <div>${escapeHtml(n.subtitle || n.hardware || 'Linux Host')}</div>
                ${n.role ? `<div style="font-size:11px;color:var(--text-muted)">${escapeHtml(n.role)}</div>` : ''}
              </td>
              <td class="mono" style="font-size:11.5px">
                <div>${escapeHtml(n.ip || 'DHCP')}</div>
                ${n.agentUrl && n.hasAgentToken ? `<span class="pill ok" style="font-size:10px;padding:1px 6px;margin-top:3px" title="${escapeHtml(n.agentUrl)}">Agent Live</span>` : n.healthUrl ? `<span class="pill sky" style="font-size:10px;padding:1px 6px;margin-top:3px" title="${escapeHtml(n.healthUrl)}">Health URL</span>` : ''}
              </td>
              <td><span class="pill ${online ? 'ok' : ''}"><span class="dot ${online ? 'running' : 'stopped'}"></span>${online ? 'online' : 'offline'}</span></td>
              <td style="text-align:right"><div style="display:inline-flex;gap:6px">
                <button type="button" class="btn btn-sm" data-action="toggle-node-status" data-id="${escapeHtml(n.id)}" data-status="${online ? 'offline' : 'online'}">${online ? 'Set Offline' : 'Set Online'}</button>
                ${(state.nodes || []).length > 1 && !locked ? `<button type="button" class="btn btn-danger btn-sm" data-action="delete-node" data-id="${escapeHtml(n.id)}" data-name="${escapeHtml(n.name)}">Remove</button>` : locked ? `<span class="pill ok" title="Protected by Safe Mode">${navIcon('shield', 11)} Local</span>` : ''}
              </div></td>
            </tr>`;
        }).join('')}</tbody>
      </table></div>
      <details class="advanced-details" style="margin-top:14px">
        <summary>Multi-Node Read-Only Agent Setup (<code>--agent</code>)</summary>
        <p style="margin:6px 0 8px;font-size:12px;color:var(--text-secondary)">Run HomeLab in lightweight read-only agent mode on another LAN or Tailscale machine to pull live CPU, RAM, Disk, and container counts.</p>
        <div class="code-box"><code>node /opt/homelab/server.js --agent</code><button type="button" class="btn btn-sm" data-action="copy-cmd" data-cmd="node /opt/homelab/server.js --agent">${navIcon('copy', 12)} Copy</button></div>
        <div class="card-meta" style="margin-top:6px">Default port <span class="mono">8091</span>. Copy the printed Bearer token and enter the URL (e.g. <span class="mono">http://192.168.1.11:8091</span>) when clicking <strong>Add Node</strong>.</div>
      </details>
    </section>

    <section class="card">
      <div class="card-head">
        <div><h2 class="card-title">Backup &amp; Declarative Config</h2><span class="card-meta">Export full server backups or edit portable JSON configuration.</span></div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <a class="btn btn-primary btn-sm" href="/api/backup/export">${navIcon('download', 13)} Export JSON Backup</a>
        <button type="button" class="btn btn-sm" data-action="import-backup-trigger">${navIcon('upload', 13)} Restore from JSON</button>
        ${state.hostInfo?.hasDemoData && !state.hostInfo?.isCloudPreview ? `<button type="button" class="btn btn-danger btn-sm" data-action="clear-demo-data">Clear Demo Sample Data</button>` : ''}
        <input id="import-backup-input" type="file" accept=".json,application/json" style="display:none" />
      </div>
      <details class="advanced-details" style="margin-top:14px">
        <summary>Dashboard JSON Config (<code>dashboard.config.json</code>)</summary>
        <p style="margin:6px 0 8px;font-size:12px;color:var(--text-secondary)">Portable declarative config for title, category order, <code>hiddenContainers</code>, nodes, and app overrides (agent tokens are never exported).</p>
        <textarea id="dashboard-config-json" class="form-textarea mono" style="min-height:220px">${escapeHtml(exportClientConfigJson())}</textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
          <button type="button" class="btn btn-primary btn-sm" data-action="apply-dashboard-config">Apply JSON Config</button>
          <button type="button" class="btn btn-sm" data-action="copy-dashboard-config">${navIcon('copy', 12)} Copy JSON</button>
          <a class="btn btn-sm" href="/api/config" download="dashboard.config.json">${navIcon('download', 12)} Download JSON</a>
        </div>
      </details>
    </section>`;

  return `
    <div class="page-header">
      <div><h1 class="page-title">Settings &amp; Safety</h1><p class="page-sub">Safe Mode, appearance, glass readability, updates, and server backups.</p></div>
      <div class="tabs-bar">
        <button type="button" class="tab-btn ${tab === 'general' ? 'active' : ''}" data-action="settings-tab" data-tab="general">General &amp; Appearance</button>
        <button type="button" class="tab-btn ${tab === 'updates' ? 'active' : ''}" data-action="settings-tab" data-tab="updates">Updates &amp; Install</button>
        <button type="button" class="tab-btn ${tab === 'advanced' ? 'active' : ''}" data-action="settings-tab" data-tab="advanced">Nodes &amp; Backup</button>
      </div>
    </div>
    ${tab === 'updates' ? updatesHtml : tab === 'advanced' ? advancedHtml : generalHtml}
  `;
}
