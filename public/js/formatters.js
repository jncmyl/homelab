import { STORAGE_MODES } from './backdrops.js';

export function fmtBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1073741824) return `${(bytes / 1048576).toFixed(1)} MB`;
  return `${(bytes / 1073741824).toFixed(1)} GB`;
}

export function fmtGb(gb) {
  if (!gb) return '0 GB';
  return gb >= 1000 ? `${(gb / 1000).toFixed(gb % 1000 === 0 ? 0 : 1)} TB` : `${Math.round(gb)} GB`;
}

export function fmtRate(bps) {
  if (!bps || bps < 1024) return `${Math.round(bps || 0)} B/s`;
  if (bps < 1048576) return `${(bps / 1024).toFixed(1)} KB/s`;
  return `${(bps / 1048576).toFixed(2)} MB/s`;
}

export function fmtUptime(sec) {
  if (!sec) return '—';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function fmtTime(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function sparkPath(values, w, h, maxVal, fill = false) {
  if (!values.length) return '';
  const max = Math.max(maxVal || 1, ...values, 1);
  const step = w / Math.max(1, values.length - 1);
  const pts = values.map((v, i) => {
    const x = i * step;
    const y = h - Math.min(1, v / max) * (h - 4) - 2;
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return fill ? `${pts} L${w},${h} L0,${h} Z` : pts;
}

export function ringColor(pct, base = '#0EA5E9') {
  if (pct >= 90) return '#EF4444';
  if (pct >= 75) return '#F59E0B';
  return base;
}

export function getStorageModeInfo(mode) {
  return STORAGE_MODES[mode] || STORAGE_MODES.parity;
}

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
  let protection = 'Unprotected';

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
