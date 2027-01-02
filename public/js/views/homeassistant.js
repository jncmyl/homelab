import { fmtTime } from '../formatters.js';
import { appIconHtml, escapeHtml, navIcon } from '../icons.js';

function statusPillClass(st) {
  if (st === 'running') return 'ok';
  if (st === 'partial' || st === 'warning') return 'warn';
  if (st === 'degraded' || st === 'critical') return 'danger';
  return '';
}

function renderStacksTab(ov, state) {
  const stacks = Array.isArray(ov.stacks) ? ov.stacks : [];
  const modes = Array.isArray(ov.modes) ? ov.modes : [];
  const activeMode = ov.activeMode || ov.config?.activeMode || 'normal';
  const protectedSet = new Set(ov.config?.protectedStacks || []);
  const canControlLive = ov.hostInfo?.safeMode === false || !ov.hostInfo?.dockerAvailable;
  const q = (state.haStackFilter || '').trim().toLowerCase();
  const filtered = stacks.filter((st) => {
    if (!q) return true;
    return (st.name || '').toLowerCase().includes(q)
      || (st.slug || '').toLowerCase().includes(q)
      || (st.category || '').toLowerCase().includes(q)
      || (st.containers || []).some((c) => (c.name || '').toLowerCase().includes(q));
  });

  return `
    ${!canControlLive ? `
      <div class="helper-banner" style="border-color:rgba(245,158,11,0.35)">
        ${navIcon('shield', 16)}
        <div><strong>Safe Mode ON:</strong> Live Docker container/stack start, stop, restart, and update commands are guarded until you disable Safe Mode in <strong>Settings</strong>. Preview &amp; YAML generation still work right now.</div>
      </div>` : ''}

    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Power &amp; Scene Modes</h2>
          <span class="card-meta">One click (or HA automation/voice trigger) pauses heavy stacks and wakes the ones you need. Protected stacks never stop.</span>
        </div>
        <span class="pill sky">Active: ${escapeHtml(modes.find((m) => m.id === activeMode)?.name || activeMode)}</span>
      </div>
      <div class="ha-modes-grid">
        ${modes.map((m) => {
          const isActive = m.id === activeMode;
          const pauseTxt = (m.pauseCategories || []).length ? `Pauses: ${m.pauseCategories.join(', ')}` : 'All stacks eligible to run';
          return `
            <button type="button" class="ha-mode-card ${isActive ? 'active' : ''}" data-action="ha-set-mode" data-mode="${escapeHtml(m.id)}">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%">
                <strong style="font-size:13px">${escapeHtml(m.name)}</strong>
                ${isActive ? '<span class="pill ok" style="font-size:10px;padding:1px 6px">Active</span>' : ''}
              </div>
              <span class="ha-mode-desc">${escapeHtml(m.description || '')}</span>
              <span class="ha-mode-meta">${escapeHtml(pauseTxt)}</span>
            </button>`;
        }).join('')}
      </div>
    </section>

    <section class="card">
      <div class="card-head" style="flex-wrap:wrap;gap:10px">
        <div>
          <h2 class="card-title">Docker Stacks (${stacks.length})</h2>
          <span class="card-meta">${ov.counts?.runningStacks || 0} running · ${ov.counts?.runningContainers || 0}/${ov.counts?.totalContainers || 0} containers online · ${ov.counts?.unhealthyStacks || 0} unhealthy</span>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <input id="ha-stack-filter" type="search" class="apps-filter-input" placeholder="Filter stacks or containers..." value="${escapeHtml(state.haStackFilter || '')}" />
          <button type="button" class="btn btn-sm" data-action="ha-refresh">${navIcon('refresh', 12)} Refresh</button>
        </div>
      </div>

      ${filtered.length === 0 ? `<div class="empty-box" style="padding:24px">No Docker stacks match this filter yet. Deploy apps from the App Store or connect a live Docker host.</div>` : `
        <div class="ha-stacks-grid">
          ${filtered.map((st) => {
            const isRunning = st.runningCount > 0;
            const isProt = Boolean(st.protected);
            const inProtList = protectedSet.has(st.slug);
            return `
              <article class="ha-stack-card">
                <div class="ha-stack-head">
                  <div style="display:flex;align-items:center;gap:10px;min-width:0">
                    ${appIconHtml(st.iconKey || 'container', st.accentColor || '#0EA5E9', 36)}
                    <div style="min-width:0">
                      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                        <strong style="font-size:13.5px">${escapeHtml(st.name)}</strong>
                        ${isProt ? `<span class="pill ok" style="font-size:10px;padding:1px 6px" title="Protected from remote stop">${navIcon('shield', 10)} Protected</span>` : ''}
                      </div>
                      <div class="card-meta">${escapeHtml(st.category || 'Stack')} · <span class="mono">${escapeHtml(st.slug)}</span></div>
                    </div>
                  </div>
                  <span class="pill ${statusPillClass(st.state)}">${escapeHtml(st.state)}</span>
                </div>

                <div class="ha-stack-stats mono">
                  <span>${st.runningCount}/${st.totalCount} ct</span>
                  <span>CPU ${st.cpuPct ?? 0}%</span>
                  <span>RAM ${Math.round(st.memoryMb || 0)} MB</span>
                  ${st.webPort ? `<span>:${st.webPort}</span>` : ''}
                </div>

                <div class="ha-stack-actions">
                  <button type="button" class="btn btn-sm ${isRunning ? '' : 'btn-primary'}" data-action="ha-stack-action" data-slug="${escapeHtml(st.slug)}" data-cmd="${isRunning ? 'stop' : 'start'}" data-protected="${isProt ? '1' : '0'}">${isRunning ? 'Stop' : 'Start'}</button>
                  <button type="button" class="btn btn-sm" data-action="ha-stack-action" data-slug="${escapeHtml(st.slug)}" data-cmd="restart">Restart</button>
                  <button type="button" class="btn btn-sm" data-action="ha-stack-action" data-slug="${escapeHtml(st.slug)}" data-cmd="update" title="Pull latest image and recreate Compose stack">Update</button>
                  ${st.webUrl ? `<a class="btn btn-sm" href="${escapeHtml(st.webUrl)}" target="_blank" rel="noopener noreferrer">Open ↗</a>` : ''}
                  <button type="button" class="btn btn-sm" data-action="ha-toggle-protect" data-slug="${escapeHtml(st.slug)}" data-protected="${inProtList ? '1' : '0'}" title="${inProtList ? 'Remove explicit protection' : 'Protect stack from remote stop'}">${inProtList ? 'Unprotect' : 'Protect'}</button>
                </div>

                <details class="advanced-details" style="margin-top:8px">
                  <summary style="font-size:11.5px">Containers (${st.containers.length}) &amp; HA Entity IDs</summary>
                  <div style="margin-top:8px;display:flex;flex-direction:column;gap:5px">
                    ${st.containers.map((c) => `
                      <div class="ha-ct-row">
                        <span class="mono" style="font-size:11px"><span class="dot ${c.state === 'running' ? (c.health === 'unhealthy' ? 'error' : 'running') : 'stopped'}"></span> ${escapeHtml(c.name)}</span>
                        <span class="card-meta mono" style="font-size:10.5px">${escapeHtml(c.health !== 'none' ? c.health : c.state)}${c.webPort ? ` · :${c.webPort}` : ''}</span>
                      </div>`).join('')}
                    <div class="mono card-meta" style="margin-top:6px;font-size:10.5px;line-height:1.55">
                      <div>Switch: <code>${escapeHtml(st.haEntities?.switch || '')}</code></div>
                      <div>Problem: <code>${escapeHtml(st.haEntities?.problemSensor || '')}</code></div>
                      <div>Restart: <code>${escapeHtml(st.haEntities?.restartButton || '')}</code></div>
                    </div>
                  </div>
                </details>
              </article>`;
          }).join('')}
        </div>`}
    </section>`;
}

function renderSetupTab(ov, state) {
  const cfg = ov.config || {};
  const mqtt = cfg.mqtt || {};
  const mqttSt = ov.mqttStatus || {};
  const tokenDisplay = state.haRevealedToken || ov.tokenMasked || 'hlha_••••••••';

  return `
    <div class="ha-two-col">
      <section class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">HomeLab → HA Bridge API</h2>
            <span class="card-meta">Bearer-token authenticated REST API used by the native Home Assistant integration and YAML packages.</span>
          </div>
          <span class="pill ${cfg.bridgeEnabled !== false ? 'ok' : 'warn'}">${cfg.bridgeEnabled !== false ? 'Active' : 'Paused'}</span>
        </div>

        <div class="form-field" style="margin-bottom:10px">
          <span class="form-label">Bridge Base URL</span>
          <div class="code-box"><code>${escapeHtml(ov.bridgeUrl || `${window.location.origin}/api/ha/bridge`)}</code><button type="button" class="btn btn-sm" data-action="copy-cmd" data-cmd="${escapeHtml(window.location.origin)}">${navIcon('copy', 12)} Copy Origin</button></div>
        </div>

        <div class="form-field" style="margin-bottom:12px">
          <span class="form-label">Bridge Bearer Token (stored 0600 on disk — never exported)</span>
          <div class="code-box">
            <code id="ha-token-code">${escapeHtml(tokenDisplay)}</code>
            <div style="display:flex;gap:6px">
              <button type="button" class="btn btn-sm" data-action="ha-reveal-token">${state.haRevealedToken ? 'Hide' : 'Reveal'}</button>
              <button type="button" class="btn btn-sm" data-action="ha-copy-token">${navIcon('copy', 12)} Copy</button>
              <button type="button" class="btn btn-danger btn-sm" data-action="ha-rotate-token">Rotate</button>
            </div>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:10px;padding-top:10px;border-top:1px solid var(--border)">
          <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:pointer">
            <div>
              <strong style="font-size:12.5px">Bridge Enabled</strong>
              <div class="card-meta">Expose <code>/api/ha/bridge/*</code> to authenticated Home Assistant clients.</div>
            </div>
            <label class="switch"><input type="checkbox" id="ha-bridge-enabled" ${cfg.bridgeEnabled !== false ? 'checked' : ''} /><span class="switch-slider"></span></label>
          </label>

          <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:pointer">
            <div>
              <strong style="font-size:12.5px">Allow HA Stack Control</strong>
              <div class="card-meta">Permit Home Assistant &amp; MQTT to start, stop, restart, update stacks, and switch Power Modes.</div>
            </div>
            <label class="switch"><input type="checkbox" id="ha-allow-control" ${cfg.allowStackControl ? 'checked' : ''} /><span class="switch-slider"></span></label>
          </label>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">Native HA Custom Integration</h2>
            <span class="card-meta">Zero-YAML UI setup in Home Assistant (<code>custom_components/homelab_docker</code>).</span>
          </div>
          <span class="pill sky">v1.7.0</span>
        </div>
        <p class="card-meta" style="margin:0 0 12px;line-height:1.5">
          Exposes every Docker Compose stack as its own Home Assistant Device with switch, running/problem sensors, CPU/RAM sensors, Restart/Update buttons, and Power Mode select.
        </p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
          <a class="btn btn-primary btn-sm" href="/api/ha/custom-component.tar.gz">${navIcon('download', 13)} Download Integration (.tar.gz)</a>
          <button type="button" class="btn btn-sm" data-action="ha-deploy-stack">${navIcon('plus', 13)} Deploy HA + Mosquitto Stack</button>
        </div>

        <form id="ha-install-component-form" style="border-top:1px solid var(--border);padding-top:12px">
          <label class="form-label" for="ha-config-dir">1-Click Local Install (Same-Host Home Assistant)</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <input id="ha-config-dir" class="form-input mono" style="flex:1;min-width:200px" value="${escapeHtml(ov.detectedConfigDir || '')}" placeholder="/srv/homelab/appdata/home-assistant" />
            <button type="submit" class="btn btn-sm">Install Component Locally</button>
          </div>
          <div class="card-meta" style="margin-top:6px">Copies <code>homelab_docker</code> into <code>&lt;config&gt;/custom_components/</code>. Restart Home Assistant afterwards.</div>
        </form>
      </section>
    </div>

    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">MQTT Auto-Discovery (Optional)</h2>
          <span class="card-meta">Automatically publish every Docker stack &amp; host sensor to Home Assistant via Mosquitto (zero-dependency TCP client).</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span class="pill ${mqttSt.connected ? 'ok' : mqttSt.status === 'error' ? 'danger' : ''}">${escapeHtml(mqttSt.status || 'disabled')}${mqttSt.publishedEntities ? ` · ${mqttSt.publishedEntities} entities` : ''}</span>
          <button type="button" class="btn btn-sm" data-action="ha-mqtt-sync">${navIcon('refresh', 12)} Sync Discovery</button>
        </div>
      </div>
      ${mqttSt.lastError ? `<div class="helper-banner" style="border-color:rgba(239,68,68,0.4);margin-bottom:12px"><span>MQTT error: ${escapeHtml(mqttSt.lastError)}</span></div>` : ''}
      <form id="ha-mqtt-form" class="form-grid">
        <div class="form-field full">
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer">
            <label class="switch"><input type="checkbox" id="ha-mqtt-enabled" ${mqtt.enabled ? 'checked' : ''} /><span class="switch-slider"></span></label>
            <span class="form-label" style="margin:0">Enable MQTT Auto-Discovery Publisher</span>
          </label>
        </div>
        <div class="form-field"><label class="form-label" for="ha-mqtt-host">Broker Host / IP</label><input id="ha-mqtt-host" class="form-input mono" value="${escapeHtml(mqtt.host || '127.0.0.1')}" /></div>
        <div class="form-field"><label class="form-label" for="ha-mqtt-port">Port</label><input id="ha-mqtt-port" type="number" class="form-input mono" value="${Number(mqtt.port) || 1883}" /></div>
        <div class="form-field"><label class="form-label" for="ha-mqtt-user">Username (optional)</label><input id="ha-mqtt-user" class="form-input" value="${escapeHtml(mqtt.username || '')}" /></div>
        <div class="form-field"><label class="form-label" for="ha-mqtt-pass">Password ${ov.hasMqttPassword ? '(saved — leave blank to keep)' : '(optional)'}</label><input id="ha-mqtt-pass" type="password" class="form-input" placeholder="${ov.hasMqttPassword ? '••••••••' : ''}" /></div>
        <div class="form-field"><label class="form-label" for="ha-mqtt-disc">Discovery Prefix</label><input id="ha-mqtt-disc" class="form-input mono" value="${escapeHtml(mqtt.discoveryPrefix || 'homeassistant')}" /></div>
        <div class="form-field"><label class="form-label" for="ha-mqtt-topic">Topic Prefix</label><input id="ha-mqtt-topic" class="form-input mono" value="${escapeHtml(mqtt.topicPrefix || 'homelab')}" /></div>
        <div class="form-field full"><button type="submit" class="btn btn-primary btn-sm" style="width:fit-content">Save MQTT Settings</button></div>
      </form>
    </section>`;
}

function renderYamlTab(state) {
  const kind = state.haYamlKind || 'lovelace';
  const labels = {
    lovelace: 'Lovelace Dashboard',
    automations: 'Smart Automations',
    package: 'REST YAML Package',
    compose: 'HA + Mosquitto Compose',
  };
  const yamlText = state.haYamlCache?.[kind] || '# Loading generated YAML...';

  return `
    <section class="card">
      <div class="card-head" style="flex-wrap:wrap;gap:10px">
        <div>
          <h2 class="card-title">Live Home Assistant Generators</h2>
          <span class="card-meta">Dynamically generated from your discovered Docker stacks, ports, and Power Modes.</span>
        </div>
        <div class="tabs-bar">
          ${Object.entries(labels).map(([k, lbl]) => `<button type="button" class="tab-btn ${kind === k ? 'active' : ''}" data-action="ha-yaml-kind" data-kind="${k}">${escapeHtml(lbl)}</button>`).join('')}
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <button type="button" class="btn btn-primary btn-sm" data-action="ha-copy-yaml">${navIcon('copy', 12)} Copy YAML</button>
        <a class="btn btn-sm" href="/api/ha/generate/${encodeURIComponent(kind)}?download=1">${navIcon('download', 12)} Download .yaml</a>
        <button type="button" class="btn btn-sm" data-action="ha-reload-yaml">${navIcon('refresh', 12)} Regenerate</button>
      </div>
      <pre class="ha-yaml-box mono" id="ha-yaml-preview">${escapeHtml(yamlText)}</pre>
    </section>`;
}

function renderHealthTab(ov) {
  const cfg = ov.config || {};
  const heal = cfg.autoHeal || {};
  const th = cfg.alertThresholds || {};
  const alerts = ov.alerts?.alerts || [];
  const events = Array.isArray(ov.watchdogEvents) ? ov.watchdogEvents : [];

  return `
    <div class="ha-two-col">
      <section class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">Active Health Alerts (${alerts.length})</h2>
            <span class="card-meta">Real-time check across Docker stacks, SMART status, thermals, RAM, and disk space.</span>
          </div>
          <span class="pill ${ov.alerts?.healthy ? 'ok' : ov.alerts?.status === 'critical' ? 'danger' : 'warn'}">${escapeHtml(ov.alerts?.status || 'healthy')}</span>
        </div>
        ${alerts.length === 0
          ? `<div class="empty-box" style="padding:20px">All monitored Docker stacks, drives, and system metrics are healthy.</div>`
          : `<div style="display:flex;flex-direction:column;gap:8px">
              ${alerts.map((a) => `
                <div class="ha-alert-row ${a.severity === 'critical' ? 'critical' : 'warning'}">
                  <div>
                    <strong style="font-size:12.5px">${escapeHtml(a.title)}</strong>
                    <div class="card-meta">${escapeHtml(a.message)}</div>
                  </div>
                  ${a.suggestedAction === 'restart_stack' || a.suggestedAction === 'start_stack'
                    ? `<button type="button" class="btn btn-sm" data-action="ha-stack-action" data-slug="${escapeHtml(a.target)}" data-cmd="${a.suggestedAction === 'restart_stack' ? 'restart' : 'start'}">${a.suggestedAction === 'restart_stack' ? 'Restart' : 'Start'}</button>`
                    : a.suggestedAction === 'enable_eco_mode'
                      ? `<button type="button" class="btn btn-sm" data-action="ha-set-mode" data-mode="eco">Eco Mode</button>`
                      : ''}
                </div>`).join('')}
            </div>`}
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">Self-Healing Journal</h2>
            <span class="card-meta">Automatic container recovery &amp; alert push history (last 25 events).</span>
          </div>
          <button type="button" class="btn btn-sm" data-action="ha-notify-test">Send Test Alert</button>
        </div>
        ${events.length === 0
          ? `<div class="empty-box" style="padding:20px">No auto-heal or alert notifications recorded yet.</div>`
          : `<div style="display:flex;flex-direction:column;gap:6px;max-height:240px;overflow-y:auto">
              ${events.map((ev) => `
                <div class="log-row">
                  <div class="mono card-meta" style="font-size:10.5px">${escapeHtml(ev.type)} · ${fmtTime(ev.timestamp)}</div>
                  <div style="font-size:12px">${escapeHtml(ev.message)}</div>
                </div>`).join('')}
            </div>`}
      </section>
    </div>

    <section class="card">
      <div class="card-head"><h2 class="card-title">Auto-Heal &amp; Alert Thresholds</h2></div>
      <form id="ha-health-form" class="form-grid">
        <div class="form-field full">
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer">
            <label class="switch"><input type="checkbox" id="ha-heal-enabled" ${heal.enabled ? 'checked' : ''} /><span class="switch-slider"></span></label>
            <span class="form-label" style="margin:0">Enable Self-Healing Auto-Restart for Unhealthy Stacks</span>
          </label>
        </div>
        <div class="form-field"><label class="form-label" for="ha-heal-max">Max Restarts / 15 min</label><input id="ha-heal-max" type="number" min="1" max="10" class="form-input mono" value="${Number(heal.maxRestartsPer15m) || 3}" /></div>
        <div class="form-field"><label class="form-label" for="ha-notify-svc">HA Notify Service</label><input id="ha-notify-svc" class="form-input mono" value="${escapeHtml(cfg.notifyService || 'notify.persistent_notification')}" placeholder="notify.mobile_app_phone" /></div>
        <div class="form-field"><label class="form-label" for="ha-th-disk">Disk Usage Alert (%)</label><input id="ha-th-disk" type="number" min="50" max="99" class="form-input mono" value="${Number(th.diskPercent) || 85}" /></div>
        <div class="form-field"><label class="form-label" for="ha-th-ram">Memory Alert (%)</label><input id="ha-th-ram" type="number" min="50" max="99" class="form-input mono" value="${Number(th.ramPercent) || 90}" /></div>
        <div class="form-field"><label class="form-label" for="ha-th-cpu">CPU Temp Alert (°C)</label><input id="ha-th-cpu" type="number" min="45" max="105" class="form-input mono" value="${Number(th.cpuTempC) || 78}" /></div>
        <div class="form-field"><label class="form-label" for="ha-th-drive">Drive Temp Alert (°C)</label><input id="ha-th-drive" type="number" min="30" max="80" class="form-input mono" value="${Number(th.driveTempC) || 50}" /></div>
        <div class="form-field full" style="display:flex;gap:14px;flex-wrap:wrap;align-items:center">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px"><input type="checkbox" id="ha-heal-notify" ${heal.notifyOnHeal !== false ? 'checked' : ''} /> Notify on auto-heal</label>
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px"><input type="checkbox" id="ha-th-notify" ${th.notifyOnAlerts !== false ? 'checked' : ''} /> Push active alerts to HA</label>
          <button type="submit" class="btn btn-primary btn-sm" style="margin-left:auto">Save Health Settings</button>
        </div>
      </form>
    </section>`;
}

function renderControlTab(ov, state) {
  const cfg = ov.config || {};
  const entities = Array.isArray(state.haEntities) ? state.haEntities : [];
  const domains = ['all', ...Array.from(new Set(entities.map((e) => e.domain)))];
  const activeDomain = domains.includes(state.haEntityDomain) ? state.haEntityDomain : 'all';
  const filtered = entities.filter((e) => activeDomain === 'all' || e.domain === activeDomain);

  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Connect to Home Assistant (2-Way Control)</h2>
          <span class="card-meta">Control pinned lights, scenes, fans, and scripts right from HomeLab and receive push notifications.</span>
        </div>
        <span class="pill ${ov.hasHaToken && cfg.haUrl ? 'ok' : 'warn'}">${ov.hasHaToken && cfg.haUrl ? 'Connected' : 'Preview Samples'}</span>
      </div>
      <form id="ha-connect-form" class="form-grid">
        <div class="form-field"><label class="form-label" for="ha-url-input">Home Assistant URL</label><input id="ha-url-input" class="form-input mono" value="${escapeHtml(cfg.haUrl || '')}" placeholder="http://192.168.1.10:8123" /></div>
        <div class="form-field"><label class="form-label" for="ha-token-input">Long-Lived Access Token ${ov.hasHaToken ? '(saved — leave blank to keep)' : ''}</label><input id="ha-token-input" type="password" class="form-input" placeholder="${ov.hasHaToken ? '••••••••' : 'Paste HA Long-Lived Token'}" /></div>
        <div class="form-field full" style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="submit" class="btn btn-primary btn-sm">Save Connection</button>
          <button type="button" class="btn btn-sm" data-action="ha-test-conn">Test Connection</button>
          <button type="button" class="btn btn-sm" data-action="ha-refresh-entities">${navIcon('refresh', 12)} Reload Entities</button>
        </div>
      </form>
    </section>

    <section class="card">
      <div class="card-head" style="flex-wrap:wrap;gap:10px">
        <div>
          <h2 class="card-title">Smart Home Entities (${filtered.length})</h2>
          <span class="card-meta">${state.haEntitiesDemo ? 'Showing sample preview devices until you connect a live Home Assistant URL + token.' : 'Live states from your Home Assistant instance.'}</span>
        </div>
        <div class="tabs-bar">
          ${domains.slice(0, 8).map((d) => `<button type="button" class="tab-btn ${activeDomain === d ? 'active' : ''}" data-action="ha-entity-domain" data-domain="${escapeHtml(d)}">${escapeHtml(d)}</button>`).join('')}
        </div>
      </div>

      <div class="ha-entities-grid">
        ${filtered.map((ent) => {
          const isToggleable = ['light', 'switch', 'fan', 'input_boolean', 'lock', 'cover'].includes(ent.domain);
          const isTrigger = ['scene', 'script', 'automation'].includes(ent.domain);
          const isOn = ['on', 'open', 'unlocked', 'playing'].includes(String(ent.state).toLowerCase());
          return `
            <div class="ha-entity-card ${isOn ? 'is-on' : ''}">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
                <div style="min-width:0">
                  <div style="font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(ent.name)}</div>
                  <div class="mono card-meta" style="font-size:10px">${escapeHtml(ent.entity_id)}</div>
                </div>
                <button type="button" class="btn btn-sm" style="height:22px;padding:0 6px;font-size:10px" data-action="ha-pin-entity" data-entity="${escapeHtml(ent.entity_id)}" data-pinned="${ent.pinned ? '1' : '0'}" title="${ent.pinned ? 'Unpin from Overview' : 'Pin to Overview'}">${ent.pinned ? 'Pinned' : 'Pin'}</button>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px">
                <span class="pill ${isOn ? 'ok' : ''}" style="font-size:10.5px">${escapeHtml(ent.state)}${ent.unit ? ` ${escapeHtml(ent.unit)}` : ''}</span>
                ${isToggleable
                  ? `<button type="button" class="btn btn-sm ${isOn ? '' : 'btn-primary'}" data-action="ha-entity-toggle" data-entity="${escapeHtml(ent.entity_id)}" data-domain="${escapeHtml(ent.domain)}" data-state="${escapeHtml(ent.state)}">${isOn ? 'Turn Off' : 'Turn On'}</button>`
                  : isTrigger
                    ? `<button type="button" class="btn btn-sm btn-primary" data-action="ha-entity-trigger" data-entity="${escapeHtml(ent.entity_id)}" data-domain="${escapeHtml(ent.domain)}">Activate</button>`
                    : ''}
              </div>
            </div>`;
        }).join('')}
      </div>
    </section>`;
}

export function homeassistantViewHtml({ state }) {
  const ov = state.haOverview;
  const tab = state.haTab || 'stacks';

  if (!ov) {
    return `
      <div class="page-header">
        <div>
          <h1 class="page-title">Home Assistant &amp; Docker Stacks</h1>
          <p class="page-sub">Loading Docker stacks, bridge status, and smart home integration...</p>
        </div>
      </div>
      <div class="card"><div class="card-meta">Connecting to HomeLab HA bridge...</div></div>`;
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Home Assistant &amp; Docker Stacks</h1>
        <p class="page-sub">${ov.counts?.runningStacks || 0}/${ov.counts?.totalStacks || 0} stacks active · Power Mode: ${escapeHtml(ov.activeMode || 'normal')} · ${ov.alerts?.healthy ? 'All healthy' : `${ov.alerts?.alertCount || 0} alert(s)`}</p>
      </div>
      <div class="tabs-bar">
        <button type="button" class="tab-btn ${tab === 'stacks' ? 'active' : ''}" data-action="ha-tab" data-tab="stacks">Stacks &amp; Modes</button>
        <button type="button" class="tab-btn ${tab === 'setup' ? 'active' : ''}" data-action="ha-tab" data-tab="setup">Bridge &amp; Setup</button>
        <button type="button" class="tab-btn ${tab === 'yaml' ? 'active' : ''}" data-action="ha-tab" data-tab="yaml">Dashboards &amp; YAML</button>
        <button type="button" class="tab-btn ${tab === 'health' ? 'active' : ''}" data-action="ha-tab" data-tab="health">Health &amp; Healing</button>
        <button type="button" class="tab-btn ${tab === 'control' ? 'active' : ''}" data-action="ha-tab" data-tab="control">Smart Home (2-Way)</button>
      </div>
    </div>
    ${tab === 'setup' ? renderSetupTab(ov, state)
      : tab === 'yaml' ? renderYamlTab(state)
        : tab === 'health' ? renderHealthTab(ov)
          : tab === 'control' ? renderControlTab(ov, state)
            : renderStacksTab(ov, state)}
  `;
}
