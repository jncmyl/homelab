export const BACKDROPS = [
  { id: 'alpine-dusk', name: 'Alpine Dusk', category: 'Nature', url: '/wallpapers/alpine-dusk.webp' },
  { id: 'nordic-fjord', name: 'Nordic Fjord', category: 'Nature', url: '/wallpapers/nordic-fjord.webp' },
  { id: 'desert-dunes', name: 'Desert Dunes', category: 'Nature', url: '/wallpapers/desert-dunes.webp' },
  { id: 'arctic-glass', name: 'Arctic Slate', category: 'Nature', url: '/wallpapers/arctic-glass.webp' },
  { id: 'bioluminescent-forest', name: 'Bioluminescent Forest', category: 'Nature', url: '/wallpapers/bioluminescent-forest.webp' },
  { id: 'steampunk-brass', name: 'Steampunk Workshop', category: 'Steampunk', url: '/wallpapers/steampunk-brass.webp' },
  { id: 'neon-aurora', name: 'Neon Aurora', category: 'Cyber & Neon', url: '/wallpapers/neon-aurora.webp' },
  { id: 'cyber-grid', name: 'Cyber Monolith', category: 'Cyber & Neon', url: '/wallpapers/cyber-grid.webp' },
  { id: 'synth-horizon', name: 'Synth Horizon', category: 'Cyber & Neon', url: '/wallpapers/synth-horizon.webp' },
  { id: 'scifi-orbital', name: 'Sci-Fi Orbital', category: 'Sci-Fi & Space', url: '/wallpapers/scifi-orbital.webp' },
  { id: 'deep-nebula', name: 'Deep Nebula', category: 'Sci-Fi & Space', url: '/wallpapers/deep-nebula.webp' },
];

export const SEARCH_URLS = {
  google: 'https://www.google.com/search?q=',
  duckduckgo: 'https://duckduckgo.com/?q=',
  brave: 'https://search.brave.com/search?q=',
  bing: 'https://www.bing.com/search?q=',
};

export const CACHE_LABELS = {
  yes: 'Fast Cache → Array Nightly (Recommended)',
  prefer: 'Prefer Fast Cache',
  only: 'Fast Cache Only (Best for Apps)',
  no: 'Array Direct (Best for Backups)',
};

export const STARTER_PACKS = [
  {
    id: 'media',
    name: 'Home Media Pack',
    desc: 'Stream movies, shows, and family photos to every TV and phone.',
    appIds: ['jellyfin', 'plex', 'immich'],
  },
  {
    id: 'smarthome',
    name: 'Smart Home & Ad-Block Pack',
    desc: 'Automate your house locally and block ads across every device on Wi-Fi.',
    appIds: ['home-assistant', 'pihole', 'vaultwarden'],
  },
  {
    id: 'arr',
    name: 'Media Automation (*arr) Pack',
    desc: 'Automatically request, track, index, and organize movies and TV shows.',
    appIds: ['overseerr', 'sonarr', 'radarr', 'prowlarr'],
  },
  {
    id: 'ops',
    name: 'Server Ops & Utilities Pack',
    desc: 'Manage Docker Compose stacks visually, tail live logs, monitor uptime, and access admin tools.',
    appIds: ['dockge', 'dozzle', 'uptime-kuma', 'it-tools'],
  },
];

export const CRON_PRESETS = [
  { label: 'Every Night at 3 AM', value: '0 3 * * *' },
  { label: 'Every Sunday at 2 AM', value: '0 2 * * 0' },
  { label: 'Every Hour', value: '0 * * * *' },
  { label: '1st of Every Month', value: '0 2 1 * *' },
  { label: 'Custom Schedule', value: 'custom' },
];

export const STORAGE_MODES = {
  mergerfs: {
    id: 'mergerfs',
    name: 'MergerFS Union',
    shortName: 'MergerFS',
    shortBadge: 'MERGE',
    tag: '100% Space',
    desc: 'Pool mixed-size drives into one folder with zero wasted space. Each drive stays readable independently.',
    helperHtml: '<strong>MergerFS Union:</strong> Combines all drives into one shared path without hiding space for parity. Files live intact on individual drives so mixing sizes (e.g., 4 TB + 8 TB + 12 TB) uses 100% of your capacity.',
    risk: 'safe',
  },
  parity: {
    id: 'parity',
    name: 'Parity Array',
    shortName: 'Parity',
    shortBadge: 'PARITY',
    tag: 'Protected',
    desc: 'Reserves your largest drive to rebuild data if any single drive fails (Unraid-style).',
    helperHtml: '<strong>Parity Array:</strong> Your <strong>Parity</strong> drive lets you recover everything if a data drive ever dies. Your <strong>Fast Cache</strong> SSD absorbs quick uploads and the <strong>Mover</strong> shifts them safely onto the pool overnight.',
    risk: 'safe',
  },
  mirror: {
    id: 'mirror',
    name: 'RAID 1 Mirror',
    shortName: 'Mirror',
    shortBadge: 'RAID1',
    tag: 'Duplicated',
    desc: 'Writes every file onto two drives at once for instant failover if a drive dies (half capacity).',
    helperHtml: '<strong>RAID 1 Mirror:</strong> Keeps two identical copies of your data across your drives so you keep working immediately if one fails. Usable space is up to 50% of combined capacity.',
    risk: 'safe',
  },
  jbod: {
    id: 'jbod',
    name: 'JBOD Span',
    shortName: 'JBOD',
    shortBadge: 'JBOD',
    tag: 'Spanned',
    desc: 'Joins drives end-to-end into a single large volume with full capacity and no redundancy.',
    helperHtml: '<strong>JBOD Span:</strong> Links drives together end-to-end for 100% usable space. Keep separate backups since there is no parity or mirror protection.',
    risk: 'neutral',
  },
  stripe: {
    id: 'stripe',
    name: 'RAID 0 Stripe',
    shortName: 'Stripe',
    shortBadge: 'RAID0',
    tag: 'Max Speed',
    desc: 'Splits files across drives for fastest throughput. Losing any single drive loses the pool.',
    helperHtml: '<strong>RAID 0 Stripe (Advanced):</strong> Maximizes read/write speed across drives with 100% space, but <strong>any single drive failure wipes the pool</strong>. Use only for scratch data or backed-up workloads.',
    risk: 'warn',
  },
};

export const MERGE_POLICY_LABELS = {
  epmfs: 'Most Free Space (Keep Folders Together)',
  mfs: 'Most Free Space (Spread Evenly)',
  ff: 'Fill First Drive First',
};

export const TERM_COMMANDS = [
  'help', 'clear', 'neofetch', 'uname', 'uptime', 'hostname', 'date',
  'free', 'df', 'lsblk', 'lscpu', 'ip', 'array', 'pools', 'shares', 'services',
  'vm', 'docker', 'pwd', 'ls', 'cd', 'cat', 'mkdir', 'touch', 'rm',
];

export const CATEGORY_ORDER = [
  'Media',
  'Media Automation',
  'Downloads',
  'Network',
  'Network & Security',
  'Security',
  'Smart Home',
  'Cloud',
  'Productivity & Docs',
  'Backups & Sync',
  'AI & Automation',
  'Monitoring',
  'Dev Tools',
  'System',
  'Containers',
  'Custom',
  'Uncategorized',
  'Other',
];

export const COMPOSE_RO_SNIPPET = `services:
  homelab:
    image: node:22-alpine
    container_name: homelab
    working_dir: /app
    command: node server.js
    restart: unless-stopped
    ports:
      - "8080:8080"
    environment:
      - PORT=8080
      - HOMELAB_HOST=0.0.0.0
      - HOMELAB_DATA_DIR=/var/lib/homelab
      - HOMELAB_STORAGE_ROOT=/srv/homelab
      - DOCKER_SOCKET_PATH=/var/run/docker.sock
    volumes:
      - ./:/app:ro
      - ./homelab-data:/var/lib/homelab
      - ./homelab-vault:/srv/homelab
      - ./dashboard.config.json:/var/lib/homelab/dashboard.config.json:ro
      - /var/run/docker.sock:/var/run/docker.sock:ro`;
