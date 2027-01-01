let logoGradSeq = 0;

const attrs = (size: number) =>
  `viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`;

export const icons = {
  logo: (size = 24) => {
    const gid = `ouLogoGrad_${++logoGradSeq}`;
    return `<svg viewBox="0 0 48 48" width="${size}" height="${size}" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="${gid}" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#f3e8ff"/>
          <stop offset="40%" stop-color="#a855f7"/>
          <stop offset="100%" stop-color="#6d28d9"/>
        </linearGradient>
      </defs>
      <path d="M24 4C25.4 16.5 31.5 22.6 44 24C31.5 25.4 25.4 31.5 24 44C22.6 31.5 16.5 25.4 4 24C16.5 22.6 22.6 16.5 24 4Z" fill="url(#${gid})"/>
      <circle cx="24" cy="24" r="4.6" fill="#07060b"/>
      <circle cx="24" cy="24" r="2.1" fill="#f5f3ff"/>
    </svg>`;
  },

  newChat: (size = 18) =>
    `<svg ${attrs(size)}><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`,

  search: (size = 18) =>
    `<svg ${attrs(size)}><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,

  sidebarToggle: (size = 18) =>
    `<svg ${attrs(size)}><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/></svg>`,

  pin: (size = 15) =>
    `<svg ${attrs(size)}><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1Z"/></svg>`,

  edit: (size = 15) =>
    `<svg ${attrs(size)}><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,

  trash: (size = 15) =>
    `<svg ${attrs(size)}><path d="M3 6h18"/><path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>`,

  settings: (size = 18) =>
    `<svg ${attrs(size)}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.09a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`,

  plus: (size = 20) =>
    `<svg ${attrs(size)}><path d="M12 5v14M5 12h14"/></svg>`,

  close: (size = 18) =>
    `<svg ${attrs(size)}><path d="M18 6 6 18M6 6l12 12"/></svg>`,

  chevronDown: (size = 15) =>
    `<svg ${attrs(size)}><path d="m6 9 6 6 6-6"/></svg>`,

  chevronRight: (size = 15) =>
    `<svg ${attrs(size)}><path d="m9 6 6 6-6 6"/></svg>`,

  check: (size = 15) =>
    `<svg ${attrs(size)}><path d="m20 6-11 11-5-5"/></svg>`,

  lock: (size = 14) =>
    `<svg ${attrs(size)}><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,

  unlock: (size = 14) =>
    `<svg ${attrs(size)}><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 7.75-1.4"/></svg>`,

  infinity: (size = 15) =>
    `<svg ${attrs(size)}><path d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8Z"/></svg>`,

  paperclip: (size = 18) =>
    `<svg ${attrs(size)}><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57a4 4 0 1 1 5.66 5.66l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>`,

  globe: (size = 18) =>
    `<svg ${attrs(size)}><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/><path d="M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18"/></svg>`,

  image: (size = 18) =>
    `<svg ${attrs(size)}><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5L5 20"/></svg>`,

  music: (size = 18) =>
    `<svg ${attrs(size)}><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,

  mic: (size = 18) =>
    `<svg ${attrs(size)}><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3M8 21h8"/></svg>`,

  micOff: (size = 18) =>
    `<svg ${attrs(size)}><path d="m3 3 18 18"/><path d="M9 9v2a3 3 0 0 0 5.12 2.12"/><path d="M15 9.34V6a3 3 0 0 0-5.94-.6"/><path d="M17 16.95A7 7 0 0 1 5 11"/><path d="M12 18v3M8 21h8"/></svg>`,

  send: (size = 18) =>
    `<svg ${attrs(size)}><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>`,

  stop: (size = 16) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5"/></svg>`,

  play: (size = 16) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,

  pause: (size = 16) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>`,

  download: (size = 16) =>
    `<svg ${attrs(size)}><path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M4 17v1.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V17"/></svg>`,

  copy: (size = 16) =>
    `<svg ${attrs(size)}><rect x="9" y="9" width="11" height="11" rx="2.2"/><path d="M5 15H4.5A2.5 2.5 0 0 1 2 12.5v-8A2.5 2.5 0 0 1 4.5 2h8A2.5 2.5 0 0 1 15 4.5V5"/></svg>`,

  brain: (size = 16) =>
    `<svg ${attrs(size)}><path d="M9.5 3A3.5 3.5 0 0 0 6 6.5v.3A3.2 3.2 0 0 0 4 9.8a3.2 3.2 0 0 0 .9 2.2A3.4 3.4 0 0 0 4 14.3a3.3 3.3 0 0 0 2.5 3.2V18a3 3 0 0 0 3 3h1.5V3Z"/><path d="M14.5 3A3.5 3.5 0 0 1 18 6.5v.3a3.2 3.2 0 0 1 2 3 3.2 3.2 0 0 1-.9 2.2 3.4 3.4 0 0 1 .9 2.3 3.3 3.3 0 0 1-2.5 3.2V18a3 3 0 0 1-3 3H13V3Z"/></svg>`,

  file: (size = 16) =>
    `<svg ${attrs(size)}><path d="M14 2H6.5A2.5 2.5 0 0 0 4 4.5v15A2.5 2.5 0 0 0 6.5 22h11a2.5 2.5 0 0 0 2.5-2.5V8Z"/><path d="M14 2v6h6"/></svg>`,

  wifiOff: (size = 15) =>
    `<svg ${attrs(size)}><path d="m2 2 20 20"/><path d="M8.5 16.5a5 5 0 0 1 7 0"/><path d="M2 8.82a15 15 0 0 1 4.17-2.65"/><path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76"/><path d="M16.85 11.25a10 10 0 0 1 2.22 1.68"/><path d="M5 13a10 10 0 0 1 5.24-2.76"/><circle cx="12" cy="20" r="1"/></svg>`,

  user: (size = 18) =>
    `<svg ${attrs(size)}><circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/></svg>`,

  key: (size = 16) =>
    `<svg ${attrs(size)}><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.8 12.2 9.2-9.2"/><path d="m17 6 3 3"/><path d="m14.5 8.5 2.5 2.5"/></svg>`,

  database: (size = 16) =>
    `<svg ${attrs(size)}><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/></svg>`,

  shield: (size = 16) =>
    `<svg ${attrs(size)}><path d="M12 2 4 5v6c0 5.25 3.4 9.74 8 11 4.6-1.26 8-5.75 8-11V5l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>`,

  alert: (size = 16) =>
    `<svg ${attrs(size)}><path d="m10.29 3.86-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.71-3.14l-8-14a2 2 0 0 0-3.42 0Z"/><path d="M12 9v4M12 17h.01"/></svg>`,

  cpu: (size = 16) =>
    `<svg ${attrs(size)}><rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/></svg>`,

  upload: (size = 16) =>
    `<svg ${attrs(size)}><path d="M12 15V3m0 0-4 4m4-4 4 4"/><path d="M4 17v1.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V17"/></svg>`,

  sparkle: (size = 16) =>
    `<svg ${attrs(size)}><path d="M12 3c.5 4.5 2.5 6.5 7 7-4.5.5-6.5 2.5-7 7-.5-4.5-2.5-6.5-7-7 4.5-.5 6.5-2.5 7-7Z"/><path d="M19 16c.2 1.8.9 2.5 2.7 2.7-1.8.2-2.5.9-2.7 2.7-.2-1.8-.9-2.5-2.7-2.7 1.8-.2 2.5-.9 2.7-2.7Z"/></svg>`,

  external: (size = 13) =>
    `<svg ${attrs(size)}><path d="M14 4h6v6"/><path d="M10 14 20 4"/><path d="M19 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6"/></svg>`,

  menu: (size = 20) =>
    `<svg ${attrs(size)}><path d="M4 7h16M4 12h16M4 17h16"/></svg>`,

  expand: (size = 16) =>
    `<svg ${attrs(size)}><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>`,

  fusionBolt: (size = 15) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4.5 13H11l-1 9 9.5-11H13l0-9Z" fill="currentColor" fill-opacity="0.22"/></svg>`,

  fusionPair: (size = 20) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 3 3.5 11.5h4.2L6.8 18l6-8.5H8.6L9.5 3Z" fill="currentColor" fill-opacity="0.18"/><path d="M16.5 6 12.2 12.5h3.1l-.7 5.5 5.9-7h-3.6L16.5 6Z" fill="currentColor" fill-opacity="0.3"/></svg>`,

  fusionMergeY: (size = 20) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5c3.5 0 6 3 7 7"/><path d="M5 19c3.5 0 6-3 7-7"/><path d="M12 12h7"/><circle cx="19.5" cy="12" r="1.8" fill="currentColor"/></svg>`,

  reset: (size = 16) =>
    `<svg ${attrs(size)}><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`,

  eye: (size = 14) =>
    `<svg ${attrs(size)}><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.8"/></svg>`,
};
