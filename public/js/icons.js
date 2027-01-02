export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeHex(color) {
  return /^#[0-9a-fA-F]{6}$/.test(String(color || '')) ? color : '#0EA5E9';
}

export const BRAND_BADGES = [
  { id: 'dragon', name: 'Emerald Dragon', category: 'Mythic & Cyber', url: '/icons/homelab-dragon.png' },
  { id: 'phoenix', name: 'Solar Phoenix', category: 'Mythic & Cyber', url: '/icons/badge-phoenix.webp' },
  {
    id: 'cyber-wolf',
    name: 'Cyber Shield',
    category: 'Mythic & Cyber',
    bg: 'radial-gradient(circle at 30% 25%, #0EA5E9, #1E1B4B 85%)',
    svg: '<defs><linearGradient id="bgShield" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38BDF8"/><stop offset="100%" stop-color="#6366F1"/></linearGradient></defs><path d="M12 2.5l8 3.5v6c0 4.9-3.4 8.4-8 9.8-4.6-1.4-8-4.9-8-9.8V6l8-3.5z" fill="url(#bgShield)" stroke="#BAE6FD" stroke-width="1.2"/><path d="M12 5.2l5.5 2.4v4.4c0 3.4-2.3 5.9-5.5 7-3.2-1.1-5.5-3.6-5.5-7V7.6L12 5.2z" fill="#0F172A" opacity="0.72"/><path d="M9.2 11.5l2.8 2.8 3.2-3.4" stroke="#38BDF8" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  { id: 'server-rack', name: 'NAS Rack', category: 'Hardware & Tech', url: '/icons/badge-nas-rack.webp' },
  {
    id: 'terminal-cube',
    name: 'Root Cube',
    category: 'Hardware & Tech',
    bg: 'radial-gradient(circle at 30% 25%, #22C55E, #052E16 85%)',
    svg: '<defs><linearGradient id="bgCube" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#4ADE80"/><stop offset="100%" stop-color="#0D9488"/></linearGradient></defs><path d="M12 2.8l8 4.6v9.2L12 21.2l-8-4.6V7.4L12 2.8z" fill="url(#bgCube)" stroke="#DCFCE7" stroke-width="1.1"/><path d="M12 3.2l7.5 4.3L12 11.8 4.5 7.5 12 3.2z" fill="#BBF7D0" opacity="0.45"/><path d="M7.8 11.2l2.8 2.2-2.8 2.2m4.8 0h3.6" stroke="#052E16" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  },
  {
    id: 'circuit-core',
    name: 'Silicon Core',
    category: 'Hardware & Tech',
    bg: 'radial-gradient(circle at 30% 25%, #A855F7, #1E1B4B 85%)',
    svg: '<defs><linearGradient id="bgCore" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#C084FC"/><stop offset="100%" stop-color="#4F46E5"/></linearGradient></defs><path d="M9 2.8v3.2m6-3.2v3.2M9 18v3.2m6-3.2v3.2M2.8 9H6m-3.2 6H6m12-6h3.2M18 15h3.2" stroke="#E9D5FF" stroke-width="1.6" stroke-linecap="round"/><rect x="6" y="6" width="12" height="12" rx="2.8" fill="url(#bgCore)" stroke="#F3E8FF" stroke-width="1.2"/><rect x="9.2" y="9.2" width="5.6" height="5.6" rx="1.2" fill="#0F172A" stroke="#38BDF8" stroke-width="1"/>',
  },
  { id: 'orbital', name: 'Orbital Node', category: 'Space & Minimal', url: '/icons/badge-orbital.webp' },
  {
    id: 'aurora-hex',
    name: 'Aurora Hex',
    category: 'Space & Minimal',
    bg: 'radial-gradient(circle at 30% 25%, #EC4899, #312E81 85%)',
    svg: '<defs><linearGradient id="bgHex" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#F472B6"/><stop offset="100%" stop-color="#6366F1"/></linearGradient></defs><polygon points="12 2.6 20.2 7.3 20.2 16.7 12 21.4 3.8 16.7 3.8 7.3" fill="url(#bgHex)" stroke="#FCE7F3" stroke-width="1.2"/><polygon points="12 5.8 17.4 8.9 17.4 15.1 12 18.2 6.6 15.1 6.6 8.9" fill="#0F172A" opacity="0.65"/><circle cx="12" cy="12" r="2.6" fill="#38BDF8"/>',
  },
  {
    id: 'monogram',
    name: 'Minimal HL',
    category: 'Space & Minimal',
    bg: 'radial-gradient(circle at 30% 25%, #38BDF8, #0F172A 85%)',
    svg: '<defs><linearGradient id="bgMono" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#E2E8F0"/><stop offset="100%" stop-color="#64748B"/></linearGradient></defs><rect x="3.5" y="3.5" width="17" height="17" rx="4.5" fill="url(#bgMono)" opacity="0.2" stroke="#94A3B8" stroke-width="1.1"/><path d="M6.2 7v10M6.2 12h4.8m0-5v10M14.5 7v10h4" stroke="#F8FAFC" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  },
];

export const AVATARS = [
  { id: 'cyber-owl', name: 'Cyber Owl', category: 'Guardians', url: '/icons/avatar-cyber-owl.webp' },
  { id: 'shadow-fox', name: 'Shadow Fox', category: 'Guardians', url: '/icons/avatar-shadow-fox.webp' },
  {
    id: 'emerald-wyrm',
    name: 'Dragon Keeper',
    category: 'Guardians',
    bg: 'radial-gradient(circle at 30% 20%, #10B981, #064E3B 75%, #022C22 100%)',
    svg: '<defs><linearGradient id="avWyrm" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#6EE7B7"/><stop offset="100%" stop-color="#047857"/></linearGradient></defs><path d="M6 16.5C6 11.5 8.5 7 12 4.5c3.5 2.5 6 7 6 12l-6 3.5-6-3.5z" fill="url(#avWyrm)" stroke="#D1FAE5" stroke-width="1.1"/><path d="M7.5 8.5l2 2.5M16.5 8.5l-2 2.5" stroke="#A7F3D0" stroke-width="1.4" stroke-linecap="round"/><circle cx="9.7" cy="12.5" r="1.3" fill="#064E3B"/><circle cx="14.3" cy="12.5" r="1.3" fill="#064E3B"/><circle cx="9.7" cy="12.5" r="0.6" fill="#FDE047"/><circle cx="14.3" cy="12.5" r="0.6" fill="#FDE047"/><path d="M10.5 16.2h3" stroke="#ECFDF5" stroke-width="1.2" stroke-linecap="round"/>',
  },
  { id: 'neon-bot', name: 'Neon Bot', category: 'Cyber & Tech', url: '/icons/avatar-neon-bot.webp' },
  {
    id: 'terminal-ghost',
    name: 'Root Ghost',
    category: 'Cyber & Tech',
    bg: 'radial-gradient(circle at 30% 25%, #818CF8, #1E1B4B 85%)',
    svg: '<defs><linearGradient id="avGhost" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#E0E7FF"/><stop offset="100%" stop-color="#6366F1"/></linearGradient></defs><path d="M5.5 19v-7.5a6.5 6.5 0 0 1 13 0V19l-2.2-1.8-2.1 1.8-2.2-1.8-2.2 1.8-2.1-1.8L5.5 19z" fill="url(#avGhost)" stroke="#EEF2FF" stroke-width="1"/><rect x="8" y="9.8" width="2.4" height="3" rx="1" fill="#1E1B4B"/><rect x="13.6" y="9.8" width="2.4" height="3" rx="1" fill="#1E1B4B"/><circle cx="9.2" cy="10.8" r="0.6" fill="#38BDF8"/><circle cx="14.8" cy="10.8" r="0.6" fill="#38BDF8"/>',
  },
  {
    id: 'cyber-visor',
    name: 'Cyber Visor',
    category: 'Cyber & Tech',
    bg: 'radial-gradient(circle at 30% 25%, #EC4899, #3B0764 85%)',
    svg: '<defs><linearGradient id="avVisor" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#F472B6"/><stop offset="100%" stop-color="#7E22CE"/></linearGradient></defs><circle cx="12" cy="12" r="7.2" fill="url(#avVisor)" stroke="#FBCFE8" stroke-width="1.1"/><rect x="6.5" y="9.2" width="11" height="4.2" rx="2" fill="#0F172A" stroke="#38BDF8" stroke-width="0.9"/><path d="M8 11.3h8" stroke="#22D3EE" stroke-width="1.4" stroke-linecap="round"/><path d="M9.5 15.8c1.5.8 3.5.8 5 0" stroke="#FCE7F3" stroke-width="1.1" stroke-linecap="round"/>',
  },
  {
    id: 'astronaut',
    name: 'Astro Node',
    category: 'Space & Minimal',
    bg: 'radial-gradient(circle at 30% 25%, #0284C7, #090D16 85%)',
    svg: '<defs><linearGradient id="avAstro" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#F8FAFC"/><stop offset="100%" stop-color="#94A3B8"/></linearGradient></defs><circle cx="12" cy="10.5" r="5.5" fill="url(#avAstro)" stroke="#E2E8F0" stroke-width="1"/><rect x="8.2" y="8.2" width="7.6" height="4.6" rx="2.1" fill="#0F172A"/><path d="M9.5 9.8c1.2-.5 3.5-.5 4.8 0" stroke="#38BDF8" stroke-width="1.2" stroke-linecap="round"/><path d="M6.2 19.2a6 6 0 0 1 11.6 0" fill="#CBD5E1" stroke="#F1F5F9" stroke-width="1"/>',
  },
  {
    id: 'rocket-pilot',
    name: 'Launch Pilot',
    category: 'Space & Minimal',
    bg: 'radial-gradient(circle at 30% 25%, #8B5CF6, #0F172A 85%)',
    svg: '<defs><linearGradient id="avRocket" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#F8FAFC"/><stop offset="100%" stop-color="#A78BFA"/></linearGradient></defs><path d="M12 3.5c3.2 2.8 4.4 6.5 4.4 10l-4.4 3.2-4.4-3.2c0-3.5 1.2-7.2 4.4-10z" fill="url(#avRocket)" stroke="#EDE9FE" stroke-width="1.1"/><circle cx="12" cy="10.2" r="2" fill="#0F172A" stroke="#38BDF8" stroke-width="1"/><path d="M10.2 17.2l1.8 3.2 1.8-3.2" fill="#F59E0B"/>',
  },
  {
    id: 'sysadmin',
    name: 'SysAdmin',
    category: 'Space & Minimal',
    bg: 'radial-gradient(circle at 30% 25%, #475569, #0F172A 85%)',
    svg: '<defs><linearGradient id="avAdmin" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#E2E8F0"/><stop offset="100%" stop-color="#64748B"/></linearGradient></defs><circle cx="12" cy="9" r="3.4" fill="url(#avAdmin)"/><path d="M6 19a6 6 0 0 1 12 0z" fill="url(#avAdmin)"/><circle cx="16.8" cy="16.5" r="2.3" fill="#10B981" stroke="#0F172A" stroke-width="1.1"/><path d="M15.8 16.5l.7.7 1.3-1.4" stroke="#fff" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>',
  },
];

export const homelabLogoSvg = (size = 30, badgeId = 'dragon') => {
  const b = BRAND_BADGES.find((x) => x.id === badgeId) || BRAND_BADGES[0];
  if (b.url) {
    return `<img class="hl-logo-img" src="${escapeHtml(b.url)}" width="${size}" height="${size}" style="width:${size}px;height:${size}px;object-fit:cover" alt="" aria-hidden="true" decoding="async" />`;
  }
  const inner = Math.round(size * 0.72);
  return `<span class="hl-logo-img hl-custom-badge" style="width:${size}px;height:${size}px;background:${b.bg};display:inline-flex;align-items:center;justify-content:center" aria-hidden="true"><svg width="${inner}" height="${inner}" viewBox="0 0 24 24" fill="none">${b.svg}</svg></span>`;
};

export const avatarHtml = (avatarId = 'cyber-owl', size = 28, customAvatars = []) => {
  const custom = Array.isArray(customAvatars) ? customAvatars.find((x) => x.id === avatarId) : null;
  if (custom?.url) {
    return `<img class="hl-avatar-badge" src="${escapeHtml(custom.url)}" width="${size}" height="${size}" style="width:${size}px;height:${size}px;object-fit:cover" alt="" aria-hidden="true" decoding="async" />`;
  }
  const av = AVATARS.find((x) => x.id === avatarId) || AVATARS[0];
  if (av.url) {
    return `<img class="hl-avatar-badge" src="${escapeHtml(av.url)}" width="${size}" height="${size}" style="width:${size}px;height:${size}px;object-fit:cover" alt="" aria-hidden="true" decoding="async" />`;
  }
  const inner = Math.round(size * 0.72);
  return `<span class="hl-avatar-badge" style="width:${size}px;height:${size}px;background:${av.bg}" aria-hidden="true"><svg width="${inner}" height="${inner}" viewBox="0 0 24 24" fill="none">${av.svg}</svg></span>`;
};

export const navIcon = (name, size = 17) => {
  const map = {
    overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    apps: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
    array: '<line x1="22" x2="2" y1="12" y2="12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" x2="6.01" y1="16" y2="16"/><line x1="10" x2="10.01" y1="16" y2="16"/>',
    shares: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>',
    vms: '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>',
    services: '<rect x="2" y="4" width="20" height="6" rx="2"/><rect x="2" y="14" width="20" height="6" rx="2"/><line x1="6" x2="6.01" y1="7" y2="7"/><line x1="6" x2="6.01" y1="17" y2="17"/>',
    terminal: '<polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    menu: '<line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    dots: '<circle cx="12" cy="5" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="2" fill="currentColor" stroke="none"/>',
    file: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    refresh: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
    play: '<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    merge: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
    power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    homeassistant: '<path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-8.5z"/><circle cx="12" cy="14" r="2"/><path d="M12 16v5"/>',
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${map[name] || ''}</svg>`;
};

export function appIconHtml(iconKey, accentColor, size = 42) {
  const accent = safeHex(accentColor);
  const inner = Math.round(size * 0.58);
  const radius = Math.round(size * 0.27);
  let sym = '<path d="M12 5l7 4v6l-7 4-7-4V9l7-4z" stroke="#fff" stroke-width="2" fill="none" stroke-linejoin="round"/>';
  switch (iconKey) {
    case 'jellyfin':
    case 'plex':
      sym = '<polygon points="10,7 19,12 10,17" fill="#fff"/>';
      break;
    case 'sonarr':
      sym = '<rect x="5" y="6" width="14" height="10" rx="2" stroke="#fff" stroke-width="2" fill="none"/><path d="M9 19h6" stroke="#fff" stroke-width="2" stroke-linecap="round"/><polygon points="10.5,8.5 15,11 10.5,13.5" fill="#fff"/>';
      break;
    case 'radarr':
      sym = '<rect x="4.5" y="6.5" width="15" height="11" rx="2" stroke="#fff" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="2.6" fill="#fff"/>';
      break;
    case 'prowlarr':
      sym = '<circle cx="11" cy="11" r="5" stroke="#fff" stroke-width="2" fill="none"/><path d="m15 15 4 4" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>';
      break;
    case 'overseerr':
      sym = '<circle cx="12" cy="12" r="6" stroke="#fff" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="2.1" fill="#fff"/>';
      break;
    case 'nextcloud':
    case 'syncthing':
      sym = '<circle cx="12" cy="12" r="4.3" stroke="#fff" stroke-width="2" fill="none"/><circle cx="6.2" cy="12" r="2.2" stroke="#fff" stroke-width="1.8" fill="none"/><circle cx="17.8" cy="12" r="2.2" stroke="#fff" stroke-width="1.8" fill="none"/>';
      break;
    case 'immich':
      sym = '<rect x="5" y="6" width="14" height="12" rx="2.5" stroke="#fff" stroke-width="2" fill="none"/><circle cx="9.5" cy="10" r="1.4" fill="#fff"/><path d="M5.5 16l4-3.5 3 2.5 2.5-2 3.5 3" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
      break;
    case 'home-assistant':
      sym = '<path d="M5 11.5 12 5l7 6.5V19H5v-7.5z" stroke="#fff" stroke-width="2" fill="none" stroke-linejoin="round"/><circle cx="12" cy="14" r="1.8" fill="#fff"/>';
      break;
    case 'pihole':
    case 'adguard':
    case 'adguard-home':
      sym = '<path d="M12 4.5l6.5 2.8v4.8c0 4.2-2.7 7-6.5 8.4-3.8-1.4-6.5-4.2-6.5-8.4V7.3L12 4.5z" stroke="#fff" stroke-width="2" fill="none" stroke-linejoin="round"/>';
      break;
    case 'vaultwarden':
      sym = '<rect x="6.5" y="10.5" width="11" height="8" rx="2" stroke="#fff" stroke-width="2" fill="none"/><path d="M9 10.5V8a3 3 0 0 1 6 0v2.5" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/>';
      break;
    case 'portainer':
    case 'container':
      sym = '<rect x="5" y="9" width="14" height="9" rx="1.8" stroke="#fff" stroke-width="2" fill="none"/><rect x="8" y="6" width="8" height="3" rx="0.8" fill="#fff"/>';
      break;
    case 'qbittorrent':
      sym = '<path d="M12 5v10m0 0-4-4m4 4 4-4M5 18h14" stroke="#fff" stroke-width="2.1" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
      break;
    case 'uptime-kuma':
    case 'grafana':
      sym = '<path d="M4 13h3.5l2.5-6 3.5 10 2.5-4H20" stroke="#fff" stroke-width="2.1" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
      break;
    case 'paperless-ngx':
      sym = '<path d="M7 4.5h7l4 4v11a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19.5V6A1.5 1.5 0 0 1 7 4.5z" stroke="#fff" stroke-width="1.9" fill="none"/><path d="M9 11h6M9 14.5h6M9 18h4" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>';
      break;
    case 'gitea':
    case 'code-server':
      sym = '<polyline points="9,8 5,12 9,16" stroke="#fff" stroke-width="2.1" fill="none" stroke-linecap="round" stroke-linejoin="round"/><polyline points="15,8 19,12 15,16" stroke="#fff" stroke-width="2.1" fill="none" stroke-linecap="round" stroke-linejoin="round"/><line x1="13" y1="6.5" x2="11" y2="17.5" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/>';
      break;
    case 'nginx-proxy-manager':
    case 'tailscale':
      sym = '<circle cx="7" cy="12" r="2.2" fill="#fff"/><circle cx="17" cy="7.5" r="2.2" fill="#fff"/><circle cx="17" cy="16.5" r="2.2" fill="#fff"/><path d="M9 11.2l6-2.8M9 12.8l6 2.8" stroke="#fff" stroke-width="1.8"/>';
      break;
    case 'open-webui':
      sym = '<path d="M5 7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-6l-4 3v-3H7a2 2 0 0 1-2-2V7z" stroke="#fff" stroke-width="2" fill="none" stroke-linejoin="round"/><circle cx="9.5" cy="10.5" r="1" fill="#fff"/><circle cx="14.5" cy="10.5" r="1" fill="#fff"/>';
      break;
    case 'ollama':
      sym = '<circle cx="12" cy="12" r="4" stroke="#fff" stroke-width="2" fill="none"/><path d="M12 4.5v2.2M12 17.3v2.2M4.5 12h2.2M17.3 12h2.2M6.7 6.7l1.6 1.6M15.7 15.7l1.6 1.6M17.3 6.7l-1.6 1.6M8.3 15.7l-1.6 1.6" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/>';
      break;
    case 'n8n':
      sym = '<circle cx="6.5" cy="12" r="2.2" stroke="#fff" stroke-width="2" fill="none"/><circle cx="17.5" cy="8" r="2.2" stroke="#fff" stroke-width="2" fill="none"/><circle cx="17.5" cy="16" r="2.2" stroke="#fff" stroke-width="2" fill="none"/><path d="M8.7 11.5 15.3 8.5M8.7 12.5l6.6 3" stroke="#fff" stroke-width="1.9"/>';
      break;
    case 'dockge':
      sym = '<rect x="4.5" y="5" width="15" height="4.5" rx="1.2" stroke="#fff" stroke-width="1.9" fill="none"/><rect x="4.5" y="10.8" width="15" height="4.5" rx="1.2" stroke="#fff" stroke-width="1.9" fill="none"/><line x1="7.5" y1="18.8" x2="16.5" y2="18.8" stroke="#fff" stroke-width="2" stroke-linecap="round"/>';
      break;
    case 'dozzle':
      sym = '<rect x="4.5" y="5.5" width="15" height="13" rx="2" stroke="#fff" stroke-width="1.9" fill="none"/><path d="M8 9.5h8M8 12.5h5.5M8 15.5h7" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>';
      break;
    case 'beszel':
      sym = '<path d="M4.5 18v-5M9.5 18V9M14.5 18v-7M19.5 18V6" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>';
      break;
    case 'it-tools':
      sym = '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L5 16l3 3 4.3-4.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2-2 2.3-2.3z" stroke="#fff" stroke-width="1.8" fill="none" stroke-linejoin="round"/>';
      break;
    case 'stirling-pdf':
      sym = '<path d="M7 4.5h6.5L18 9v10.5a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19.5V6A1.5 1.5 0 0 1 7 4.5z" stroke="#fff" stroke-width="1.9" fill="none"/><text x="12" y="16" text-anchor="middle" fill="#fff" font-size="6" font-weight="700" font-family="sans-serif">PDF</text>';
      break;
    case 'audiobookshelf':
      sym = '<path d="M6 16.5v-4.5a6 6 0 1 1 12 0v4.5" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/><rect x="4.5" y="14" width="3.5" height="5.5" rx="1.2" fill="#fff"/><rect x="16" y="14" width="3.5" height="5.5" rx="1.2" fill="#fff"/>';
      break;
    case 'navidrome':
      sym = '<circle cx="12" cy="12" r="7.5" stroke="#fff" stroke-width="1.9" fill="none"/><circle cx="12" cy="12" r="2.2" fill="#fff"/><path d="M12 4.5A7.5 7.5 0 0 1 19.5 12" stroke="#fff" stroke-width="2.1" stroke-linecap="round" fill="none"/>';
      break;
    case 'mealie':
      sym = '<path d="M5 13h14a7 7 0 0 1-14 0z" stroke="#fff" stroke-width="1.9" fill="none" stroke-linejoin="round"/><path d="M9 9.5V7M12 9V6M15 9.5V7" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>';
      break;
  }
  return `<div class="app-glyph-tile" style="width:${size}px;height:${size}px;border-radius:${radius}px;background:linear-gradient(145deg,${accent},${accent}cc)"><svg width="${inner}" height="${inner}" viewBox="0 0 24 24" aria-hidden="true">${sym}</svg></div>`;
}
