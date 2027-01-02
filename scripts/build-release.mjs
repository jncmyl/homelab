import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const RELEASES_DIR = path.join(ROOT, 'releases');

const DEFAULT_NOTES =
  'v1.7.0: Full HomeLab <-> Home Assistant Docker Stacks Integration — native zero-YAML HA custom component (homelab_docker), stack-level Compose bridge & Power/Scene Modes, zero-dependency MQTT 3.1.1 auto-discovery client, self-healing container watchdog & alerts, live Lovelace/Automations/Package/Compose generators, 2-way smart home control panel, and 1-click local install.';

function parseNotes(argv) {
  const idx = argv.indexOf('--notes');
  if (idx !== -1 && argv[idx + 1]) return String(argv[idx + 1]).trim();
  const eq = argv.find((a) => a.startsWith('--notes='));
  if (eq) return eq.slice('--notes='.length).trim();
  return DEFAULT_NOTES;
}

function collectJsFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectJsFiles(full));
    else if (entry.isFile() && /\.(js|mjs)$/.test(entry.name)) out.push(full);
  }
  return out.sort();
}

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const version = String(pkg.version || '1.7.0').trim();
const notes = parseNotes(process.argv.slice(2));

const jsFiles = [
  path.join(ROOT, 'server.js'),
  path.join(ROOT, 'home-assistant', 'standalone', 'ha-docker-bridge.mjs'),
  ...collectJsFiles(path.join(ROOT, 'lib')),
  ...collectJsFiles(path.join(ROOT, 'routes')),
  ...collectJsFiles(path.join(ROOT, 'data')),
  ...collectJsFiles(path.join(ROOT, 'public', 'js')),
];
const shFiles = [
  'install.sh',
  'update.sh',
  'uninstall.sh',
  path.join('home-assistant', 'standalone', 'install-existing-ha.sh'),
];

for (const f of jsFiles) {
  execFileSync(process.execPath, ['--check', f], { stdio: 'inherit' });
}
for (const f of shFiles) {
  const full = path.join(ROOT, f);
  execFileSync('bash', ['-n', full], { stdio: 'inherit' });
  fs.chmodSync(full, 0o755);
}

fs.mkdirSync(RELEASES_DIR, { recursive: true });
for (const entry of fs.readdirSync(RELEASES_DIR)) {
  if (entry.endsWith('.tar.gz')) {
    fs.unlinkSync(path.join(RELEASES_DIR, entry));
  }
}

const tarballPath = path.join(RELEASES_DIR, 'homelab.tar.gz');
const driveCopyPath = path.join(RELEASES_DIR, 'HomeLab-v1.0.tar.gz');
const standaloneTarPath = path.join(RELEASES_DIR, 'ha-docker-stacks-standalone.tar.gz');
const tarInputs = [
  'package.json',
  'server.js',
  'lib',
  'routes',
  'data/catalog.js',
  'public',
  'home-assistant',
  'install.sh',
  'update.sh',
  'uninstall.sh',
  'README.md',
];

execFileSync('tar', ['-czf', tarballPath, ...tarInputs], { cwd: ROOT, stdio: 'inherit' });
fs.copyFileSync(tarballPath, driveCopyPath);

execFileSync(
  'tar',
  ['-czf', standaloneTarPath, '-C', path.join(ROOT, 'home-assistant'), 'custom_components/homelab_docker', 'standalone', 'hacs.json', 'README.md'],
  { cwd: ROOT, stdio: 'inherit' }
);

const listing = execFileSync('tar', ['-tzf', tarballPath], { encoding: 'utf8' })
  .split('\n')
  .map((l) => l.trim())
  .filter(Boolean);

const standaloneListing = execFileSync('tar', ['-tzf', standaloneTarPath], { encoding: 'utf8' })
  .split('\n')
  .map((l) => l.trim())
  .filter(Boolean);

const forbidden = /(firebase|auth\.json|sessions\.json|agent-token\.json|ha-bridge-token\.json|ha-secrets\.json|bridge-token\.json|bridge-state\.json|homelab-data|homelab-vault|__pycache__|\.env$)/i;
const leaked = [...listing, ...standaloneListing].filter((entry) => forbidden.test(entry));
if (leaked.length > 0) {
  throw new Error(`Release tarball contains forbidden entries: ${leaked.join(', ')}`);
}

const buf = fs.readFileSync(tarballPath);
const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
const sizeBytes = buf.length;
const standaloneSize = fs.statSync(standaloneTarPath).size;

const manifest = {
  product: 'HomeLab',
  version,
  publishedAt: new Date().toISOString(),
  tarballUrl: '/releases/homelab.tar.gz',
  sha256,
  sizeBytes,
  standaloneSizeBytes: standaloneSize,
  notes,
};

fs.writeFileSync(path.join(RELEASES_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log(`RELEASE_OK version=${version} sha256=${sha256} sizeBytes=${sizeBytes} standaloneSizeBytes=${standaloneSize}`);
for (const item of listing) {
  console.log(`  ${item}`);
}
