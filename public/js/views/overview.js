import { CATEGORY_ORDER } from '../backdrops.js';
import { fmtBytes, getStorageModeInfo, ringColor } from '../formatters.js';
import { escapeHtml, navIcon } from '../icons.js';

export function hostDockerCardHtml(c, appIconHtml) {
  const status = c.state === 'running' ? 'running' : 'stopped';
  const portLabel = c.ports?.length ? `:${c.ports[0].publicPort || c.ports[0].privatePort}` : '';
  return `
    <div class="app-tile">
      <div class="app-tile-top">
        ${appIconHtml('container', '#0EA5E9', 36)}
        <span class="dot ${status}" title="${escapeHtml(c.state)}"></span>
      </div>
      <div class="app-name">${escapeHtml(c.name)} ${portLabel ? `<span class="mono" style="font-size:10px;color:var(--text-muted)">${escapeHtml(portLabel)}</span>` : ''}</div>
      <div class="app-sub">${escapeHtml(c.image)}</div>
    </div>`;
}

export function clusterNodesStripHtml({ state, shouldShowNodeStrip, getNodeById }) {
  if (!shouldShowNodeStrip()) {
    const modeInfo = getStorageModeInfo(state.array.storageMode);
    const healthyDisks = state.disks.filter((d) => d.smart?.status === 'PASSED').length;
    const activeVms = state.vms.filter((v) => v.status === 'running').length;
    const onlineSvcs = state.services.filter((s) => s.status === 'running').length;
    return `
      <section class="card cc-nodes-tile">
        <div class="cc-section-head">
          <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap">
            <h2 class="card-title" style="font-size:13.5px">Host &amp; Storage</h2>
            <span class="pill ${state.array.status === 'started' ? 'ok' : 'warn'}">${escapeHtml(modeInfo.shortName)}</span>
          </div>
          <button type="button" class="btn btn-sm" data-nav="array">Manage Storage →</button>
        </div>
        <div class="sysres-grid">
          <div class="sysres-cell">
            <div class="sysres-cell-head"><span class="sysres-cell-label">Drives</span><span class="sysres-cell-val">${healthyDisks}/${state.disks.length}</span></div>
            <div class="sysres-cell-sub">${state.array.status === 'started' ? 'Storage Online' : 'Storage Stopped'}</div>
          </div>
          <div class="sysres-cell">
            <div class="sysres-cell-head"><span class="sysres-cell-label">File Explorer</span><span class="sysres-cell-val">${state.shares.length}</span></div>
            <div class="sysres-cell-sub">File Explorer &amp; Shared Folders</div>
          </div>
          <div class="sysres-cell">
            <div class="sysres-cell-head"><span class="sysres-cell-label">Virtual Machines</span><span class="sysres-cell-val">${activeVms}/${state.vms.length}</span></div>
            <div class="sysres-cell-sub">Active VMs</div>
          </div>
          <div class="sysres-cell">
            <div class="sysres-cell-head"><span class="sysres-cell-label">Services</span><span class="sysres-cell-val">${onlineSvcs}/${state.services.length}</span></div>
            <div class="sysres-cell-sub">Core system daemons</div>
          </div>
        </div>
      </section>`;
  }

  const nodes = state.nodes || [];
  const onlineCount = nodes.filter((n) => n.status !== 'offline').length;
  const hasHealthOrAgent = nodes.some((n) => Boolean(n.healthUrl || (n.agentUrl && n.hasAgentToken)));
  const launcherApps = Array.isArray(state.overviewApps) && state.overviewApps.length ? state.overviewApps : state.installedApps;
  const countByNode = new Map();
  for (const n of nodes) countByNode.set(n.id, 0);
  for (const a of launcherApps) {
    const nid = getNodeById(a.nodeId)?.id;
    if (nid) countByNode.set(nid, (countByNode.get(nid) || 0) + 1);
  }

  return `
    <section class="card cc-nodes-tile">
      <div class="cc-section-head">
        <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap">
          <h2 class="card-title" style="font-size:13.5px">Cluster Nodes</h2>
          <span class="card-meta">${onlineCount}/${nodes.length} online</span>
        </div>
        <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
          ${state.selectedNodeId !== 'all'
            ? `<button type="button" class="node-filter-chip" data-action="select-node" data-id="all">All Nodes ×</button>`
            : `<span class="pill sky">All Nodes</span>`}
          ${hasHealthOrAgent ? `<button type="button" class="btn btn-sm" data-action="probe-nodes" title="Probe node health &amp; agent metrics">${navIcon('refresh', 12)} Check Health</button>` : ''}
          <button type="button" class="btn btn-sm" data-action="open-add-node">${navIcon('plus', 12)} Add Node</button>
        </div>
      </div>
      <div class="nodes-strip">
        ${nodes.map((n) => {
          const online = n.status !== 'offline';
          const count = countByNode.get(n.id) || 0;
          const active = state.selectedNodeId === n.id;
          const lm = n.liveMetrics;
          return `
            <button type="button" class="node-card ${active ? 'active' : ''} ${online ? '' : 'offline'}" data-action="select-node" data-id="${escapeHtml(n.id)}" aria-pressed="${active ? 'true' : 'false'}" title="Filter App Launcher to ${escapeHtml(n.name)}">
              <div class="node-card-top">
                <span class="node-card-name"><span class="dot ${online ? 'running' : 'stopped'}"></span><span>${escapeHtml(n.name)}</span></span>
                <span class="node-count-pill">${lm?.containerCount != null ? `${lm.containerCount} ct` : `${count} ${count === 1 ? 'app' : 'apps'}`}</span>
              </div>
              <div class="node-card-hw">${escapeHtml(n.subtitle || n.hardware || 'Linux Host')}</div>
              ${lm ? `
                <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:4px">
                  <span class="pill sky" style="font-size:10px;padding:1px 6px">CPU ${Math.round(lm.cpuPct)}%</span>
                  <span class="pill ok" style="font-size:10px;padding:1px 6px">RAM ${Math.round(lm.ramPct)}%</span>
                  ${lm.diskPct ? `<span class="pill" style="font-size:10px;padding:1px 6px">Disk ${Math.round(lm.diskPct)}%</span>` : ''}
                </div>` : ''}
              <div class="node-card-foot">
                <span>${escapeHtml(n.ip || 'DHCP')}</span>
                <span>${escapeHtml(n.role || `${n.hostname || 'node'}.local`)}</span>
              </div>
            </button>`;
        }).join('')}
      </div>
    </section>`;
}

export function overviewAppsGridHtml({ state, shouldShowNodeStrip, getLauncherApps, getNodeById, appCardHtml }) {
  const q = state.overviewFilter.trim().toLowerCase();
  const activeNodeId = shouldShowNodeStrip() ? state.selectedNodeId : 'all';
  const sourceApps = getLauncherApps();
  const filteredApps = sourceApps.filter((a) => {
    const node = getNodeById(a.nodeId);
    if (activeNodeId !== 'all' && node?.id !== activeNodeId) return false;
    if (!q) return true;
    return (a.name || '').toLowerCase().includes(q)
      || (a.category || '').toLowerCase().includes(q)
      || (a.description || '').toLowerCase().includes(q)
      || (a.image || '').toLowerCase().includes(q)
      || (a.containerName || '').toLowerCase().includes(q)
      || (node && (node.name.toLowerCase().includes(q) || (node.ip || '').toLowerCase().includes(q)));
  });

  const grouped = new Map();
  const pushItem = (catRaw, html) => {
    const cat = String(catRaw || 'Uncategorized').trim() || 'Uncategorized';
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat).push(html);
  };
  for (const app of filteredApps) {
    pushItem(app.category, appCardHtml(app));
  }

  const prefOrder = Array.isArray(state.settings.defaultCategoryOrder) && state.settings.defaultCategoryOrder.length
    ? state.settings.defaultCategoryOrder
    : CATEGORY_ORDER;
  const orderedCats = Array.from(grouped.keys()).sort((a, b) => {
    const ia = prefOrder.indexOf(a);
    const ib = prefOrder.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    const ja = CATEGORY_ORDER.indexOf(a);
    const jb = CATEGORY_ORDER.indexOf(b);
    if (ja !== -1 && jb !== -1) return ja - jb;
    if (ja !== -1) return -1;
    if (jb !== -1) return 1;
    return a.localeCompare(b);
  });

  const groupsHtml = orderedCats.map((cat) => {
    const cards = grouped.get(cat);
    if (!cards || cards.length === 0) return '';
    return `
      <details class="card app-cat-group" open>
        <summary class="app-cat-head">
          <span class="app-cat-title">${escapeHtml(cat)}</span>
          <span class="app-cat-count">${cards.length}</span>
          <span class="app-cat-chevron" aria-hidden="true">▾</span>
        </summary>
        <div class="app-cat-body">
          <div class="apps-grid density-grid">${cards.join('')}</div>
        </div>
      </details>`;
  }).join('');

  if (!groupsHtml) {
    const activeNode = activeNodeId !== 'all' ? getNodeById(activeNodeId) : null;
    const msg = q
      ? `No apps match “${escapeHtml(state.overviewFilter.trim())}”. <button type="button" class="btn btn-sm" data-action="open-store-search" style="margin-left:8px">Search App Store →</button>`
      : activeNode
        ? `No apps assigned to <strong>${escapeHtml(activeNode.name)}</strong> yet. <button type="button" class="node-filter-chip" data-action="select-node" data-id="all" style="margin-left:6px">All Nodes</button>`
        : 'No apps visible yet. Click <strong>Install App</strong> above to add your first app.';
    return `<div class="empty-box" style="padding:20px">${msg}</div>`;
  }
  return `<div class="app-cat-groups">${groupsHtml}</div>`;
}

export function overviewHtml({ state, shouldShowNodeStrip, getLauncherApps, getNodeById, appCardHtml }) {
  const launcherApps = getLauncherApps();
  const runningApps = launcherApps.filter((a) => a.status === 'running').length;
  const activeVms = state.vms.filter((v) => v.status === 'running').length;
  const onlineSvcs = state.services.filter((s) => s.status === 'running').length;
  const appsPct = launcherApps.length > 0 ? Math.min(100, Math.round((runningApps / launcherApps.length) * 100)) : 0;
  const m = state.metrics;
  const hasSnap = state.snapshots.length > 0;
  const guideDoneCount = [
    state.disks.every((d) => d.smart.status === 'PASSED'),
    launcherApps.length >= 6,
    state.visitedVault,
    hasSnap,
  ].filter(Boolean).length;
  const names = m ? Object.keys(m.network || {}) : [];
  const iface = names.includes(state.selectedIface) ? state.selectedIface : names[0] || 'eth0';
  const cpuPct = m ? Math.round(m.cpuPercent) : 0;
  const memPct = m ? Math.round(m.memory.percent) : 0;
  const disc = state.dockerDiscovery;
  const isLiveDiscovery = disc?.mode === 'live';
  const showPreviewSub = state.hostInfo.isCloudPreview || (!state.auth.authRequired && !isLiveDiscovery);
  const modeSub = isLiveDiscovery
    ? `Docker Auto-Discovery (${disc.visibleDiscoveredCount} live${disc.hiddenCount ? ` · ${disc.hiddenCount} hidden` : ''})`
    : showPreviewSub
      ? 'Interactive Preview (no login needed)'
      : 'Local-First Server';

  return `
    <div class="page-header cc-header">
      <div>
        <h1 class="page-title">${escapeHtml(state.settings.title || `${state.settings.hostname} Command Center`)}</h1>
        <p class="page-sub">${runningApps} apps running · ${activeVms} VMs active · ${state.shares.length} shared folders · ${escapeHtml(modeSub)}</p>
      </div>
      <div class="header-actions">
        ${disc?.reason === 'permission-denied' ? `<span class="pill warn" title="Mount /var/run/docker.sock readable (:ro) to enable live container discovery">Demo Fallback (docker.sock permission denied)</span>` : ''}
        <button type="button" class="btn btn-sm" data-action="save-snapshot">Save Recovery Point</button>
        <button type="button" class="btn btn-primary btn-sm" data-nav="apps" data-tab="store">${navIcon('plus', 12)} Install App</button>
      </div>
    </div>

    ${!state.settings.onboardingDismissed ? `
      <div class="cc-guide-bar">
        <div class="cc-guide-steps">
          <span style="font-size:12px;font-weight:600;color:var(--text-primary);margin-right:4px">Quick Start (${guideDoneCount}/4)</span>
          <button type="button" class="cc-guide-chip done" data-nav="array">✓ Storage Mode</button>
          <button type="button" class="cc-guide-chip ${launcherApps.length >= 6 ? 'done' : ''}" data-nav="apps" data-tab="store">${launcherApps.length >= 6 ? '✓' : '2.'} Starter Pack</button>
          <button type="button" class="cc-guide-chip ${state.visitedVault ? 'done' : ''}" data-action="browse-share" data-name="documents">${state.visitedVault ? '✓' : '3.'} File Explorer &amp; Shared Folders</button>
          <button type="button" class="cc-guide-chip ${hasSnap ? 'done' : ''}" data-action="save-snapshot">${hasSnap ? '✓' : '4.'} Recovery Point</button>
        </div>
        <button type="button" class="btn btn-sm" style="height:24px;padding:0 9px;font-size:11px" data-action="dismiss-guide">Dismiss</button>
      </div>` : ''}

    <div class="overview-top-grid">
      <section class="card sysres-card">
        <div class="cc-section-head">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <h2 class="card-title" style="font-size:13.5px">System Resources</h2>
            <span class="pill sky">Live</span>
          </div>
          <span id="kpi-net-ts" class="pill sky">${m?.tailscaleIp ? `TS ${escapeHtml(m.tailscaleIp)}` : `${names.length || 1} iface`}</span>
        </div>

        <div class="sysres-grid">
          <div class="sysres-cell">
            <div class="sysres-cell-head">
              <span class="sysres-cell-label">CPU Load</span>
              <span id="kpi-cpu-val" class="sysres-cell-val">${m ? `${cpuPct}%` : '—'}</span>
            </div>
            <div class="sysres-bar"><div id="kpi-cpu-bar" class="sysres-bar-fill" style="width:${m ? Math.max(2, cpuPct) : 0}%;background:${cpuPct > 85 ? 'var(--amber)' : 'var(--sky)'}"></div></div>
            <div class="sysres-cell-sub"><span id="kpi-cpu-load">${m ? `Load ${m.loadAvg[0].toFixed(2)}` : '—'}</span> · <span id="kpi-cpu-sub">${m ? `${m.cpuCores} cores · ${m.cpuTempC}°C` : 'sampling...'}</span></div>
          </div>

          <div class="sysres-cell">
            <div class="sysres-cell-head">
              <span class="sysres-cell-label">Memory</span>
              <span id="kpi-mem-val" class="sysres-cell-val">${m ? `${memPct}%` : '—'}</span>
            </div>
            <div class="sysres-bar"><div id="kpi-mem-bar" class="sysres-bar-fill" style="width:${m ? Math.max(2, memPct) : 0}%;background:${ringColor(memPct, '#10B981')}"></div></div>
            <div class="sysres-cell-sub"><span id="kpi-mem-big">${m ? `${fmtBytes(m.memory.usedBytes)} used` : '—'}</span> · <span id="kpi-mem-sub">${m ? `${fmtBytes(m.memory.freeBytes)} free / ${fmtBytes(m.memory.totalBytes)}` : '—'}</span></div>
          </div>

          <div id="kpi-net-area" class="sysres-cell">
            <div class="sysres-cell-head">
              <span class="sysres-cell-label">Network</span>
              <select id="net-iface-select" class="acl-select" style="height:20px;font-size:10px;padding:0 5px" aria-label="Network interface">${names.map((n) => `<option value="${escapeHtml(n)}" ${n === iface ? 'selected' : ''}>${escapeHtml(n)}</option>`).join('')}</select>
            </div>
            <div class="sysres-net-rates">
              <span id="kpi-net-rx" style="color:var(--sky);font-weight:600">↓ 0 B/s</span>
              <span id="kpi-net-tx" style="color:var(--emerald)">↑ 0 B/s</span>
            </div>
            <svg id="kpi-net-spark" width="100%" height="10" viewBox="0 0 220 32" preserveAspectRatio="none" aria-hidden="true"></svg>
          </div>

          <div class="sysres-cell">
            <div class="sysres-cell-head">
              <span class="sysres-cell-label">Apps &amp; Workloads</span>
              <span class="sysres-cell-val">${appsPct}%</span>
            </div>
            <div class="sysres-bar"><div class="sysres-bar-fill" style="width:${Math.max(2, appsPct)}%;background:var(--sky)"></div></div>
            <div class="sysres-cell-sub">${runningApps}/${launcherApps.length} apps · ${activeVms}/${state.vms.length} VMs · ${onlineSvcs}/${state.services.length} svcs</div>
          </div>
        </div>

        <details class="kpi-expand">
          <summary>Resource Breakdown</summary>
          <div class="kpi-break-body" style="margin-top:8px">
            <div id="kpi-core-bars" class="core-bars" style="margin-bottom:8px"></div>
            <div class="sysres-break-cols">
              <div>
                <div class="kpi-break-head">CPU</div>
                <div id="kpi-cpu-breakdown"><div class="card-meta">Loading containers &amp; processes...</div></div>
              </div>
              <div>
                <div class="kpi-break-head">Memory</div>
                <div id="kpi-mem-breakdown"><div class="card-meta">Loading containers &amp; processes...</div></div>
              </div>
            </div>
            <div id="kpi-net-breakdown" style="margin-top:8px"><div class="card-meta">Loading interfaces...</div></div>
          </div>
        </details>
      </section>

      ${clusterNodesStripHtml({ state, shouldShowNodeStrip, getNodeById })}
    </div>

    <section>
      <div class="card-head" style="margin-bottom:8px">
        <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap">
          <h2 class="card-title" style="font-size:13.5px">App Launcher</h2>
          <input id="overview-app-filter" type="search" class="apps-filter-input" placeholder="Filter apps or search store..." value="${escapeHtml(state.overviewFilter)}" aria-label="Filter apps or search store" />
          ${shouldShowNodeStrip() && state.selectedNodeId !== 'all' ? (() => {
            const activeNode = getNodeById(state.selectedNodeId);
            return activeNode ? `<button type="button" class="node-filter-chip" data-action="select-node" data-id="all">${escapeHtml(activeNode.name)} ×</button>` : '';
          })() : ''}
          ${isLiveDiscovery ? `<span class="pill ok" title="Read-only Docker Engine auto-discovery">Docker Live${disc.readOnly ? ' (RO)' : ''}</span><button type="button" class="btn btn-sm" data-action="refresh-docker" ${state.dockerLoading ? 'disabled' : ''}>${navIcon('refresh', 12)} Refresh</button>` : ''}
        </div>
        <button type="button" class="btn btn-sm" data-nav="apps">Open App Manager →</button>
      </div>
      <div id="overview-apps-groups">${overviewAppsGridHtml({ state, shouldShowNodeStrip, getLauncherApps, getNodeById, appCardHtml })}</div>
    </section>

    ${(() => {
      const pinnedLive = (Array.isArray(state.haEntities) ? state.haEntities : []).filter((e) => e.pinned && !e.demo);
      if (!pinnedLive.length) return '';
      return `
        <section class="card">
          <div class="cc-section-head">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h2 class="card-title" style="font-size:13.5px">Home Assistant Quick Controls</h2>
              <span class="pill ok">Connected</span>
            </div>
            <button type="button" class="btn btn-sm" data-nav="homeassistant">Open HA Hub →</button>
          </div>
          <div class="ha-pin-strip">
            ${pinnedLive.slice(0, 8).map((ent) => {
              const isOn = ['on', 'open', 'unlocked', 'playing'].includes(String(ent.state).toLowerCase());
              const isTrigger = ['scene', 'script', 'automation'].includes(ent.domain);
              return isTrigger
                ? `<button type="button" class="btn btn-sm btn-primary" data-action="ha-entity-trigger" data-entity="${escapeHtml(ent.entity_id)}" data-domain="${escapeHtml(ent.domain)}">${escapeHtml(ent.name)}</button>`
                : `<button type="button" class="btn btn-sm ${isOn ? 'btn-primary' : ''}" data-action="ha-entity-toggle" data-entity="${escapeHtml(ent.entity_id)}" data-domain="${escapeHtml(ent.domain)}" data-state="${escapeHtml(ent.state)}"><span class="dot ${isOn ? 'running' : 'stopped'}"></span> ${escapeHtml(ent.name)}</button>`;
            }).join('')}
          </div>
        </section>`;
    })()}`;
}
