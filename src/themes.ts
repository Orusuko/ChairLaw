// [bg, surface, accent, breakS1, breakBr, breakS2]
export type ThemeSwatch = readonly [string, string, string, string, string, string];

export interface ThemeMeta {
  id: string;
  label: string;
  swatches: ThemeSwatch;
}

export const THEMES: readonly ThemeMeta[] = [
  { id: 'dark',          label: '◼  Oscuro',         swatches: ['#0d0d0d', '#181818', '#4a9eff', '#4a9eff', '#3fa266', '#e09a30'] },
  { id: 'light',         label: '◻  Claro',           swatches: ['#f0f4f8', '#ffffff', '#2563eb', '#3b82f6', '#10b981', '#f59e0b'] },
  { id: 'neubrutal',     label: '▲  Neubrutal',       swatches: ['#fffff0', '#ffffff', '#0051ff', '#0051ff', '#00c936', '#ffd600'] },
  { id: 'editorial',     label: '✦  Editorial',       swatches: ['#f9f7f2', '#ffffff', '#c0392b', '#c0392b', '#27ae60', '#e67e22'] },
  { id: 'retro',         label: '⌨  Retro‑Tech',      swatches: ['#080c08', '#0a120a', '#00ff41', '#00ccff', '#00ff41', '#ffff33'] },
  { id: 'neon-arcade',   label: '★  Neon Arcade',     swatches: ['#06040f', '#0e0820', '#00d4ff', '#00d4ff', '#00ffcc', '#ffcc00'] },
  { id: 'blueprint',     label: '⬡  Blueprint',       swatches: ['#0b1929', '#0f2238', '#00b4d8', '#00b4d8', '#7bff91', '#ffb703'] },
  { id: 'zen',           label: '☯  Zen',             swatches: ['#faf9f7', '#ffffff', '#7a9e8a', '#7a9e8a', '#6a9e7a', '#c4a060'] },
  { id: 'glass',         label: '🪟  Glassmorphism',  swatches: ['#c8d8f0', '#e8f0fc', '#5a78e8', '#5a78e8', '#3ab88a', '#d49830'] },
  { id: 'material',      label: '📐  Material',        swatches: ['#fffbfe', '#e8def8', '#6750a4', '#6750a4', '#386a20', '#7e5700'] },
  { id: 'cyberpunk',     label: '⚡  Cyberpunk',       swatches: ['#050508', '#0a0a12', '#00aaff', '#00aaff', '#aaff00', '#ff00aa'] },
  { id: 'vintage',       label: '📜  Vintage',         swatches: ['#f5e6c8', '#fdf4e3', '#6a5030', '#6a5030', '#5a7040', '#c08020'] },
  { id: 'flat-pastel',   label: '🎨  Flat Pastel',     swatches: ['#f0f8ff', '#ffffff', '#7090e8', '#7090e8', '#60c890', '#f0a860'] },
  { id: 'dark-glass',    label: '🌑  Dark Glass',      swatches: ['#0f0e1a', '#1a1630', '#a78bfa', '#a78bfa', '#4ade80', '#fbbf24'] },
  { id: 'nature',        label: '🌿  Nature',          swatches: ['#f2f5ec', '#f8faf4', '#4a7c59', '#4a7c59', '#3a6e48', '#9a7040'] },
  { id: 'high-contrast', label: '♿  Alto Contraste',  swatches: ['#ffffff', '#ffffff', '#0000ee', '#0000ee', '#006600', '#885500'] },
  { id: 'executive',      label: '◆  Executive',       swatches: ['#0a1220', '#121c2e', '#c9a227', '#4a7eb8', '#2d8a6e', '#c9a227'] },
  { id: 'y2k',             label: '◎  Y2K',             swatches: ['#e8d4ff', '#ffffff', '#7b5cff', '#7b5cff', '#00d4aa', '#ff6bcb'] },
  { id: 'marquee',         label: '✦  Marquee',         swatches: ['#1a0812', '#2d1020', '#f5c518', '#e8234a', '#f5c518', '#c0c0c0'] },
  { id: 'nordic-pro',      label: '◐  Nordic Pro',      swatches: ['#f0f4f8', '#ffffff', '#4a6fa5', '#4a6fa5', '#5b8a72', '#c17f3a'] },
  { id: 'clay-pop',        label: '◉  Clay Pop',        swatches: ['#fef6f0', '#ffffff', '#ff7e67', '#ff7e67', '#5ecba1', '#a78bfa'] },
  { id: 'terracotta',      label: '◈  Terracotta',      swatches: ['#faf7f2', '#ffffff', '#c45c3e', '#c45c3e', '#6b7c4a', '#d4a574'] },
  { id: 'pop-comic',        label: '★  Pop Comic',        swatches: ['#fffef0', '#ffffff', '#ff3366', '#3366ff', '#44dd88', '#ffcc00'] },
  { id: 'candy-burst',      label: '✿  Candy Burst',      swatches: ['#fff5f8', '#ffffff', '#ff6b9d', '#ff6b9d', '#ffe066', '#6bcbff'] },
  { id: 'sunset-drive',     label: '▷  Sunset Drive',     swatches: ['#1a0a28', '#2a1040', '#ff2d95', '#ff2d95', '#ff6b35', '#9b5de5'] },
  { id: 'tropical-zest',    label: '◎  Tropical Zest',    swatches: ['#f0fff4', '#ffffff', '#ff6b6b', '#7bed9f', '#ffa502', '#ff6b6b'] },
  { id: 'ticket-glow',      label: '◫  Ticket Glow',      swatches: ['#fff8f0', '#ffffff', '#e63946', '#e63946', '#f4a261', '#ffd166'] },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];
