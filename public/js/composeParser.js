export function generateComposeYaml(spec) {
  const safeService =
    String(spec.name || 'custom-app')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'custom-app';

  const lines = [
    'services:',
    `  ${safeService}:`,
    `    image: ${spec.image}:${spec.tag || 'latest'}`,
    `    container_name: ${safeService}`,
    `    restart: ${spec.restartPolicy || 'unless-stopped'}`,
    `    mem_limit: ${spec.memoryLimitMb || 512}m`,
  ];

  if (spec.networkMode === 'host') {
    lines.push('    network_mode: host');
  } else {
    lines.push('    ports:');
    lines.push(`      - "${spec.hostPort}:${spec.containerPort}"`);
  }

  if (Array.isArray(spec.volumes) && spec.volumes.length > 0) {
    lines.push('    volumes:');
    for (const v of spec.volumes) {
      if (String(v).trim()) lines.push(`      - ${String(v).trim()}`);
    }
  }

  if (Array.isArray(spec.envVars) && spec.envVars.length > 0) {
    lines.push('    environment:');
    for (const e of spec.envVars) {
      if (String(e).trim()) lines.push(`      - ${String(e).trim()}`);
    }
  }

  return lines.join('\n');
}

export function parseComposeYaml(yamlText) {
  const result = {};
  const volumes = [];
  const envVars = [];
  let section = 'none';

  for (const rawLine of String(yamlText || '').split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (/^image:\s*/i.test(trimmed)) {
      const fullImg = trimmed.replace(/^image:\s*/i, '').replace(/["']/g, '').trim();
      const colonIdx = fullImg.lastIndexOf(':');
      const slashIdx = fullImg.lastIndexOf('/');
      if (colonIdx > slashIdx) {
        result.image = fullImg.slice(0, colonIdx);
        result.tag = fullImg.slice(colonIdx + 1) || 'latest';
      } else {
        result.image = fullImg;
        result.tag = 'latest';
      }
      section = 'none';
      continue;
    }

    if (/^container_name:\s*/i.test(trimmed)) {
      result.name = trimmed.replace(/^container_name:\s*/i, '').replace(/["']/g, '').trim();
      section = 'none';
      continue;
    }

    if (/^restart:\s*/i.test(trimmed)) {
      const val = trimmed.replace(/^restart:\s*/i, '').replace(/["']/g, '').trim();
      if (['unless-stopped', 'always', 'on-failure', 'no'].includes(val)) {
        result.restartPolicy = val;
      }
      section = 'none';
      continue;
    }

    if (/^network_mode:\s*/i.test(trimmed)) {
      const val = trimmed.replace(/^network_mode:\s*/i, '').replace(/["']/g, '').trim();
      result.networkMode = val === 'host' ? 'host' : 'bridge';
      section = 'none';
      continue;
    }

    if (/^mem_limit:\s*/i.test(trimmed)) {
      const val = trimmed.replace(/^mem_limit:\s*/i, '').replace(/["']/g, '').trim().toLowerCase();
      const match = val.match(/^(\d+(?:\.\d+)?)\s*(g|m|mb|gb)?$/);
      if (match) {
        const n = Number(match[1]);
        const unit = match[2] || 'm';
        result.memoryLimitMb = Math.max(
          64,
          Math.min(65536, Math.round(unit.startsWith('g') ? n * 1024 : n))
        );
      }
      section = 'none';
      continue;
    }

    if (/^ports:\s*$/i.test(trimmed)) {
      section = 'ports';
      continue;
    }
    if (/^volumes:\s*$/i.test(trimmed)) {
      section = 'volumes';
      continue;
    }
    if (/^environment:\s*$/i.test(trimmed)) {
      section = 'environment';
      continue;
    }

    if (trimmed.startsWith('-')) {
      const item = trimmed.slice(1).trim().replace(/^["']|["']$/g, '');
      if (section === 'ports') {
        const parts = item.split(':');
        if (parts.length >= 2) {
          const hp = Number(parts[parts.length - 2].replace(/[^0-9]/g, ''));
          const cp = Number(parts[parts.length - 1].replace(/[^0-9]/g, ''));
          if (hp >= 1 && hp <= 65535) result.hostPort = hp;
          if (cp >= 1 && cp <= 65535) result.containerPort = cp;
        }
      } else if (section === 'volumes' && volumes.length < 15 && item) {
        volumes.push(item.slice(0, 200));
      } else if (section === 'environment' && envVars.length < 30 && item) {
        envVars.push(item.slice(0, 200));
      }
      continue;
    }

    if (section === 'environment' && trimmed.includes(':')) {
      const idx = trimmed.indexOf(':');
      const k = trimmed.slice(0, idx).trim();
      const v = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      if (k && envVars.length < 30) {
        envVars.push(`${k}=${v}`.slice(0, 200));
      }
    } else if (/^[a-z0-9_-]+:\s*$/i.test(trimmed) && !result.name && trimmed !== 'services:') {
      result.name = trimmed.slice(0, -1).trim();
    }
  }

  if (volumes.length > 0) result.volumes = volumes;
  if (envVars.length > 0) result.envVars = envVars;
  return result;
}
