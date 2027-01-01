import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_CATALOG } from '../data/catalog.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '..');

export const DATA_DIR = path.resolve(
  process.env.HOMELAB_DATA_DIR ||
    (process.env.K_SERVICE ? '/tmp/homelab-data' : path.join(APP_ROOT, 'homelab-data'))
);

export const STORAGE_ROOT = path.resolve(
  process.env.HOMELAB_STORAGE_ROOT ||
    (process.env.K_SERVICE ? '/tmp/homelab-vault' : path.join(APP_ROOT, 'homelab-vault'))
);

const STATE_PATH = path.join(DATA_DIR, 'state.json');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
const MAX_SNAPSHOTS = 8;
const MAX_WRITE_BYTES = 5 * 1024 * 1024;

export function makeId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

export const STORAGE_MODES = {
  parity: {
    id: 'parity',
    name: 'Parity Array',
    shortName: 'Parity',
    shortBadge: 'PARITY',
    protection: '1-Drive Parity Protected',
  },
  mergerfs: {
    id: 'mergerfs',
    name: 'MergerFS Union',
    shortName: 'MergerFS',
    shortBadge: 'MERGE',
    protection: 'Per-Drive Isolation (100% Space)',
  },
  mirror: {
    id: 'mirror',
    name: 'RAID 1 Mirror',
    shortName: 'Mirror',
    shortBadge: 'RAID1',
    protection: 'Survives 1 Drive Failure (2-Way Mirror)',
  },
  jbod: {
    id: 'jbod',
    name: 'JBOD Span',
    shortName: 'JBOD',
    shortBadge: 'JBOD',
    protection: 'None (Spanned Volume)',
  },
  stripe: {
    id: 'stripe',
    name: 'RAID 0 Stripe',
    shortName: 'Stripe',
    shortBadge: 'RAID0',
    protection: 'None (Max Speed — Any Loss Breaks Pool)',
  },
};

export const MERGE_POLICIES = ['epmfs', 'mfs', 'ff'];

export function computePoolStats(mode, disks = [], { previewForNewPool = false } = {}) {
  const safeDisks = Array.isArray(disks) ? disks : [];
  const rawGb = safeDisks.reduce((a, d) => a + (Number(d.totalGb) || 0), 0);
  const maxGb = safeDisks.reduce((a, d) => Math.max(a, Number(d.totalGb) || 0), 0);
  const parityDisks = safeDisks.filter((d) => d.role === 'parity');
  const dataDisks = safeDisks.filter((d) => d.role !== 'parity');
  const dataUsedGb = dataDisks.reduce((a, d) => a + (Number(d.usedGb) || 0), 0);
  const dataTotalGb = dataDisks.reduce((a, d) => a + (Number(d.totalGb) || 0), 0);

  let usableGb = rawGb;
  let usedGb = dataUsedGb;
  let protection = STORAGE_MODES[mode]?.protection || 'Unprotected';

  switch (mode) {
    case 'parity':
      if (previewForNewPool) {
        usableGb = safeDisks.length >= 2 ? Math.max(0, rawGb - maxGb) : 0;
        usedGb = dataUsedGb;
        protection = safeDisks.length >= 2 ? '1-Drive Parity Protected' : 'Needs 2+ Drives for Parity';
      } else if (parityDisks.length > 0) {
        usableGb = dataTotalGb;
        usedGb = dataUsedGb;
        protection = '1-Drive Parity Protected';
      } else {
        usableGb = rawGb;
        usedGb = dataUsedGb;
        protection = 'Unprotected (No Parity)';
      }
      break;
    case 'mergerfs':
      usableGb = rawGb;
      usedGb = dataUsedGb;
      protection = 'Per-Drive Isolation (100% Space)';
      break;
    case 'mirror':
      if (safeDisks.length >= 2) {
        usableGb = Math.min(Math.floor(rawGb / 2), Math.max(0, rawGb - maxGb));
        usedGb = Math.min(usableGb, Math.round(dataUsedGb / 2));
        protection = 'Survives 1 Drive Failure (2-Way Mirror)';
      } else {
        usableGb = rawGb;
        usedGb = dataUsedGb;
        protection = 'Needs 2+ Drives for Mirror';
      }
      break;
    case 'jbod':
      usableGb = rawGb;
      usedGb = dataUsedGb;
      protection = 'None (Spanned Volume)';
      break;
    case 'stripe':
      usableGb = rawGb;
      usedGb = dataUsedGb;
      protection = 'None (Max Speed — Any Loss Breaks Pool)';
      break;
    default:
      usableGb = rawGb;
      usedGb = dataUsedGb;
      break;
  }

  const clampedUsedGb = Math.min(usableGb, Math.max(0, usedGb));
  const pct = usableGb > 0 ? Math.min(100, Math.round((clampedUsedGb / usableGb) * 100)) : 0;
  return { rawGb, usableGb, usedGb: clampedUsedGb, pct, protection };
}

export function generateComposeYaml(spec) {
  const safeName =
    String(spec.name || 'service')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'service';
  const lines = [
    'services:',
    `  ${safeName}:`,
    `    image: ${spec.image}:${spec.tag || 'latest'}`,
    `    container_name: ${safeName}`,
    `    restart: ${spec.restartPolicy || 'unless-stopped'}`,
    `    mem_limit: ${spec.memoryLimitMb || 512}m`,
  ];
  if (spec.networkMode === 'host') {
    lines.push('    network_mode: host');
  } else {
    lines.push('    ports:', `      - "${spec.hostPort}:${spec.containerPort}"`);
  }
  if (Array.isArray(spec.volumes) && spec.volumes.length) {
    lines.push('    volumes:');
    for (const v of spec.volumes) {
      if (String(v).trim()) lines.push(`      - ${String(v).trim()}`);
    }
  }
  if (Array.isArray(spec.envVars) && spec.envVars.length) {
    lines.push('    environment:');
    for (const e of spec.envVars) {
      if (String(e).trim()) lines.push(`      - ${String(e).trim()}`);
    }
  }
  return lines.join('\n');
}

export const DEFAULT_CATEGORY_ORDER = [
  'Media',
  'Downloads',
  'Network & Security',
  'Smart Home',
  'Productivity & Docs',
  'Backups & Sync',
  'AI & Automation',
  'System',
];

export function sanitizeHttpUrl(raw) {
  const s = String(raw || '').trim().slice(0, 300);
  if (!s) return '';
  if (/^https?:\/\/[^\s]+$/i.test(s)) return s;
  return '';
}

function createDefaultNodes(hostname = 'homelab') {
  return [
    {
      id: 'primary',
      name: 'Primary NAS',
      hostname: hostname || 'homelab',
      subtitle: 'Ryzen Mini PC • Main Host',
      hardware: 'Ryzen Mini PC • Main Host',
      ip: '192.168.1.10',
      role: 'Storage & Core Services',
      healthUrl: 'http://192.168.1.10:8080/health',
      status: 'online',
      isLocal: true,
    },
    {
      id: 'compute',
      name: 'Compute Node',
      hostname: 'compute',
      subtitle: 'Intel N100 • 16GB RAM',
      hardware: 'Intel N100 • 16GB RAM',
      ip: '192.168.1.11',
      role: 'Containers & Automation',
      healthUrl: '',
      status: 'online',
      isLocal: false,
    },
  ];
}

function buildStarterApps() {
  const now = Date.now();
  const starterDefs = [
    {
      id: 'jellyfin',
      catalogId: 'jellyfin',
      name: 'Jellyfin',
      url: 'http://192.168.1.10:8096',
      port: 8096,
      category: 'Media',
      nodeId: 'primary',
      icon: 'jellyfin',
      description: 'Open-source media server',
    },
    {
      id: 'adguard',
      catalogId: 'adguard-home',
      name: 'AdGuard Home',
      url: 'http://192.168.1.10:3000',
      port: 3000,
      category: 'Network & Security',
      nodeId: 'primary',
      icon: 'adguard',
      description: 'Network-wide DNS ad blocker',
    },
    {
      id: 'ollama',
      catalogId: 'ollama',
      name: 'Ollama',
      url: 'http://192.168.1.11:11434',
      port: 11434,
      category: 'AI & Automation',
      nodeId: 'compute',
      icon: 'ollama',
      description: 'Local LLM inference',
    },
  ];
  return starterDefs.map((def, idx) => {
    const cat = APP_CATALOG.find((c) => c.id === def.catalogId) || APP_CATALOG[0];
    const spec = {
      name: def.name,
      image: cat.image,
      tag: cat.tag,
      hostPort: def.port,
      containerPort: def.port,
      networkMode: 'bridge',
      restartPolicy: 'unless-stopped',
      memoryLimitMb: cat.memoryMb,
      volumes: cat.defaultVolumes,
      envVars: cat.defaultEnv,
    };
    return {
      id: def.id,
      catalogId: cat.id,
      ...spec,
      nodeId: def.nodeId,
      url: def.url,
      description: def.description,
      iconKey: def.icon,
      accentColor: cat.accentColor,
      category: def.category,
      status: 'running',
      webUiPath: cat.webUiPath,
      containerName: '',
      hidden: false,
      isDemoSample: true,
      composeYaml: generateComposeYaml(spec),
      installedAt: now - (starterDefs.length - idx) * 86400000,
      updatedAt: now - idx * 3600000,
    };
  });
}

function createInitialState() {
  const now = Date.now();
  const initial = {
    version: '1.0.0',
    settings: {
      hostname: 'homelab',
      title: 'Homelab Command Center',
      showNodeStrip: 'auto',
      showNodeBadges: 'auto',
      defaultCategoryOrder: [...DEFAULT_CATEGORY_ORDER],
      backdrop: 'alpine-dusk',
      backdropOpacity: 0.90,
      brandBadge: 'dragon',
      avatar: 'cyber-owl',
      customAvatars: [],
      customBackdrops: [],
      searchEngine: 'google',
      clockFormat: '24h',
      dockerMode: 'auto',
      installUrl: '',
      safeMode: true,
      onboardingDismissed: false,
    },
    hiddenContainers: [],
    nodes: createDefaultNodes('homelab'),
    array: {
      status: 'started',
      storageMode: 'parity',
      mergePolicy: 'epmfs',
      mountPath: '/mnt/user',
      parityStatus: 'valid',
      lastParityCheck: now - 3 * 86400000,
      parityErrors: 0,
      parityChecking: false,
      parityProgress: 0,
      moverRunning: false,
      moverProgress: 0,
      rebalancing: false,
      rebalanceProgress: 0,
    },
    mergePools: [],
    remoteShares: [],
    disks: [
      {
        id: 'disk_parity1',
        slot: 'Parity 1',
        role: 'parity',
        name: 'WDC WD120EFBX 12TB',
        device: '/dev/sda',
        filesystem: 'parity',
        totalGb: 12000,
        usedGb: 12000,
        spinState: 'active',
        reads: 482910,
        writes: 912340,
        smart: { status: 'PASSED', tempC: 34, powerOnHours: 8420, reallocatedSectors: 0 },
      },
      {
        id: 'disk_data1',
        slot: 'Disk 1',
        role: 'data',
        name: 'Seagate IronWolf 8TB',
        device: '/dev/sdb',
        filesystem: 'xfs',
        totalGb: 8000,
        usedGb: 3420,
        spinState: 'active',
        reads: 1920440,
        writes: 641200,
        smart: { status: 'PASSED', tempC: 32, powerOnHours: 11240, reallocatedSectors: 0 },
      },
      {
        id: 'disk_data2',
        slot: 'Disk 2',
        role: 'data',
        name: 'Seagate IronWolf 8TB',
        device: '/dev/sdc',
        filesystem: 'xfs',
        totalGb: 8000,
        usedGb: 4860,
        spinState: 'active',
        reads: 2450120,
        writes: 710530,
        smart: { status: 'PASSED', tempC: 33, powerOnHours: 11235, reallocatedSectors: 0 },
      },
      {
        id: 'disk_data3',
        slot: 'Disk 3',
        role: 'data',
        name: 'WD Red Plus 4TB',
        device: '/dev/sdd',
        filesystem: 'xfs',
        totalGb: 4000,
        usedGb: 1150,
        spinState: 'standby',
        reads: 310200,
        writes: 128400,
        smart: { status: 'PASSED', tempC: 29, powerOnHours: 5110, reallocatedSectors: 0 },
      },
      {
        id: 'pool_cache',
        slot: 'Cache NVMe',
        role: 'cache',
        name: 'Samsung 990 PRO 2TB',
        device: '/dev/nvme0n1',
        filesystem: 'btrfs',
        totalGb: 2000,
        usedGb: 410,
        spinState: 'active',
        reads: 8821040,
        writes: 5192310,
        smart: { status: 'PASSED', tempC: 38, powerOnHours: 2980, reallocatedSectors: 0 },
      },
      {
        id: 'pool_zfs',
        slot: 'Fast ZFS',
        role: 'pool',
        name: 'ZFS Mirror 2TB',
        device: '/dev/nvme1n1',
        filesystem: 'zfs',
        totalGb: 2000,
        usedGb: 290,
        spinState: 'active',
        reads: 6140920,
        writes: 3421800,
        smart: { status: 'PASSED', tempC: 36, powerOnHours: 2410, reallocatedSectors: 0 },
      },
    ],
    shares: [
      {
        id: 'share_media',
        name: 'media',
        comment: 'Movies, TV series, music, and photo libraries',
        cachePolicy: 'yes',
        splitLevel: 'auto',
        smbEnabled: true,
        nfsEnabled: true,
        security: 'secure',
        usedGb: 7840,
        permissions: { admin: 'rw', media: 'rw', family: 'ro', backup: 'none' },
      },
      {
        id: 'share_appdata',
        name: 'appdata',
        comment: 'Persistent Docker container configs & databases',
        cachePolicy: 'only',
        splitLevel: 'top-1',
        smbEnabled: false,
        nfsEnabled: false,
        security: 'private',
        usedGb: 185,
        permissions: { admin: 'rw', media: 'none', family: 'none', backup: 'ro' },
      },
      {
        id: 'share_documents',
        name: 'documents',
        comment: 'Household paperwork, tax records & scans',
        cachePolicy: 'prefer',
        splitLevel: 'auto',
        smbEnabled: true,
        nfsEnabled: false,
        security: 'private',
        usedGb: 92,
        permissions: { admin: 'rw', media: 'none', family: 'rw', backup: 'ro' },
      },
      {
        id: 'share_backups',
        name: 'backups',
        comment: 'Time Machine, rsync & server snapshots',
        cachePolicy: 'no',
        splitLevel: 'auto',
        smbEnabled: true,
        nfsEnabled: true,
        security: 'private',
        usedGb: 1120,
        permissions: { admin: 'rw', media: 'none', family: 'none', backup: 'rw' },
      },
      {
        id: 'share_downloads',
        name: 'downloads',
        comment: 'Staging share for active transfers & ISOs',
        cachePolicy: 'yes',
        splitLevel: 'auto',
        smbEnabled: true,
        nfsEnabled: false,
        security: 'secure',
        usedGb: 260,
        permissions: { admin: 'rw', media: 'rw', family: 'none', backup: 'none' },
      },
      {
        id: 'share_isos',
        name: 'isos',
        comment: 'Operating system installers for KVM VMs',
        cachePolicy: 'no',
        splitLevel: 'auto',
        smbEnabled: true,
        nfsEnabled: true,
        security: 'public',
        usedGb: 38,
        permissions: { admin: 'rw', media: 'ro', family: 'ro', backup: 'ro' },
      },
    ],
    installedApps: buildStarterApps(),
    vms: [
      {
        id: 'vm_haos',
        name: 'Home Assistant OS',
        os: 'Linux (HAOS 14)',
        vcpus: 2,
        memoryMb: 4096,
        diskGb: 64,
        status: 'running',
        ip: '192.168.1.42',
        autostart: true,
        passthrough: 'Zigbee USB Coordinator',
      },
      {
        id: 'vm_ubuntu',
        name: 'Ubuntu Server 24.04',
        os: 'Ubuntu Linux',
        vcpus: 4,
        memoryMb: 8192,
        diskGb: 120,
        status: 'running',
        ip: '192.168.1.45',
        autostart: true,
        passthrough: 'None',
      },
      {
        id: 'vm_win11',
        name: 'Windows 11 Workstation',
        os: 'Windows 11 Pro',
        vcpus: 6,
        memoryMb: 16384,
        diskGb: 256,
        status: 'stopped',
        ip: '192.168.1.60',
        autostart: false,
        passthrough: 'Intel iGPU (SR-IOV)',
      },
    ],
    services: [
      { id: 'svc_smb', name: 'SMB / CIFS', daemon: 'smbd', port: 445, enabled: true, status: 'running', description: 'Windows & macOS network file sharing' },
      { id: 'svc_nfs', name: 'NFSv4', daemon: 'nfs-server', port: 2049, enabled: true, status: 'running', description: 'High-speed Linux & hypervisor exports' },
      { id: 'svc_ssh', name: 'SSH / SFTP', daemon: 'sshd', port: 22, enabled: true, status: 'running', description: 'Encrypted shell and file transfer access' },
      { id: 'svc_rsync', name: 'Rsync', daemon: 'rsyncd', port: 873, enabled: true, status: 'running', description: 'Incremental mirror & backup daemon' },
      { id: 'svc_smart', name: 'S.M.A.R.T.', daemon: 'smartd', port: 0, enabled: true, status: 'running', description: 'Continuous drive health & thermal polling' },
      { id: 'svc_docker', name: 'Docker Engine', daemon: 'dockerd', port: 2375, enabled: true, status: 'running', description: 'Application container runtime' },
      { id: 'svc_tailscale', name: 'Tailscale Mesh', daemon: 'tailscaled', port: 41641, enabled: true, status: 'running', description: 'Encrypted WireGuard remote LAN access' },
      { id: 'svc_ups', name: 'UPS / NUT', daemon: 'nut-server', port: 3493, enabled: false, status: 'stopped', description: 'Battery backup monitoring & clean shutdown' },
    ],
    users: [
      { id: 'usr_admin', username: 'admin', role: 'administrator', groups: ['root', 'wheel', 'users', 'docker'], sshAccess: true, smbEnabled: true, createdAt: now - 14 * 86400000 },
      { id: 'usr_media', username: 'media', role: 'service', groups: ['media', 'users'], sshAccess: false, smbEnabled: true, createdAt: now - 12 * 86400000 },
      { id: 'usr_family', username: 'family', role: 'member', groups: ['users'], sshAccess: false, smbEnabled: true, createdAt: now - 10 * 86400000 },
      { id: 'usr_backup', username: 'backup', role: 'service', groups: ['backup'], sshAccess: true, smbEnabled: true, createdAt: now - 8 * 86400000 },
    ],
    jobs: [
      { id: 'job_mover', name: 'Cache Mover', schedule: '0 3 * * *', command: 'homelab mover start', enabled: true, lastRun: now - 18 * 3600000, lastStatus: 'ok' },
      { id: 'job_parity', name: 'Parity Check', schedule: '0 2 1 * *', command: 'homelab array parity-check', enabled: true, lastRun: now - 3 * 86400000, lastStatus: 'ok' },
      { id: 'job_smart', name: 'SMART Short Self-Test', schedule: '0 4 * * 0', command: 'smartctl -t short /dev/sd[a-d]', enabled: true, lastRun: now - 2 * 86400000, lastStatus: 'ok' },
      { id: 'job_prune', name: 'Docker Image Prune', schedule: '30 4 * * 0', command: 'docker image prune -af', enabled: true, lastRun: now - 2 * 86400000, lastStatus: 'ok' },
      { id: 'job_rsync', name: 'Offsite Rsync Backup', schedule: '0 5 * * *', command: 'rsync -aH /srv/homelab/backups /mnt/offsite', enabled: false, lastRun: null, lastStatus: 'idle' },
    ],
    logs: [
      { id: makeId('log'), severity: 'success', unit: 'array', message: 'Array started cleanly. Parity valid (0 errors across 12 TB parity disk).', timestamp: now - 7200000, read: false },
      { id: makeId('log'), severity: 'info', unit: 'mover', message: 'Cache Mover completed: flushed 14.2 GB from Cache NVMe to Disk 1.', timestamp: now - 5400000, read: false },
      { id: makeId('log'), severity: 'success', unit: 'docker', message: '3 starter containers online: Jellyfin, AdGuard Home, Ollama.', timestamp: now - 3600000, read: true },
      { id: makeId('log'), severity: 'info', unit: 'smartd', message: 'All 6 block devices passed S.M.A.R.T. health verification (avg 33.7°C).', timestamp: now - 1800000, read: true },
    ],
  };

  const configPath = resolveConfigFilePath();
  if (configPath) {
    try {
      const stat = fs.statSync(configPath);
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      applyDashboardConfig(initial, cfg);
      initial._hasExternalConfig = true;
      lastExternalConfigPath = configPath;
      lastExternalConfigMtimeMs = stat.mtimeMs;
    } catch (err) {
      console.warn(`Ignoring invalid dashboard config (${configPath}):`, err.message);
    }
  }
  return initial;
}

let lastExternalConfigPath = '';
let lastExternalConfigMtimeMs = 0;

export function resolveConfigFilePath() {
  const candidates = [
    process.env.HOMELAB_CONFIG_FILE || '',
    path.join(DATA_DIR, 'dashboard.config.json'),
    path.join(APP_ROOT, 'dashboard.config.json'),
    path.join(DATA_DIR, 'homelab.config.json'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Ignore unreadable candidate
    }
  }
  return null;
}

export function syncExternalConfigIfChanged(s) {
  const configPath = resolveConfigFilePath();
  if (!configPath) return false;
  try {
    const stat = fs.statSync(configPath);
    if (configPath === lastExternalConfigPath && stat.mtimeMs === lastExternalConfigMtimeMs) {
      return false;
    }
    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    applyDashboardConfig(s, cfg);
    s._hasExternalConfig = true;
    saveState(s);
    lastExternalConfigPath = configPath;
    lastExternalConfigMtimeMs = stat.mtimeMs;
    return true;
  } catch (err) {
    console.warn(`Ignoring invalid dashboard config (${configPath}):`, err.message);
    try {
      lastExternalConfigPath = configPath;
      lastExternalConfigMtimeMs = fs.statSync(configPath).mtimeMs;
    } catch {
      // Ignore stat race
    }
    return false;
  }
}

export function writeDashboardConfigFileBestEffort(s) {
  const target = path.join(DATA_DIR, 'dashboard.config.json');
  try {
    ensureStorageDirectories();
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(exportDashboardConfig(s), null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, target);
    const stat = fs.statSync(target);
    lastExternalConfigPath = target;
    lastExternalConfigMtimeMs = stat.mtimeMs;
    return true;
  } catch {
    return false;
  }
}

function sanitizeHiddenContainers(rawList) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of rawList) {
    const clean = String(raw || '').trim().slice(0, 80);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 100) break;
  }
  return out;
}

function extractPortFromUrl(rawUrl) {
  if (!rawUrl) return null;
  try {
    const u = new URL(rawUrl);
    if (u.port) {
      const p = Number(u.port);
      if (Number.isInteger(p) && p >= 1 && p <= 65535) return p;
    }
    return u.protocol === 'https:' ? 443 : 80;
  } catch {
    return null;
  }
}

export function exportDashboardConfig(s) {
  const settings = s?.settings || {};
  return {
    settings: {
      title: String(settings.title || 'Homelab Command Center'),
      showNodeStrip: ['auto', 'always', 'never'].includes(settings.showNodeStrip) ? settings.showNodeStrip : 'auto',
      showNodeBadges: ['auto', 'always', 'never'].includes(settings.showNodeBadges) ? settings.showNodeBadges : 'auto',
      defaultCategoryOrder: Array.isArray(settings.defaultCategoryOrder) && settings.defaultCategoryOrder.length
        ? settings.defaultCategoryOrder.map((c) => String(c))
        : [...DEFAULT_CATEGORY_ORDER],
    },
    hiddenContainers: sanitizeHiddenContainers(s?.hiddenContainers),
    nodes: (Array.isArray(s?.nodes) ? s.nodes : []).map((n) => ({
      id: String(n.id || ''),
      name: String(n.name || 'Node'),
      subtitle: String(n.subtitle || n.hardware || ''),
      ip: String(n.ip || ''),
      role: String(n.role || ''),
      healthUrl: String(n.healthUrl || ''),
    })),
    apps: (Array.isArray(s?.installedApps) ? s.installedApps : []).map((a) => {
      const entry = {
        id: String(a.id || ''),
        name: String(a.name || 'App'),
        url: String(a.url || ''),
        port: Number(a.hostPort) || 80,
        category: String(a.category || 'Other'),
        nodeId: String(a.nodeId || ''),
        icon: String(a.iconKey || 'container'),
        description: String(a.description || ''),
      };
      if (a.containerName) entry.containerName = String(a.containerName);
      if (a.hidden) entry.hidden = true;
      return entry;
    }),
  };
}

export function applyDashboardConfig(s, cfg) {
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
    throw new Error('Config must be a JSON object.');
  }
  const hasAny =
    cfg.settings !== undefined ||
    cfg.nodes !== undefined ||
    cfg.apps !== undefined ||
    cfg.hiddenContainers !== undefined;
  if (!hasAny) {
    throw new Error('Config must include at least one of "settings", "nodes", "apps", or "hiddenContainers".');
  }

  if (cfg.settings && typeof cfg.settings === 'object' && !Array.isArray(cfg.settings)) {
    if (!s.settings) s.settings = {};
    if (cfg.settings.title !== undefined) {
      const t = String(cfg.settings.title || '').trim().slice(0, 80);
      if (t) s.settings.title = t;
    }
    if (['auto', 'always', 'never'].includes(cfg.settings.showNodeStrip)) {
      s.settings.showNodeStrip = cfg.settings.showNodeStrip;
    }
    if (['auto', 'always', 'never'].includes(cfg.settings.showNodeBadges)) {
      s.settings.showNodeBadges = cfg.settings.showNodeBadges;
    }
    if (Array.isArray(cfg.settings.defaultCategoryOrder)) {
      const cleanOrder = cfg.settings.defaultCategoryOrder
        .map((c) => String(c || '').trim().slice(0, 48))
        .filter(Boolean)
        .slice(0, 24);
      if (cleanOrder.length) s.settings.defaultCategoryOrder = cleanOrder;
    }
    if (cfg.settings.hiddenContainers !== undefined && cfg.hiddenContainers === undefined) {
      if (!Array.isArray(cfg.settings.hiddenContainers)) {
        throw new Error('"settings.hiddenContainers" must be an array.');
      }
      s.hiddenContainers = sanitizeHiddenContainers(cfg.settings.hiddenContainers);
    }
  }

  if (cfg.hiddenContainers !== undefined) {
    if (!Array.isArray(cfg.hiddenContainers)) {
      throw new Error('"hiddenContainers" must be an array.');
    }
    s.hiddenContainers = sanitizeHiddenContainers(cfg.hiddenContainers);
  } else if (!Array.isArray(s.hiddenContainers)) {
    s.hiddenContainers = [];
  }

  const prevNodes = Array.isArray(s.nodes) ? s.nodes : [];
  if (cfg.nodes !== undefined) {
    if (!Array.isArray(cfg.nodes) || cfg.nodes.length === 0) {
      throw new Error('"nodes" must be a non-empty array.');
    }
    const prevById = new Map(prevNodes.map((n) => [n.id, n]));
    const seen = new Set();
    const nextNodes = [];
    for (const raw of cfg.nodes.slice(0, 32)) {
      if (!raw || typeof raw !== 'object') continue;
      const name = String(raw.name || '').trim().slice(0, 48);
      if (!name) continue;
      let id = String(raw.id || name)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || makeId('node');
      while (seen.has(id)) id = `${id}-${nextNodes.length + 1}`;
      seen.add(id);
      const prev = prevById.get(id);
      const sub = String(raw.subtitle !== undefined ? raw.subtitle : (raw.hardware || prev?.subtitle || prev?.hardware || '')).trim().slice(0, 80);
      const rawHost = String(raw.hostname || prev?.hostname || id)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'node';
      nextNodes.push({
        id,
        name,
        hostname: rawHost,
        subtitle: sub,
        hardware: sub,
        ip: String(raw.ip !== undefined ? raw.ip : (prev?.ip || '')).trim().slice(0, 45),
        role: String(raw.role !== undefined ? raw.role : (prev?.role || '')).trim().slice(0, 64),
        healthUrl: sanitizeHttpUrl(raw.healthUrl !== undefined ? raw.healthUrl : (prev?.healthUrl || '')),
        status: raw.status === 'offline' ? 'offline' : (prev?.status === 'offline' && raw.status === undefined ? 'offline' : 'online'),
        isLocal: Boolean(raw.isLocal ?? prev?.isLocal ?? false),
      });
    }
    if (nextNodes.length === 0) {
      throw new Error('"nodes" must contain at least one valid node with a name.');
    }
    if (!nextNodes.some((n) => n.isLocal)) nextNodes[0].isLocal = true;
    s.nodes = nextNodes;
  }

  if (!Array.isArray(s.nodes) || s.nodes.length === 0) {
    s.nodes = createDefaultNodes(s.settings?.hostname || 'homelab');
  }
  const validNodeIds = new Set(s.nodes.map((n) => n.id));
  const fallbackNodeId = (s.nodes.find((n) => n.isLocal) || s.nodes[0]).id;

  if (cfg.apps !== undefined) {
    if (!Array.isArray(cfg.apps)) {
      throw new Error('"apps" must be an array.');
    }
    const prevApps = Array.isArray(s.installedApps) ? s.installedApps : [];
    const prevAppById = new Map(prevApps.map((a) => [a.id, a]));
    const now = Date.now();
    const seenApps = new Set();
    const nextApps = [];
    for (const raw of cfg.apps.slice(0, 100)) {
      if (!raw || typeof raw !== 'object') continue;
      const name = String(raw.name || '').trim().slice(0, 80);
      if (!name) continue;
      let id = String(raw.id || name)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || makeId('app');
      while (seenApps.has(id)) id = `${id}-${nextApps.length + 1}`;
      seenApps.add(id);
      const prev = prevAppById.get(id);
      const iconRaw = String(raw.icon || raw.iconKey || prev?.iconKey || '').trim().slice(0, 60);
      const catMatch = APP_CATALOG.find((c) => (
        c.id === id
        || c.id === iconRaw
        || c.iconKey === iconRaw
        || (iconRaw && c.id === `${iconRaw}-home`)
        || c.name.toLowerCase() === name.toLowerCase()
      ));
      const cleanUrl = sanitizeHttpUrl(raw.url !== undefined ? raw.url : (prev?.url || ''));
      const urlPort = raw.port === undefined && raw.hostPort === undefined ? extractPortFromUrl(cleanUrl) : null;
      const port = Math.max(1, Math.min(65535, Math.round(Number(raw.port ?? raw.hostPort ?? urlPort ?? prev?.hostPort ?? catMatch?.defaultPort ?? 8080))));
      const nodeId = (raw.nodeId && validNodeIds.has(String(raw.nodeId)))
        ? String(raw.nodeId)
        : (prev?.nodeId && validNodeIds.has(prev.nodeId) ? prev.nodeId : fallbackNodeId);
      const description = String(raw.description !== undefined ? raw.description : (prev?.description || catMatch?.tagline || '')).trim().slice(0, 140);
      const category = String(raw.category || prev?.category || catMatch?.category || 'Other').trim().slice(0, 48) || 'Other';
      const iconKey = iconRaw || catMatch?.iconKey || 'container';
      const containerName = String(raw.containerName !== undefined ? raw.containerName : (prev?.containerName || '')).trim().slice(0, 128);
      const hidden = raw.hidden !== undefined ? Boolean(raw.hidden) : Boolean(prev?.hidden);
      const _overrides = {
        icon: Boolean(raw.icon || raw.iconKey || prev?._overrides?.icon),
        category: Boolean(raw.category || prev?._overrides?.category),
      };
      const spec = {
        name,
        image: prev?.image || catMatch?.image || 'nginx',
        tag: prev?.tag || catMatch?.tag || 'latest',
        hostPort: port,
        containerPort: prev?.containerPort || catMatch?.defaultPort || port,
        networkMode: prev?.networkMode || 'bridge',
        restartPolicy: prev?.restartPolicy || 'unless-stopped',
        memoryLimitMb: prev?.memoryLimitMb || catMatch?.memoryMb || 512,
        volumes: prev?.volumes || catMatch?.defaultVolumes || [],
        envVars: prev?.envVars || catMatch?.defaultEnv || [],
      };
      nextApps.push({
        ...(prev || {}),
        id,
        catalogId: prev?.catalogId || catMatch?.id || 'custom',
        ...spec,
        nodeId,
        url: cleanUrl,
        description,
        containerName,
        hidden,
        isDemoSample: false,
        _overrides,
        iconKey,
        accentColor: prev?.accentColor || catMatch?.accentColor || '#0EA5E9',
        category,
        status: prev?.status || 'running',
        webUiPath: prev?.webUiPath || catMatch?.webUiPath || '/',
        composeYaml: prev?.composeYaml || generateComposeYaml(spec),
        installedAt: prev?.installedAt || now,
        updatedAt: now,
      });
    }
    s.installedApps = nextApps;
  } else if (Array.isArray(s.installedApps)) {
    for (const app of s.installedApps) {
      if (!app.nodeId || !validNodeIds.has(app.nodeId)) app.nodeId = fallbackNodeId;
    }
  }
  return s;
}

export function ensureStorageDirectories() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(STORAGE_ROOT, { recursive: true });
  const subdirs = ['media', 'documents', 'downloads', 'backups', 'appdata', 'isos'];
  for (const dir of subdirs) {
    fs.mkdirSync(path.join(STORAGE_ROOT, dir), { recursive: true });
  }
  const welcomePath = path.join(STORAGE_ROOT, 'documents', 'Welcome-to-HomeLab.md');
  if (!fs.existsSync(welcomePath)) {
    fs.writeFileSync(
      welcomePath,
      `# Welcome to HomeLab\n\nHomeLab unifies the best of **Unraid** (parity array, pools, mover, KVM VMs), **OpenMediaVault** (SMB/NFS services, ACLs, users, scheduled jobs), and **CasaOS** (sleek one-click app cards & clean vault files) into a single local-first OS.\n\n## Vault Directories\n- /media     — Movies, TV shows, music & photos\n- /appdata   — Container configs & compose stacks\n- /documents — Household files & paperwork\n- /backups   — Snapshots & rsync archives\n- /downloads — Staging area for active downloads\n- /isos      — VM operating system images\n`,
      'utf8'
    );
  }
  const composePath = path.join(STORAGE_ROOT, 'appdata', 'media-stack.compose.yml');
  if (!fs.existsSync(composePath)) {
    fs.writeFileSync(
      composePath,
      `services:\n  jellyfin:\n    image: jellyfin/jellyfin:latest\n    container_name: jellyfin\n    restart: unless-stopped\n    ports:\n      - "8096:8096"\n    volumes:\n      - /mnt/user/appdata/jellyfin:/config\n      - /mnt/user/media:/media\n`,
      'utf8'
    );
  }
}

let stateCache = null;

export function loadState() {
  ensureStorageDirectories();
  if (stateCache) return stateCache;
  if (fs.existsSync(STATE_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
      parsed.settings = {
        hostname: 'homelab',
        title: 'Homelab Command Center',
        showNodeStrip: 'auto',
        showNodeBadges: 'auto',
        defaultCategoryOrder: [...DEFAULT_CATEGORY_ORDER],
        backdrop: 'alpine-dusk',
        backdropOpacity: 0.58,
        searchEngine: 'google',
        clockFormat: '24h',
        dockerMode: 'auto',
        installUrl: '',
        safeMode: true,
        onboardingDismissed: false,
        ...(parsed.settings || {}),
      };
      if (!['auto', 'always', 'never'].includes(parsed.settings.showNodeStrip)) parsed.settings.showNodeStrip = 'auto';
      if (!['auto', 'always', 'never'].includes(parsed.settings.showNodeBadges)) parsed.settings.showNodeBadges = 'auto';
      if (!Array.isArray(parsed.settings.defaultCategoryOrder) || parsed.settings.defaultCategoryOrder.length === 0) {
        parsed.settings.defaultCategoryOrder = [...DEFAULT_CATEGORY_ORDER];
      }
      parsed.array = {
        status: 'started',
        storageMode: 'parity',
        mergePolicy: 'epmfs',
        mountPath: '/mnt/user',
        parityStatus: 'valid',
        lastParityCheck: Date.now() - 3 * 86400000,
        parityErrors: 0,
        parityChecking: false,
        parityProgress: 0,
        moverRunning: false,
        moverProgress: 0,
        rebalancing: false,
        rebalanceProgress: 0,
        ...(parsed.array || {}),
      };
      if (!Array.isArray(parsed.mergePools)) parsed.mergePools = [];
      if (!Array.isArray(parsed.remoteShares)) parsed.remoteShares = [];
      parsed.hiddenContainers = sanitizeHiddenContainers(parsed.hiddenContainers);
      if (!Array.isArray(parsed.nodes) || parsed.nodes.length === 0) {
        parsed.nodes = createDefaultNodes(parsed.settings.hostname);
      } else {
        parsed.nodes = parsed.nodes.map((n) => {
          const sub = String(n.subtitle || n.hardware || '');
          return {
            ...n,
            subtitle: sub,
            hardware: sub,
            role: String(n.role || ''),
            healthUrl: sanitizeHttpUrl(n.healthUrl || ''),
          };
        });
      }
      const validNodeIds = new Set(parsed.nodes.map((n) => n.id));
      const defaultNodeId = (parsed.nodes.find((n) => n.isLocal) || parsed.nodes[0]).id;
      if (Array.isArray(parsed.installedApps)) {
        for (const app of parsed.installedApps) {
          if (!app.nodeId || !validNodeIds.has(app.nodeId)) {
            app.nodeId = defaultNodeId;
          }
          app.url = sanitizeHttpUrl(app.url || '');
          app.description = String(app.description || '');
          app.hidden = Boolean(app.hidden);
          app.containerName = String(app.containerName || '').trim().slice(0, 128);
        }
      }
      stateCache = parsed;
      syncExternalConfigIfChanged(stateCache);
      return stateCache;
    } catch (err) {
      console.warn('Resetting unreadable state.json:', err.message);
    }
  }
  stateCache = createInitialState();
  saveState(stateCache);
  return stateCache;
}

export function saveState(next) {
  ensureStorageDirectories();
  stateCache = next;
  const tmp = `${STATE_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmp, STATE_PATH);
  return stateCache;
}

export function addLog(severity, unit, message) {
  const s = loadState();
  s.logs.unshift({
    id: makeId('log'),
    severity,
    unit,
    message: String(message || '').slice(0, 400),
    timestamp: Date.now(),
    read: false,
  });
  s.logs = s.logs.slice(0, 120);
  saveState(s);
}

// --- Recovery Snapshots (Undo Safety Net) ---
function readSnapshotFiles() {
  fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
  return fs
    .readdirSync(SNAPSHOTS_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .reverse();
}

export function createSnapshot(label = 'Manual Snapshot') {
  const s = loadState();
  fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
  const now = Date.now();
  const id = `snap_${now}_${crypto.randomBytes(3).toString('hex')}`;
  const snapshot = {
    id,
    label: String(label || 'Snapshot').slice(0, 80),
    createdAt: now,
    state: JSON.parse(JSON.stringify(s)),
  };
  const filePath = path.join(SNAPSHOTS_DIR, `${id}.json`);
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);

  const files = readSnapshotFiles();
  for (const stale of files.slice(MAX_SNAPSHOTS)) {
    try {
      fs.unlinkSync(path.join(SNAPSHOTS_DIR, stale));
    } catch {
      // Ignore cleanup race
    }
  }
  return {
    id: snapshot.id,
    label: snapshot.label,
    createdAt: snapshot.createdAt,
    appsCount: s.installedApps.length,
    disksCount: s.disks.length,
    sharesCount: s.shares.length,
  };
}

export function listSnapshots() {
  const files = readSnapshotFiles();
  const out = [];
  for (const name of files) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(SNAPSHOTS_DIR, name), 'utf8'));
      out.push({
        id: parsed.id,
        label: parsed.label,
        createdAt: parsed.createdAt,
        appsCount: Array.isArray(parsed.state?.installedApps) ? parsed.state.installedApps.length : 0,
        disksCount: Array.isArray(parsed.state?.disks) ? parsed.state.disks.length : 0,
        sharesCount: Array.isArray(parsed.state?.shares) ? parsed.state.shares.length : 0,
      });
    } catch {
      // Skip malformed file
    }
  }
  return out;
}

export function restoreSnapshot(id) {
  const safeId = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const target = path.join(SNAPSHOTS_DIR, `${safeId}.json`);
  if (!safeId || !fs.existsSync(target)) {
    throw new Error('Recovery point not found.');
  }
  const parsed = JSON.parse(fs.readFileSync(target, 'utf8'));
  if (!parsed?.state?.settings) {
    throw new Error('Recovery point is corrupted.');
  }
  createSnapshot('Before Restore');
  const restored = JSON.parse(JSON.stringify(parsed.state));
  restored.array = {
    status: 'started',
    storageMode: 'parity',
    mergePolicy: 'epmfs',
    mountPath: '/mnt/user',
    parityStatus: 'valid',
    lastParityCheck: Date.now() - 3 * 86400000,
    parityErrors: 0,
    parityChecking: false,
    parityProgress: 0,
    moverRunning: false,
    moverProgress: 0,
    rebalancing: false,
    rebalanceProgress: 0,
    ...(restored.array || {}),
  };
  if (!Array.isArray(restored.mergePools)) restored.mergePools = [];
  if (!Array.isArray(restored.remoteShares)) restored.remoteShares = [];
  saveState(restored);
  addLog('success', 'recovery', `Restored recovery point "${parsed.label}".`);
  return { restored: parsed.id, label: parsed.label };
}

export function findNextFreePort(preferredPort, excludeAppId = null, nodeId = null) {
  const s = loadState();
  const port = Math.max(1, Math.min(65535, Math.round(Number(preferredPort) || 8080)));
  const used = new Map();
  for (const app of s.installedApps) {
    if (excludeAppId && app.id === excludeAppId) continue;
    if (nodeId && app.nodeId && app.nodeId !== nodeId) continue;
    used.set(Number(app.hostPort), app.name);
  }
  if (!used.has(port)) {
    return { conflict: false, suggestedPort: port };
  }
  let candidate = port + 1;
  while (candidate <= 65535 && used.has(candidate)) {
    candidate += 1;
  }
  if (candidate > 65535) {
    candidate = 8100;
    while (used.has(candidate) && candidate < 65000) candidate += 1;
  }
  return {
    conflict: true,
    conflictingAppName: used.get(port),
    suggestedPort: candidate,
  };
}

// --- Safe Vault Filesystem Helpers ---
function getRealStorageRoot() {
  try {
    return fs.realpathSync(STORAGE_ROOT);
  } catch {
    return STORAGE_ROOT;
  }
}

function assertWithinRealRoot(candidatePath) {
  const realRoot = getRealStorageRoot();
  const rel = path.relative(STORAGE_ROOT, candidatePath);
  const parts = rel ? rel.split(path.sep).filter(Boolean) : [];
  let cur = STORAGE_ROOT;
  for (const part of parts) {
    cur = path.join(cur, part);
    let lstat;
    try {
      lstat = fs.lstatSync(cur);
    } catch {
      break;
    }
    if (lstat.isSymbolicLink()) {
      let targetReal;
      try {
        targetReal = fs.realpathSync(cur);
      } catch {
        throw new Error('Symlinks pointing outside HomeLab vault are not allowed.');
      }
      if (targetReal !== realRoot && !targetReal.startsWith(realRoot + path.sep)) {
        throw new Error('Symlinks pointing outside HomeLab vault are not allowed.');
      }
    }
  }
  if (fs.existsSync(candidatePath)) {
    const targetReal = fs.realpathSync(candidatePath);
    if (targetReal !== realRoot && !targetReal.startsWith(realRoot + path.sep)) {
      throw new Error('Path outside HomeLab vault is not allowed.');
    }
  }
}

export function resolveVaultPath(relPath = '/') {
  const raw = String(relPath || '/').replace(/\\/g, '/').replace(/\0/g, '');
  const stripped = raw.replace(/^\/+/, '');
  const resolved = path.resolve(STORAGE_ROOT, stripped);
  if (resolved !== STORAGE_ROOT && !resolved.startsWith(STORAGE_ROOT + path.sep)) {
    throw new Error('Path outside HomeLab vault is not allowed.');
  }
  assertWithinRealRoot(resolved);
  return resolved;
}

export function toRelativeVaultPath(absPath) {
  const rel = path.relative(STORAGE_ROOT, absPath).split(path.sep).join('/');
  return rel ? `/${rel}` : '/';
}

export function listVaultDir(relPath = '/') {
  ensureStorageDirectories();
  const abs = resolveVaultPath(relPath);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
    return { path: toRelativeVaultPath(abs), entries: [], exists: false };
  }
  const realRoot = getRealStorageRoot();
  const items = [];
  for (const dirent of fs.readdirSync(abs, { withFileTypes: true })) {
    const full = path.join(abs, dirent.name);
    let stat = { size: 0, mtimeMs: Date.now() };
    let isDir = dirent.isDirectory();
    if (dirent.isSymbolicLink()) {
      let targetReal;
      try {
        targetReal = fs.realpathSync(full);
      } catch {
        continue;
      }
      if (targetReal !== realRoot && !targetReal.startsWith(realRoot + path.sep)) {
        continue;
      }
      try {
        stat = fs.statSync(targetReal);
        isDir = stat.isDirectory();
      } catch {
        continue;
      }
    } else {
      try {
        stat = fs.statSync(full);
        isDir = stat.isDirectory();
      } catch {
        // Ignore transient stat error
      }
    }
    const kind = isDir ? 'folder' : 'file';
    items.push({
      name: dirent.name,
      path: toRelativeVaultPath(full),
      parentPath: toRelativeVaultPath(abs),
      kind,
      sizeBytes: kind === 'folder' ? 0 : stat.size,
      modifiedAt: Math.round(stat.mtimeMs),
    });
  }
  items.sort((a, b) => (a.kind !== b.kind ? (a.kind === 'folder' ? -1 : 1) : a.name.localeCompare(b.name)));
  return { path: toRelativeVaultPath(abs), entries: items, exists: true };
}

export function readVaultFile(relPath) {
  const abs = resolveVaultPath(relPath);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    throw new Error('File not found.');
  }
  const stat = fs.statSync(abs);
  if (stat.size > MAX_WRITE_BYTES) {
    throw new Error('File exceeds 5 MB preview limit.');
  }
  const ext = path.extname(abs).toLowerCase();
  const imgExts = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'];
  if (imgExts.includes(ext)) {
    const mime =
      ext === '.svg' ? 'image/svg+xml' : ext === '.jpg' ? 'image/jpeg' : `image/${ext.slice(1)}`;
    const b64 = fs.readFileSync(abs).toString('base64');
    return { path: toRelativeVaultPath(abs), name: path.basename(abs), sizeBytes: stat.size, isImage: true, mimeType: mime, content: `data:${mime};base64,${b64}` };
  }
  return { path: toRelativeVaultPath(abs), name: path.basename(abs), sizeBytes: stat.size, isImage: false, mimeType: 'text/plain', content: fs.readFileSync(abs, 'utf8') };
}

export function writeVaultFile(relPath, content, encoding = 'utf8') {
  const abs = resolveVaultPath(relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const buf = encoding === 'base64' ? Buffer.from(String(content || ''), 'base64') : Buffer.from(String(content ?? ''), 'utf8');
  if (buf.length > MAX_WRITE_BYTES) {
    throw new Error('File exceeds 5 MB limit.');
  }
  fs.writeFileSync(abs, buf);
  return { path: toRelativeVaultPath(abs), sizeBytes: buf.length };
}

export function createVaultFolder(relPath) {
  const abs = resolveVaultPath(relPath);
  fs.mkdirSync(abs, { recursive: true });
  return { path: toRelativeVaultPath(abs) };
}

export function renameVaultItem(oldRel, newName) {
  const absOld = resolveVaultPath(oldRel);
  if (absOld === STORAGE_ROOT || !fs.existsSync(absOld)) {
    throw new Error('Item not found.');
  }
  const cleanName = String(newName || '').replace(/[\\/]+/g, '').trim();
  if (!cleanName) throw new Error('Invalid name.');
  const absNew = path.resolve(path.dirname(absOld), cleanName);
  if (!absNew.startsWith(STORAGE_ROOT + path.sep)) throw new Error('Invalid target path.');
  assertWithinRealRoot(absNew);
  fs.renameSync(absOld, absNew);
  return { path: toRelativeVaultPath(absNew) };
}

export function deleteVaultItem(relPath) {
  const abs = resolveVaultPath(relPath);
  if (abs === STORAGE_ROOT) throw new Error('Cannot delete vault root.');
  if (!fs.existsSync(abs)) throw new Error('Item not found.');
  fs.rmSync(abs, { recursive: true, force: true });
  return { deleted: toRelativeVaultPath(abs) };
}

// --- System Root (/) Filesystem (only allowed when Safe Mode is OFF) ---
export function resolveRootPath(rawPath = '/') {
  const cleaned = String(rawPath || '/').replace(/\\/g, '/').replace(/\0/g, '').trim() || '/';
  const resolved = path.posix.resolve('/', cleaned);
  return resolved;
}

function isPermError(err) {
  const code = err?.code || '';
  return code === 'EACCES' || code === 'EPERM';
}

function runSudo(args, input = undefined) {
  try {
    return execFileSync('sudo', ['-n', ...args], {
      input,
      maxBuffer: MAX_WRITE_BYTES + 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (err) {
    const stderr = err?.stderr ? String(err.stderr).trim() : '';
    throw new Error(stderr || 'Permission denied (sudo -n unavailable or password required).');
  }
}

export function listRootDir(rawPath = '/') {
  const abs = resolveRootPath(rawPath);
  const items = [];
  try {
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
      return { path: abs, entries: [], exists: false, scope: 'root' };
    }
    for (const dirent of fs.readdirSync(abs, { withFileTypes: true })) {
      const full = path.posix.join(abs, dirent.name);
      let stat = { size: 0, mtimeMs: Date.now() };
      let isDir = dirent.isDirectory();
      try {
        stat = fs.statSync(full);
        isDir = stat.isDirectory();
      } catch {
        // Ignore stat error on restricted entries
      }
      const kind = isDir ? 'folder' : 'file';
      items.push({
        name: dirent.name,
        path: full,
        parentPath: abs,
        kind,
        sizeBytes: kind === 'folder' ? 0 : stat.size,
        modifiedAt: Math.round(stat.mtimeMs),
      });
    }
  } catch (err) {
    if (!isPermError(err)) throw err;
    const out = runSudo(['find', abs, '-maxdepth', '1', '-mindepth', '1', '-printf', '%y\\t%s\\t%T@\\t%f\\n']).toString('utf8');
    for (const line of out.split('\n')) {
      if (!line) continue;
      const [typeCh, sizeStr, mtimeStr, ...nameParts] = line.split('\t');
      const name = nameParts.join('\t');
      if (!name) continue;
      const kind = typeCh === 'd' ? 'folder' : 'file';
      items.push({
        name,
        path: path.posix.join(abs, name),
        parentPath: abs,
        kind,
        sizeBytes: kind === 'folder' ? 0 : (Number(sizeStr) || 0),
        modifiedAt: Math.round((Number(mtimeStr) || 0) * 1000),
      });
    }
  }
  items.sort((a, b) => (a.kind !== b.kind ? (a.kind === 'folder' ? -1 : 1) : a.name.localeCompare(b.name)));
  return { path: abs, entries: items, exists: true, scope: 'root' };
}

export function readRootFile(rawPath) {
  const abs = resolveRootPath(rawPath);
  if (abs === '/') throw new Error('Cannot read directory as file.');
  const ext = path.posix.extname(abs).toLowerCase();
  const imgExts = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'];
  let buf;
  try {
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      throw new Error('File not found.');
    }
    const stat = fs.statSync(abs);
    if (stat.size > MAX_WRITE_BYTES) {
      throw new Error('File exceeds 5 MB preview limit.');
    }
    buf = fs.readFileSync(abs);
  } catch (err) {
    if (!isPermError(err)) throw err;
    const sizeOut = runSudo(['stat', '-c', '%s', abs]).toString('utf8').trim();
    const sz = Number(sizeOut) || 0;
    if (sz > MAX_WRITE_BYTES) throw new Error('File exceeds 5 MB preview limit.');
    buf = runSudo(['cat', abs]);
  }
  if (imgExts.includes(ext)) {
    const mime =
      ext === '.svg' ? 'image/svg+xml' : ext === '.jpg' ? 'image/jpeg' : `image/${ext.slice(1)}`;
    return { path: abs, name: path.posix.basename(abs), sizeBytes: buf.length, isImage: true, mimeType: mime, content: `data:${mime};base64,${buf.toString('base64')}`, scope: 'root' };
  }
  return { path: abs, name: path.posix.basename(abs), sizeBytes: buf.length, isImage: false, mimeType: 'text/plain', content: buf.toString('utf8'), scope: 'root' };
}

export function writeRootFile(rawPath, content, encoding = 'utf8') {
  const abs = resolveRootPath(rawPath);
  if (abs === '/') throw new Error('Invalid file path.');
  const buf = encoding === 'base64' ? Buffer.from(String(content || ''), 'base64') : Buffer.from(String(content ?? ''), 'utf8');
  if (buf.length > MAX_WRITE_BYTES) {
    throw new Error('File exceeds 5 MB limit.');
  }
  try {
    fs.mkdirSync(path.posix.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, buf);
  } catch (err) {
    if (!isPermError(err)) throw err;
    runSudo(['mkdir', '-p', path.posix.dirname(abs)]);
    runSudo(['tee', abs], buf);
  }
  return { path: abs, sizeBytes: buf.length, scope: 'root' };
}

export function createRootFolder(rawPath) {
  const abs = resolveRootPath(rawPath);
  if (abs === '/') throw new Error('Invalid folder path.');
  try {
    fs.mkdirSync(abs, { recursive: true });
  } catch (err) {
    if (!isPermError(err)) throw err;
    runSudo(['mkdir', '-p', abs]);
  }
  return { path: abs, scope: 'root' };
}

export function renameRootItem(oldRaw, newName) {
  const absOld = resolveRootPath(oldRaw);
  if (absOld === '/') throw new Error('Cannot rename system root.');
  const cleanName = String(newName || '').replace(/[\\/]+/g, '').trim();
  if (!cleanName) throw new Error('Invalid name.');
  const absNew = path.posix.resolve(path.posix.dirname(absOld), cleanName);
  try {
    if (!fs.existsSync(absOld)) throw new Error('Item not found.');
    fs.renameSync(absOld, absNew);
  } catch (err) {
    if (!isPermError(err)) throw err;
    runSudo(['mv', '--', absOld, absNew]);
  }
  return { path: absNew, scope: 'root' };
}

export function deleteRootItem(rawPath) {
  const abs = resolveRootPath(rawPath);
  if (abs === '/') throw new Error('Cannot delete system root.');
  try {
    if (!fs.existsSync(abs)) throw new Error('Item not found.');
    fs.rmSync(abs, { recursive: true, force: true });
  } catch (err) {
    if (!isPermError(err)) throw err;
    runSudo(['rm', '-rf', '--', abs]);
  }
  return { deleted: abs, scope: 'root' };
}

// --- Custom Avatars & Backgrounds ---
export const CUSTOM_ASSETS_DIR = path.join(DATA_DIR, 'custom-assets');
const ALLOWED_ASSET_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

export function saveCustomAssetUpload({ kind, name, dataBase64, ext }) {
  const cleanKind = kind === 'avatar' ? 'avatar' : kind === 'backdrop' ? 'backdrop' : '';
  if (!cleanKind) throw new Error('Invalid asset kind.');
  const cleanExt = String(ext || '.png').toLowerCase();
  if (!ALLOWED_ASSET_EXTS.has(cleanExt)) {
    throw new Error('Only PNG, JPG, WebP, and GIF images are allowed.');
  }
  const buf = Buffer.from(String(dataBase64 || ''), 'base64');
  if (!buf.length) throw new Error('Empty image upload.');
  if (buf.length > MAX_WRITE_BYTES) throw new Error('Image exceeds 5 MB limit.');

  fs.mkdirSync(CUSTOM_ASSETS_DIR, { recursive: true });
  const id = `custom-${cleanKind}-${crypto.randomBytes(6).toString('hex')}`;
  const filename = `${id}${cleanExt}`;
  fs.writeFileSync(path.join(CUSTOM_ASSETS_DIR, filename), buf);

  const s = loadState();
  const listKey = cleanKind === 'avatar' ? 'customAvatars' : 'customBackdrops';
  if (!Array.isArray(s.settings[listKey])) s.settings[listKey] = [];
  const label = String(name || `Custom ${cleanKind}`).replace(/\.[^.]+$/, '').trim().slice(0, 40) || `Custom ${cleanKind}`;
  const item = { id, name: label, category: 'Custom', url: `/custom-assets/${filename}`, filename };
  s.settings[listKey].push(item);
  if (cleanKind === 'avatar') s.settings.avatar = id;
  else s.settings.backdrop = id;
  saveState(s);
  return { item, settings: s.settings };
}

export function addCustomAssetUrl({ kind, name, url }) {
  const cleanKind = kind === 'avatar' ? 'avatar' : kind === 'backdrop' ? 'backdrop' : '';
  if (!cleanKind) throw new Error('Invalid asset kind.');
  const safeUrl = sanitizeHttpUrl(url);
  if (!safeUrl) throw new Error('Please enter a valid http:// or https:// image URL.');

  const s = loadState();
  const listKey = cleanKind === 'avatar' ? 'customAvatars' : 'customBackdrops';
  if (!Array.isArray(s.settings[listKey])) s.settings[listKey] = [];
  const id = `custom-${cleanKind}-${crypto.randomBytes(6).toString('hex')}`;
  const label = String(name || `Custom ${cleanKind}`).trim().slice(0, 40) || `Custom ${cleanKind}`;
  const item = { id, name: label, category: 'Custom', url: safeUrl };
  s.settings[listKey].push(item);
  if (cleanKind === 'avatar') s.settings.avatar = id;
  else s.settings.backdrop = id;
  saveState(s);
  return { item, settings: s.settings };
}

export function deleteCustomAsset({ kind, id }) {
  const cleanKind = kind === 'avatar' ? 'avatar' : kind === 'backdrop' ? 'backdrop' : '';
  if (!cleanKind) throw new Error('Invalid asset kind.');
  const s = loadState();
  const listKey = cleanKind === 'avatar' ? 'customAvatars' : 'customBackdrops';
  const list = Array.isArray(s.settings[listKey]) ? s.settings[listKey] : [];
  const idx = list.findIndex((x) => x.id === id);
  if (idx === -1) throw new Error('Custom item not found.');
  const [removed] = list.splice(idx, 1);
  s.settings[listKey] = list;
  if (removed?.filename) {
    try {
      fs.rmSync(path.join(CUSTOM_ASSETS_DIR, path.basename(removed.filename)), { force: true });
    } catch {
      // Ignore cleanup error
    }
  }
  if (cleanKind === 'avatar' && s.settings.avatar === id) s.settings.avatar = 'cyber-owl';
  if (cleanKind === 'backdrop' && s.settings.backdrop === id) s.settings.backdrop = 'alpine-dusk';
  saveState(s);
  return { settings: s.settings };
}
