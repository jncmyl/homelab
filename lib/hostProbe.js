import { execFileSync } from 'node:child_process';
import os from 'node:os';

export function isPreviewOrDemoMode() {
  return Boolean(process.env.K_SERVICE) || process.env.HOMELAB_DEMO_DATA === '1';
}

export function detectLocalLanIp() {
  try {
    const nets = os.networkInterfaces();
    for (const [name, addrs] of Object.entries(nets)) {
      if (name === 'lo' || !Array.isArray(addrs)) continue;
      for (const a of addrs) {
        if (a && a.family === 'IPv4' && !a.internal && a.address) {
          return a.address;
        }
      }
    }
  } catch {
    // Fallback below
  }
  return '127.0.0.1';
}

export function buildRealLocalNode(hostname = os.hostname()) {
  const cleanHost = String(hostname || os.hostname() || 'homelab')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'homelab';
  const cores = os.cpus()?.length || 1;
  const memGb = Math.max(1, Math.round(os.totalmem() / 1073741824));
  const ip = detectLocalLanIp();
  const sub = `${cores} CPU • ${memGb} GB RAM`;
  return {
    id: 'primary',
    name: cleanHost === 'homelab' ? 'Primary Host' : cleanHost,
    hostname: cleanHost,
    subtitle: sub,
    hardware: sub,
    ip,
    role: 'Local Server',
    healthUrl: '',
    agentUrl: '',
    agentToken: '',
    status: 'online',
    isLocal: true,
    isDemoSample: false,
  };
}

const KNOWN_SERVICES = [
  { id: 'svc_smb', name: 'SMB / CIFS', units: ['smbd', 'samba'], port: 445, description: 'Windows & macOS network file sharing' },
  { id: 'svc_nfs', name: 'NFSv4', units: ['nfs-server', 'nfs-kernel-server'], port: 2049, description: 'High-speed Linux & hypervisor exports' },
  { id: 'svc_ssh', name: 'SSH / SFTP', units: ['ssh', 'sshd'], port: 22, description: 'Encrypted shell and file transfer access' },
  { id: 'svc_docker', name: 'Docker Engine', units: ['docker'], port: 0, description: 'Application container runtime' },
  { id: 'svc_smart', name: 'S.M.A.R.T.', units: ['smartd', 'smartmontools'], port: 0, description: 'Continuous drive health & thermal polling' },
  { id: 'svc_cron', name: 'Cron Scheduler', units: ['cron', 'crond'], port: 0, description: 'Scheduled maintenance & backup jobs' },
  { id: 'svc_tailscale', name: 'Tailscale Mesh', units: ['tailscaled'], port: 41641, description: 'Encrypted WireGuard remote LAN access' },
];

function checkSystemdUnit(unit) {
  try {
    const out = execFileSync('systemctl', ['is-active', unit], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 1500,
    }).trim();
    return out === 'active';
  } catch {
    return null;
  }
}

export function detectHostServices() {
  const results = [];
  for (const svc of KNOWN_SERVICES) {
    let active = null;
    let matchedUnit = svc.units[0];
    for (const u of svc.units) {
      const state = checkSystemdUnit(u);
      if (state === true) {
        active = true;
        matchedUnit = u;
        break;
      }
      if (state === false && active === null) {
        active = false;
        matchedUnit = u;
      }
    }
    if (active === null) continue;
    results.push({
      id: svc.id,
      name: svc.name,
      daemon: matchedUnit,
      port: svc.port,
      enabled: active,
      status: active ? 'running' : 'stopped',
      description: svc.description,
      isDemoSample: false,
    });
  }
  return results;
}

const DEMO_DISK_IDS = new Set([
  'disk_parity1',
  'disk_data1',
  'disk_data2',
  'disk_data3',
  'pool_cache',
  'pool_zfs',
]);
const DEMO_VM_IDS = new Set(['vm_haos', 'vm_ubuntu', 'vm_win11']);
const DEMO_NODE_IDS = new Set(['compute']);
const DEMO_APP_IDS = new Set(['jellyfin', 'adguard', 'ollama']);

export function hasDemoData(state) {
  if (!state || typeof state !== 'object') return false;
  if ((state.installedApps || []).some((a) => a?.isDemoSample)) return true;
  if ((state.nodes || []).some((n) => n?.isDemoSample || DEMO_NODE_IDS.has(n?.id))) return true;
  if ((state.disks || []).some((d) => d?.isDemoSample || DEMO_DISK_IDS.has(d?.id))) return true;
  if ((state.vms || []).some((v) => v?.isDemoSample || DEMO_VM_IDS.has(v?.id))) return true;
  return false;
}

export function clearDemoDataFromState(state) {
  if (!state || typeof state !== 'object') return { removed: {} };
  const beforeApps = (state.installedApps || []).length;
  const beforeNodes = (state.nodes || []).length;
  const beforeDisks = (state.disks || []).length;
  const beforeVms = (state.vms || []).length;

  state.installedApps = (state.installedApps || []).filter((a) => !a?.isDemoSample && !DEMO_APP_IDS.has(a?.id));
  state.disks = (state.disks || []).filter((d) => !d?.isDemoSample && !DEMO_DISK_IDS.has(d?.id));
  state.vms = (state.vms || []).filter((v) => !v?.isDemoSample && !DEMO_VM_IDS.has(v?.id));
  state.nodes = (state.nodes || []).filter((n) => !n?.isDemoSample && !DEMO_NODE_IDS.has(n?.id));

  if (state.nodes.length === 0) {
    state.nodes = [buildRealLocalNode(state.settings?.hostname || os.hostname())];
  } else {
    for (const n of state.nodes) {
      if (n.isLocal && (n.subtitle === 'Ryzen Mini PC • Main Host' || n.ip === '192.168.1.10')) {
        const real = buildRealLocalNode(state.settings?.hostname || n.hostname);
        n.subtitle = real.subtitle;
        n.hardware = real.hardware;
        n.ip = real.ip;
        n.role = 'Local Server';
        n.healthUrl = '';
        n.isDemoSample = false;
      }
    }
  }

  const validNodeIds = new Set(state.nodes.map((n) => n.id));
  const fallbackNodeId = (state.nodes.find((n) => n.isLocal) || state.nodes[0]).id;
  for (const app of state.installedApps) {
    if (!app.nodeId || !validNodeIds.has(app.nodeId)) app.nodeId = fallbackNodeId;
  }

  return {
    removed: {
      apps: beforeApps - state.installedApps.length,
      nodes: beforeNodes - state.nodes.length,
      disks: beforeDisks - state.disks.length,
      vms: beforeVms - state.vms.length,
    },
  };
}
