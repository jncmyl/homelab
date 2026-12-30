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

function createDefaultNodes(hostname = 'homelab') {
  return [
    {
      id: 'node_primary',
      name: 'Primary NAS',
      hostname: hostname || 'homelab',
      hardware: '8-Core · 32 GB ECC · NVMe Cache',
      ip: '192.168.1.10',
      status: 'online',
      isLocal: true,
    },
    {
      id: 'node_media',
      name: 'Media Node',
      hostname: 'media-node',
      hardware: '6-Core · 16 GB · iGPU Transcode',
      ip: '192.168.1.11',
      status: 'online',
      isLocal: false,
    },
    {
      id: 'node_edge',
      name: 'Edge SBC',
      hostname: 'edge-sbc',
      hardware: '4-Core ARM · 4 GB · DNS & Proxy',
      ip: '192.168.1.12',
      status: 'online',
      isLocal: false,
    },
  ];
}

function buildStarterApps() {
  const now = Date.now();
  const starterDefs = [
    { id: 'jellyfin', nodeId: 'node_media' },
    { id: 'plex', nodeId: 'node_media' },
    { id: 'home-assistant', nodeId: 'node_primary' },
    { id: 'immich', nodeId: 'node_primary' },
    { id: 'pihole', nodeId: 'node_edge' },
  ];
  return starterDefs.map(({ id: cid, nodeId }, idx) => {
    const cat = APP_CATALOG.find((c) => c.id === cid) || APP_CATALOG[0];
    const spec = {
      name: cat.name,
      image: cat.image,
      tag: cat.tag,
      hostPort: cat.defaultPort,
      containerPort: cat.defaultPort,
      networkMode: 'bridge',
      restartPolicy: 'unless-stopped',
      memoryLimitMb: cat.memoryMb,
      volumes: cat.defaultVolumes,
      envVars: cat.defaultEnv,
    };
    return {
      id: makeId('app'),
      catalogId: cat.id,
      ...spec,
      nodeId,
      iconKey: cat.iconKey,
      accentColor: cat.accentColor,
      category: cat.category,
      status: 'running',
      webUiPath: cat.webUiPath,
      composeYaml: generateComposeYaml(spec),
      installedAt: now - (starterDefs.length - idx) * 86400000,
      updatedAt: now - idx * 3600000,
    };
  });
}

function createInitialState() {
  const now = Date.now();
  return {
    version: '1.0.0',
    settings: {
      hostname: 'homelab',
      backdrop: 'alpine-dusk',
      backdropOpacity: 0.58,
      searchEngine: 'google',
      clockFormat: '24h',
      dockerMode: 'auto',
      installUrl: '',
      safeMode: true,
      onboardingDismissed: false,
    },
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
      { id: makeId('log'), severity: 'success', unit: 'docker', message: '5 starter containers online: Jellyfin, Plex, Home Assistant, Immich, Pi-hole.', timestamp: now - 3600000, read: true },
      { id: makeId('log'), severity: 'info', unit: 'smartd', message: 'All 6 block devices passed S.M.A.R.T. health verification (avg 33.7°C).', timestamp: now - 1800000, read: true },
    ],
  };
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
      if (!Array.isArray(parsed.nodes) || parsed.nodes.length === 0) {
        parsed.nodes = createDefaultNodes(parsed.settings.hostname);
      }
      const validNodeIds = new Set(parsed.nodes.map((n) => n.id));
      const defaultNodeId = (parsed.nodes.find((n) => n.isLocal) || parsed.nodes[0]).id;
      if (Array.isArray(parsed.installedApps)) {
        for (const app of parsed.installedApps) {
          if (!app.nodeId || !validNodeIds.has(app.nodeId)) {
            app.nodeId = defaultNodeId;
          }
        }
      }
      stateCache = parsed;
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
