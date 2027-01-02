async function request(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  // Local Auth
  getAuthStatus: () => request('/api/auth/status'),
  authSetup: (username, password, remember = true) => request('/api/auth/setup', { method: 'POST', body: JSON.stringify({ username, password, remember }) }),
  authLogin: (username, password, remember = false) => request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password, remember }) }),
  authLogout: () => request('/api/auth/logout', { method: 'POST' }),
  authChangePassword: (currentPassword, newPassword) => request('/api/auth/password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) }),

  // State & Telemetry
  getState: () => request('/api/state'),
  getMetrics: () => request('/api/system/metrics'),
  getBreakdown: () => request('/api/system/breakdown'),
  getHostDisks: () => request('/api/system/disks'),
  getUpdates: (force = false) => request(`/api/system/updates${force ? '?force=1' : ''}`),
  rebootSystem: () => request('/api/system/reboot', { method: 'POST', body: JSON.stringify({ confirm: 'reboot' }) }),

  // Settings & Recovery
  updateSettings: (body) => request('/api/settings', { method: 'PATCH', body: JSON.stringify(body) }),
  clearDemoData: () => request('/api/settings/clear-demo-data', { method: 'POST' }),
  getConfig: () => request('/api/config'),
  saveConfig: (body) => request('/api/config', { method: 'PUT', body: JSON.stringify(body) }),
  listNodes: () => request('/api/nodes'),
  getNodeMetrics: () => request('/api/nodes/metrics'),
  addNode: (body) => request('/api/nodes', { method: 'POST', body: JSON.stringify(body) }),
  updateNode: (id, body) => request(`/api/nodes/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteNode: (id) => request(`/api/nodes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  probeNodes: () => request('/api/nodes/probe', { method: 'POST' }),
  importBackup: (body) => request('/api/backup/import', { method: 'POST', body: JSON.stringify(body) }),
  listSnapshots: () => request('/api/snapshots'),
  createSnapshot: (label) => request('/api/snapshots', { method: 'POST', body: JSON.stringify({ label }) }),
  restoreSnapshot: (id) => request(`/api/snapshots/${encodeURIComponent(id)}/restore`, { method: 'POST' }),

  // Array, Storage Modes & Pools
  arrayAction: (action) => request('/api/array/action', { method: 'POST', body: JSON.stringify({ action }) }),
  setStorageMode: (body) => request('/api/storage/mode', { method: 'PATCH', body: JSON.stringify(body) }),
  listPools: () => request('/api/pools'),
  createPool: (body) => request('/api/pools', { method: 'POST', body: JSON.stringify(body) }),
  updatePool: (id, body) => request(`/api/pools/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deletePool: (id) => request(`/api/pools/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  addDisk: (body) => request('/api/disks', { method: 'POST', body: JSON.stringify(body) }),
  updateDisk: (id, body) => request(`/api/disks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteDisk: (id) => request(`/api/disks/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Shares & Remote Network Mounts
  addShare: (body) => request('/api/shares', { method: 'POST', body: JSON.stringify(body) }),
  updateShare: (id, body) => request(`/api/shares/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteShare: (id) => request(`/api/shares/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  mountRemoteShare: (body) => request('/api/remote-shares', { method: 'POST', body: JSON.stringify(body) }),
  unmountRemoteShare: (id) => request(`/api/remote-shares/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Apps & Live Host Docker
  getDiscoveredApps: (force = false) => request(`/api/docker/discovered${force ? '?force=1' : ''}`),
  setContainerHidden: (name, hidden = true) => request('/api/docker/hidden', { method: 'POST', body: JSON.stringify({ name, hidden }) }),
  listDockerContainers: (force = false) => request(`/api/docker/containers${force ? '?force=1' : ''}`),
  dockerContainerAction: (name, action) => request(`/api/docker/containers/${encodeURIComponent(name)}/action`, { method: 'POST', body: JSON.stringify({ action }) }),
  getDockerContainerLogs: (name) => request(`/api/docker/containers/${encodeURIComponent(name)}/logs`),
  installApp: (body) => request('/api/apps', { method: 'POST', body: JSON.stringify(body) }),
  updateApp: (id, body) => request(`/api/apps/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteApp: (id) => request(`/api/apps/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getAppLogs: (id) => request(`/api/apps/${encodeURIComponent(id)}/logs`),

  // VMs
  addVm: (body) => request('/api/vms', { method: 'POST', body: JSON.stringify(body) }),
  updateVm: (id, body) => request(`/api/vms/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteVm: (id) => request(`/api/vms/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Services, Users, Jobs, Logs
  toggleService: (id, enabled) => request(`/api/services/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ enabled }) }),
  addUser: (body) => request('/api/users', { method: 'POST', body: JSON.stringify(body) }),
  updateUser: (id, body) => request(`/api/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteUser: (id) => request(`/api/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  addJob: (body) => request('/api/jobs', { method: 'POST', body: JSON.stringify(body) }),
  updateJob: (id, body) => request(`/api/jobs/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  runJob: (id) => request(`/api/jobs/${encodeURIComponent(id)}/run`, { method: 'POST' }),
  deleteJob: (id) => request(`/api/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  markLogsRead: () => request('/api/logs/read', { method: 'POST' }),
  clearLogs: () => request('/api/logs', { method: 'DELETE' }),

  // Vault & System Root Filesystem
  listFiles: (p = '/', scope = 'vault') => request(`/api/files?path=${encodeURIComponent(p)}&scope=${encodeURIComponent(scope)}`),
  readFile: (p, scope = 'vault') => request(`/api/files/content?path=${encodeURIComponent(p)}&scope=${encodeURIComponent(scope)}`),
  createFolder: (p, scope = 'vault') => request('/api/files/folder', { method: 'POST', body: JSON.stringify({ path: p, scope }) }),
  writeFile: (p, content, encoding = 'utf8', scope = 'vault') => request('/api/files/write', { method: 'POST', body: JSON.stringify({ path: p, content, encoding, scope }) }),
  renameFile: (oldPath, newName, scope = 'vault') => request('/api/files/rename', { method: 'POST', body: JSON.stringify({ oldPath, newName, scope }) }),
  deleteFile: (p, scope = 'vault') => request(`/api/files?path=${encodeURIComponent(p)}&scope=${encodeURIComponent(scope)}`, { method: 'DELETE' }),

  execTerminal: (command, cwd) => request('/api/terminal/exec', { method: 'POST', body: JSON.stringify({ command, cwd }) }),

  // Custom Avatars & Backgrounds
  uploadCustomAsset: (kind, name, dataBase64, ext) => request('/api/assets/upload', { method: 'POST', body: JSON.stringify({ kind, name, dataBase64, ext }) }),
  addCustomAssetUrl: (kind, name, url) => request('/api/assets/url', { method: 'POST', body: JSON.stringify({ kind, name, url }) }),
  deleteCustomAsset: (kind, id) => request(`/api/assets/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Home Assistant & Docker Stacks Integration
  haOverview: () => request('/api/ha/overview'),
  haGetToken: () => request('/api/ha/token'),
  haRotateToken: () => request('/api/ha/token/rotate', { method: 'POST' }),
  haUpdateConfig: (body) => request('/api/ha/config', { method: 'PATCH', body: JSON.stringify(body) }),
  haTestConnection: (body) => request('/api/ha/test', { method: 'POST', body: JSON.stringify(body || {}) }),
  haMqttSync: () => request('/api/ha/mqtt/sync', { method: 'POST' }),
  haEntities: () => request('/api/ha/entities'),
  haCallService: (domain, service, serviceData = {}) => request('/api/ha/service', { method: 'POST', body: JSON.stringify({ domain, service, serviceData }) }),
  haNotifyTest: () => request('/api/ha/notify/test', { method: 'POST' }),
  haGenerateYaml: (kind) => request(`/api/ha/generate/${encodeURIComponent(kind)}`),
  haInstallCustomComponent: (targetConfigDir) => request('/api/ha/install-custom-component', { method: 'POST', body: JSON.stringify({ targetConfigDir }) }),
  haDeployStack: () => request('/api/ha/deploy-stack', { method: 'POST' }),
  haStackAction: (slug, action, force = false) => request(`/api/ha/stacks/${encodeURIComponent(slug)}/action`, { method: 'POST', body: JSON.stringify({ action, force }) }),
  haSetMode: (mode) => request('/api/ha/mode', { method: 'POST', body: JSON.stringify({ mode }) }),
};
