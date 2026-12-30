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
  'Hardened non-root service, HTTP security headers & CSP, symlink-safe Vault, SHA-256 verified updates with auto-rollback, and Homelab 5 telemetry & remote shares.';

function parseNotes(argv) {
  const idx = argv.indexOf('--notes');
  if (idx !== -1 && argv[idx + 1]) return String(argv[idx + 1]).trim();
  const eq = argv.find((a) => a.startsWith('--notes='));
  if (eq) return eq.slice('--notes='.length).trim();
  return DEFAULT_NOTES;
}

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const version = String(pkg.version || '1.1.0').trim();
const notes = parseNotes(process.argv.slice(2));

const jsFiles = [
  'server.js',
  'lib/auth.js',
  'lib/store.js',
  'lib/dockerBridge.js',
  'lib/dockerDiscovery.js',
  'data/catalog.js',
  'public/js/icons.js',
  'public/js/composeParser.js',
  'public/js/api.js',
  'public/js/app.js',
];
const shFiles = ['install.sh', 'update.sh', 'uninstall.sh'];

for (const f of jsFiles) {
  execFileSync(process.execPath, ['--check', path.join(ROOT, f)], { stdio: 'inherit' });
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
const tarInputs = [
  'package.json',
  'server.js',
  'lib',
  'data/catalog.js',
  'public',
  'install.sh',
  'update.sh',
  'uninstall.sh',
  'README.md',
];

execFileSync('tar', ['-czf', tarballPath, ...tarInputs], { cwd: ROOT, stdio: 'inherit' });
fs.copyFileSync(tarballPath, driveCopyPath);

const listing = execFileSync('tar', ['-tzf', tarballPath], { encoding: 'utf8' })
  .split('\n')
  .map((l) => l.trim())
  .filter(Boolean);

const forbidden = /(firebase|auth\.json|sessions\.json|homelab-data)/i;
const leaked = listing.filter((entry) => forbidden.test(entry));
if (leaked.length > 0) {
  throw new Error(`Release tarball contains forbidden entries: ${leaked.join(', ')}`);
}

const buf = fs.readFileSync(tarballPath);
const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
const sizeBytes = buf.length;

const manifest = {
  product: 'HomeLab',
  version,
  publishedAt: new Date().toISOString(),
  tarballUrl: '/releases/homelab.tar.gz',
  sha256,
  sizeBytes,
  notes,
};

fs.writeFileSync(path.join(RELEASES_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log(`RELEASE_OK version=${version} sha256=${sha256} sizeBytes=${sizeBytes}`);
for (const item of listing) {
  console.log(`  ${item}`);
}
